"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { warehouses } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { isWarehouseUsed } from "@/lib/usage-checks";
import {
  updateWarehouseSchema,
  warehouseSchema,
} from "@/lib/validations/warehouses";

export async function createWarehouseAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("master.warehouses.write");
    const parsed = warehouseSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data gudang tidak valid.",
      };
    }

    const data = parsed.data;
    const code = data.code.toUpperCase();
    const existing = await db.query.warehouses.findFirst({
      where: eq(warehouses.code, code),
      columns: { id: true },
    });
    if (existing) {
      return { ok: false, error: `Kode gudang "${code}" sudah terdaftar.` };
    }

    const createdId = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(warehouses)
        .values({
          code,
          name: data.name,
          address: data.address,
          active: data.active,
        })
        .returning({ id: warehouses.id });

      await recordAudit(tx, {
        userId: actor.id,
        action: "create_warehouse",
        entity: "warehouses",
        entityId: row.id,
        data: { code, name: data.name, active: data.active },
      });

      return row.id;
    });

    revalidatePath("/master/gudang");
    revalidatePath("/");
    return {
      ok: true,
      data: { id: createdId },
      message: "Gudang berhasil ditambahkan.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateWarehouseAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.warehouses.write");
    const parsed = updateWarehouseSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data gudang tidak valid.",
      };
    }

    const data = parsed.data;
    const code = data.code.toUpperCase();
    const conflict = await db.query.warehouses.findFirst({
      where: and(eq(warehouses.code, code), ne(warehouses.id, data.id)),
      columns: { id: true },
    });
    if (conflict) {
      return { ok: false, error: `Kode gudang "${code}" sudah dipakai gudang lain.` };
    }

    const errMsg = await db.transaction(async (tx) => {
      const existing = await tx.query.warehouses.findFirst({
        where: eq(warehouses.id, data.id),
      });
      if (!existing) return "Gudang tidak ditemukan.";

      await tx
        .update(warehouses)
        .set({
          code,
          name: data.name,
          address: data.address,
          active: data.active,
          updatedAt: new Date(),
        })
        .where(eq(warehouses.id, data.id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "update_warehouse",
        entity: "warehouses",
        entityId: data.id,
        data: { code, name: data.name, active: data.active },
      });

      return null;
    });

    if (errMsg) return { ok: false, error: errMsg };

    revalidatePath("/master/gudang");
    revalidatePath("/");
    return {
      ok: true,
      data: undefined,
      message: "Data gudang berhasil diperbarui.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteWarehouseAction(
  id: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.warehouses.write");
    if (await isWarehouseUsed(id)) {
      return {
        ok: false,
        error:
          "Gudang sudah memiliki riwayat stok atau transaksi sehingga tidak dapat dihapus. Nonaktifkan saja gudang ini (M-7).",
      };
    }

    const errMsg = await db.transaction(async (tx) => {
      const existing = await tx.query.warehouses.findFirst({
        where: eq(warehouses.id, id),
      });
      if (!existing) return "Gudang tidak ditemukan.";

      await tx.delete(warehouses).where(eq(warehouses.id, id));
      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_warehouse",
        entity: "warehouses",
        entityId: id,
        data: { code: existing.code, name: existing.name },
      });
      return null;
    });

    if (errMsg) return { ok: false, error: errMsg };

    revalidatePath("/master/gudang");
    revalidatePath("/");
    return {
      ok: true,
      data: undefined,
      message: "Gudang berhasil dihapus.",
    };
  } catch (err) {
    return toActionError(err);
  }
}
