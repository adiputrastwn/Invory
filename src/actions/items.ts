"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { customerPrices, items, itemUnits } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { toScaledInt } from "@/lib/units";
import {
  isItemUnitReferencedByCustomerPrice,
  isItemUnitUsed,
  isItemUsed,
} from "@/lib/usage-checks";
import {
  addItemUnitSchema,
  createItemSchema,
  updateItemSchema,
  updateItemUnitSchema,
} from "@/lib/validations/items";

export async function createItemAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("master.items.write");
    const parsed = createItemSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data barang tidak valid.",
      };
    }

    const data = parsed.data;
    const sku = data.sku.toUpperCase();
    const existing = await db.query.items.findFirst({
      where: eq(items.sku, sku),
      columns: { id: true },
    });
    if (existing) {
      return { ok: false, error: `SKU "${sku}" sudah terdaftar.` };
    }

    const seenUnits = new Set<string>([data.baseUnit.toLowerCase()]);
    for (const u of data.extraUnits) {
      const key = u.unit.toLowerCase();
      if (seenUnits.has(key)) {
        return {
          ok: false,
          error: `Satuan "${u.unit}" duplikat pada daftar satuan barang.`,
        };
      }
      seenUnits.add(key);
    }

    const createdId = await db.transaction(async (tx) => {
      const [item] = await tx
        .insert(items)
        .values({
          sku,
          name: data.name,
          category: data.category,
          baseUnit: data.baseUnit,
          minStock: data.minStock,
          taxable: data.taxable,
          active: data.active,
        })
        .returning({ id: items.id });

      await tx.insert(itemUnits).values({
        itemId: item.id,
        unit: data.baseUnit,
        factor: "1",
        sellPrice: data.baseSellPrice,
        lastBuyPrice: data.baseLastBuyPrice,
        isBase: true,
      });

      if (data.extraUnits.length > 0) {
        await tx.insert(itemUnits).values(
          data.extraUnits.map((u) => ({
            itemId: item.id,
            unit: u.unit,
            factor: u.factor,
            sellPrice: u.sellPrice,
            lastBuyPrice: u.lastBuyPrice,
            isBase: false,
          }))
        );
      }

      await recordAudit(tx, {
        userId: actor.id,
        action: "create_item",
        entity: "items",
        entityId: item.id,
        data: {
          sku,
          name: data.name,
          baseUnit: data.baseUnit,
          unitCount: 1 + data.extraUnits.length,
        },
      });

      return item.id;
    });

    revalidatePath("/master/barang");
    revalidatePath("/");
    return {
      ok: true,
      data: { id: createdId },
      message: "Barang berhasil ditambahkan.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateItemAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.items.write");
    const parsed = updateItemSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data barang tidak valid.",
      };
    }

    const data = parsed.data;
    const sku = data.sku.toUpperCase();

    const conflict = await db.query.items.findFirst({
      where: and(eq(items.sku, sku), ne(items.id, data.id)),
      columns: { id: true },
    });
    if (conflict) {
      return { ok: false, error: `SKU "${sku}" sudah digunakan barang lain.` };
    }

    const errMsg = await db.transaction(async (tx) => {
      const before = await tx.query.items.findFirst({
        where: eq(items.id, data.id),
      });
      if (!before) return "Barang tidak ditemukan.";

      await tx
        .update(items)
        .set({
          sku,
          name: data.name,
          category: data.category,
          minStock: data.minStock,
          taxable: data.taxable,
          active: data.active,
          updatedAt: new Date(),
        })
        .where(eq(items.id, data.id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "update_item",
        entity: "items",
        entityId: data.id,
        data: {
          sku,
          name: data.name,
          active: data.active,
          taxable: data.taxable,
        },
      });

      return null;
    });

    if (errMsg) return { ok: false, error: errMsg };

    revalidatePath("/master/barang");
    revalidatePath(`/master/barang/${data.id}`);
    revalidatePath("/");
    return {
      ok: true,
      data: undefined,
      message: "Data barang berhasil diperbarui.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteItemAction(id: string): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.items.write");

    if (await isItemUsed(id)) {
      return {
        ok: false,
        error:
          "Barang sudah pernah digunakan di transaksi atau saldo stok sehingga tidak dapat dihapus. Nonaktifkan saja barang ini (M-7).",
      };
    }

    const hasCustomPrices = await db.query.customerPrices.findFirst({
      where: eq(customerPrices.itemId, id),
      columns: { customerId: true },
    });
    if (hasCustomPrices) {
      return {
        ok: false,
        error:
          "Barang masih memiliki harga khusus pelanggan. Hapus harga khusus terlebih dahulu atau nonaktifkan barang ini.",
      };
    }

    const errMsg = await db.transaction(async (tx) => {
      const target = await tx.query.items.findFirst({
        where: eq(items.id, id),
      });
      if (!target) return "Barang tidak ditemukan.";

      await tx.delete(items).where(eq(items.id, id));
      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_item",
        entity: "items",
        entityId: id,
        data: { sku: target.sku, name: target.name },
      });
      return null;
    });

    if (errMsg) return { ok: false, error: errMsg };

    revalidatePath("/master/barang");
    revalidatePath("/");
    return {
      ok: true,
      data: undefined,
      message: "Barang berhasil dihapus.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function addItemUnitAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.items.write");
    const parsed = addItemUnitSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data satuan tidak valid.",
      };
    }

    const data = parsed.data;
    const item = await db.query.items.findFirst({
      where: eq(items.id, data.itemId),
      columns: { id: true, sku: true },
    });
    if (!item) return { ok: false, error: "Barang tidak ditemukan." };

    const existingUnit = await db.query.itemUnits.findFirst({
      where: and(
        eq(itemUnits.itemId, data.itemId),
        eq(itemUnits.unit, data.unit)
      ),
    });
    if (existingUnit) {
      return { ok: false, error: `Satuan "${data.unit}" sudah ada pada barang ini.` };
    }

    await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(itemUnits)
        .values({
          itemId: data.itemId,
          unit: data.unit,
          factor: data.factor,
          sellPrice: data.sellPrice,
          lastBuyPrice: data.lastBuyPrice,
          isBase: false,
        })
        .returning({ id: itemUnits.id });

      await recordAudit(tx, {
        userId: actor.id,
        action: "add_item_unit",
        entity: "item_units",
        entityId: inserted.id,
        data: {
          itemId: data.itemId,
          sku: item.sku,
          unit: data.unit,
          factor: data.factor,
          sellPrice: data.sellPrice,
        },
      });
    });

    revalidatePath(`/master/barang/${data.itemId}`);
    revalidatePath("/master/barang");
    return {
      ok: true,
      data: undefined,
      message: `Satuan "${data.unit}" berhasil ditambahkan.`,
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateItemUnitAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.items.write");
    const parsed = updateItemUnitSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data satuan tidak valid.",
      };
    }

    const data = parsed.data;
    const existing = await db.query.itemUnits.findFirst({
      where: and(
        eq(itemUnits.id, data.id),
        eq(itemUnits.itemId, data.itemId)
      ),
    });
    if (!existing) {
      return { ok: false, error: "Satuan barang tidak ditemukan." };
    }

    const nextFactorScaled = toScaledInt(data.factor);
    const oldFactorScaled = toScaledInt(existing.factor);

    if (existing.isBase && nextFactorScaled !== 10_000n) {
      return {
        ok: false,
        error: "Faktor konversi satuan dasar selalu harus bernilai 1.",
      };
    }

    if (
      !existing.isBase &&
      nextFactorScaled !== oldFactorScaled &&
      (await isItemUnitUsed(data.itemId, existing.unit))
    ) {
      return {
        ok: false,
        error:
          "Faktor konversi satuan yang sudah dipakai di transaksi tidak dapat diubah (M-7).",
      };
    }

    await db.transaction(async (tx) => {
      await tx
        .update(itemUnits)
        .set({
          factor: existing.isBase ? "1" : data.factor,
          sellPrice: data.sellPrice,
          lastBuyPrice: data.lastBuyPrice,
        })
        .where(eq(itemUnits.id, data.id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "update_item_unit",
        entity: "item_units",
        entityId: data.id,
        data: {
          itemId: data.itemId,
          unit: existing.unit,
          factor: existing.isBase ? "1" : data.factor,
          sellPrice: data.sellPrice,
          lastBuyPrice: data.lastBuyPrice,
        },
      });
    });

    revalidatePath(`/master/barang/${data.itemId}`);
    revalidatePath("/master/barang");
    return {
      ok: true,
      data: undefined,
      message: `Satuan "${existing.unit}" berhasil diperbarui.`,
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteItemUnitAction(
  unitId: string,
  itemId: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.items.write");
    const existing = await db.query.itemUnits.findFirst({
      where: and(eq(itemUnits.id, unitId), eq(itemUnits.itemId, itemId)),
    });
    if (!existing) {
      return { ok: false, error: "Satuan barang tidak ditemukan." };
    }
    if (existing.isBase) {
      return { ok: false, error: "Satuan dasar tidak dapat dihapus." };
    }
    if (await isItemUnitUsed(itemId, existing.unit)) {
      return {
        ok: false,
        error: "Satuan sudah dipakai di transaksi dan tidak dapat dihapus (M-7).",
      };
    }
    if (await isItemUnitReferencedByCustomerPrice(itemId, existing.unit)) {
      return {
        ok: false,
        error:
          "Satuan masih dipakai pada harga khusus pelanggan. Hapus harga khusus terkait terlebih dahulu.",
      };
    }

    await db.transaction(async (tx) => {
      await tx.delete(itemUnits).where(eq(itemUnits.id, unitId));
      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_item_unit",
        entity: "item_units",
        entityId: unitId,
        data: { itemId, unit: existing.unit },
      });
    });

    revalidatePath(`/master/barang/${itemId}`);
    revalidatePath("/master/barang");
    return {
      ok: true,
      data: undefined,
      message: `Satuan "${existing.unit}" berhasil dihapus.`,
    };
  } catch (err) {
    return toActionError(err);
  }
}
