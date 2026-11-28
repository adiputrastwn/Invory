"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { customerPrices, customers, itemUnits } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { isCustomerUsed } from "@/lib/usage-checks";
import {
  customerPriceSchema,
  customerSchema,
  updateCustomerSchema,
} from "@/lib/validations/customers";

export async function createCustomerAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("master.customers.write");
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data pelanggan tidak valid.",
      };
    }

    const data = parsed.data;
    const code = data.code.toUpperCase();
    const existing = await db.query.customers.findFirst({
      where: eq(customers.code, code),
      columns: { id: true },
    });
    if (existing) {
      return { ok: false, error: `Kode pelanggan "${code}" sudah terdaftar.` };
    }

    const createdId = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(customers)
        .values({
          code,
          name: data.name,
          shipAddress: data.shipAddress,
          billAddress: data.billAddress,
          npwp: data.npwp?.trim() ? data.npwp.trim() : null,
          termDays: data.termDays,
          contactName: data.contactName,
          contactPhone: data.contactPhone,
          contactEmail: data.contactEmail,
          active: data.active,
        })
        .returning({ id: customers.id });

      await recordAudit(tx, {
        userId: actor.id,
        action: "create_customer",
        entity: "customers",
        entityId: row.id,
        data: { code, name: data.name, termDays: data.termDays },
      });

      return row.id;
    });

    revalidatePath("/master/pelanggan");
    revalidatePath("/");
    return {
      ok: true,
      data: { id: createdId },
      message: "Pelanggan berhasil ditambahkan.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateCustomerAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.customers.write");
    const parsed = updateCustomerSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data pelanggan tidak valid.",
      };
    }

    const data = parsed.data;
    const code = data.code.toUpperCase();
    const conflict = await db.query.customers.findFirst({
      where: and(eq(customers.code, code), ne(customers.id, data.id)),
      columns: { id: true },
    });
    if (conflict) {
      return {
        ok: false,
        error: `Kode pelanggan "${code}" sudah digunakan pelanggan lain.`,
      };
    }

    const errMsg = await db.transaction(async (tx) => {
      const existing = await tx.query.customers.findFirst({
        where: eq(customers.id, data.id),
      });
      if (!existing) return "Pelanggan tidak ditemukan.";

      await tx
        .update(customers)
        .set({
          code,
          name: data.name,
          shipAddress: data.shipAddress,
          billAddress: data.billAddress,
          npwp: data.npwp?.trim() ? data.npwp.trim() : null,
          termDays: data.termDays,
          contactName: data.contactName,
          contactPhone: data.contactPhone,
          contactEmail: data.contactEmail,
          active: data.active,
          updatedAt: new Date(),
        })
        .where(eq(customers.id, data.id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "update_customer",
        entity: "customers",
        entityId: data.id,
        data: { code, name: data.name, active: data.active },
      });

      return null;
    });

    if (errMsg) return { ok: false, error: errMsg };

    revalidatePath("/master/pelanggan");
    revalidatePath(`/master/pelanggan/${data.id}`);
    revalidatePath("/");
    return {
      ok: true,
      data: undefined,
      message: "Data pelanggan berhasil diperbarui.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteCustomerAction(
  id: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.customers.write");
    if (await isCustomerUsed(id)) {
      return {
        ok: false,
        error:
          "Pelanggan masih memiliki harga khusus atau riwayat transaksi. Hapus harga khusus terlebih dahulu atau nonaktifkan pelanggan ini (M-7).",
      };
    }

    const errMsg = await db.transaction(async (tx) => {
      const existing = await tx.query.customers.findFirst({
        where: eq(customers.id, id),
      });
      if (!existing) return "Pelanggan tidak ditemukan.";

      await tx.delete(customers).where(eq(customers.id, id));
      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_customer",
        entity: "customers",
        entityId: id,
        data: { code: existing.code, name: existing.name },
      });
      return null;
    });

    if (errMsg) return { ok: false, error: errMsg };

    revalidatePath("/master/pelanggan");
    revalidatePath("/");
    return {
      ok: true,
      data: undefined,
      message: "Pelanggan berhasil dihapus.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function upsertCustomerPriceAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.customer_prices.write");
    const parsed = customerPriceSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data harga khusus tidak valid.",
      };
    }

    const data = parsed.data;
    const [cust, unitRow] = await Promise.all([
      db.query.customers.findFirst({
        where: eq(customers.id, data.customerId),
        columns: { id: true, code: true },
      }),
      db.query.itemUnits.findFirst({
        where: and(
          eq(itemUnits.itemId, data.itemId),
          eq(itemUnits.unit, data.unit)
        ),
        columns: { id: true, unit: true },
      }),
    ]);

    if (!cust) return { ok: false, error: "Pelanggan tidak ditemukan." };
    if (!unitRow) {
      return {
        ok: false,
        error: "Kombinasi barang dan satuan tersebut tidak ditemukan.",
      };
    }

    await db.transaction(async (tx) => {
      await tx
        .insert(customerPrices)
        .values({
          customerId: data.customerId,
          itemId: data.itemId,
          unit: data.unit,
          price: data.price,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            customerPrices.customerId,
            customerPrices.itemId,
            customerPrices.unit,
          ],
          set: {
            price: data.price,
            updatedAt: new Date(),
          },
        });

      await recordAudit(tx, {
        userId: actor.id,
        action: "upsert_customer_price",
        entity: "customer_prices",
        entityId: `${data.customerId}:${data.itemId}:${data.unit}`,
        data: {
          customerCode: cust.code,
          itemId: data.itemId,
          unit: data.unit,
          price: data.price,
        },
      });
    });

    revalidatePath(`/master/pelanggan/${data.customerId}`);
    revalidatePath("/master/pelanggan");
    return {
      ok: true,
      data: undefined,
      message: "Harga khusus pelanggan berhasil disimpan.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteCustomerPriceAction(
  customerId: string,
  itemId: string,
  unit: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.customer_prices.write");

    await db.transaction(async (tx) => {
      await tx
        .delete(customerPrices)
        .where(
          and(
            eq(customerPrices.customerId, customerId),
            eq(customerPrices.itemId, itemId),
            eq(customerPrices.unit, unit)
          )
        );

      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_customer_price",
        entity: "customer_prices",
        entityId: `${customerId}:${itemId}:${unit}`,
        data: { customerId, itemId, unit },
      });
    });

    revalidatePath(`/master/pelanggan/${customerId}`);
    revalidatePath("/master/pelanggan");
    return {
      ok: true,
      data: undefined,
      message: "Harga khusus berhasil dihapus.",
    };
  } catch (err) {
    return toActionError(err);
  }
}
