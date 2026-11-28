"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { suppliers } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { isSupplierUsed } from "@/lib/usage-checks";
import { supplierSchema, updateSupplierSchema } from "@/lib/validations/suppliers";

export async function createSupplierAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("master.suppliers.write");
    const parsed = supplierSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data pemasok tidak valid.",
      };
    }

    const data = parsed.data;
    const code = data.code.toUpperCase();
    const existing = await db.query.suppliers.findFirst({
      where: eq(suppliers.code, code),
      columns: { id: true },
    });
    if (existing) {
      return { ok: false, error: `Kode pemasok "${code}" sudah terdaftar.` };
    }

    const createdId = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(suppliers)
        .values({
          code,
          name: data.name,
          address: data.address,
          npwp: data.npwp?.trim() ? data.npwp.trim() : null,
          termDays: data.termDays,
          contactName: data.contactName,
          contactPhone: data.contactPhone,
          contactEmail: data.contactEmail,
          active: data.active,
        })
        .returning({ id: suppliers.id });

      await recordAudit(tx, {
        userId: actor.id,
        action: "create_supplier",
        entity: "suppliers",
        entityId: row.id,
        data: { code, name: data.name, termDays: data.termDays },
      });

      return row.id;
    });

    revalidatePath("/master/pemasok");
    revalidatePath("/");
    return {
      ok: true,
      data: { id: createdId },
      message: "Pemasok berhasil ditambahkan.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateSupplierAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.suppliers.write");
    const parsed = updateSupplierSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data pemasok tidak valid.",
      };
    }

    const data = parsed.data;
    const code = data.code.toUpperCase();
    const conflict = await db.query.suppliers.findFirst({
      where: and(eq(suppliers.code, code), ne(suppliers.id, data.id)),
      columns: { id: true },
    });
    if (conflict) {
      return {
        ok: false,
        error: `Kode pemasok "${code}" sudah digunakan pemasok lain.`,
      };
    }

    const errMsg = await db.transaction(async (tx) => {
      const existing = await tx.query.suppliers.findFirst({
        where: eq(suppliers.id, data.id),
      });
      if (!existing) return "Pemasok tidak ditemukan.";

      await tx
        .update(suppliers)
        .set({
          code,
          name: data.name,
          address: data.address,
          npwp: data.npwp?.trim() ? data.npwp.trim() : null,
          termDays: data.termDays,
          contactName: data.contactName,
          contactPhone: data.contactPhone,
          contactEmail: data.contactEmail,
          active: data.active,
          updatedAt: new Date(),
        })
        .where(eq(suppliers.id, data.id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "update_supplier",
        entity: "suppliers",
        entityId: data.id,
        data: { code, name: data.name, active: data.active },
      });

      return null;
    });

    if (errMsg) return { ok: false, error: errMsg };

    revalidatePath("/master/pemasok");
    revalidatePath("/");
    return {
      ok: true,
      data: undefined,
      message: "Data pemasok berhasil diperbarui.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteSupplierAction(
  id: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("master.suppliers.write");
    if (await isSupplierUsed(id)) {
      return {
        ok: false,
        error:
          "Pemasok sudah memiliki riwayat transaksi sehingga tidak dapat dihapus. Nonaktifkan saja pemasok ini (M-7).",
      };
    }

    const errMsg = await db.transaction(async (tx) => {
      const existing = await tx.query.suppliers.findFirst({
        where: eq(suppliers.id, id),
      });
      if (!existing) return "Pemasok tidak ditemukan.";

      await tx.delete(suppliers).where(eq(suppliers.id, id));
      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_supplier",
        entity: "suppliers",
        entityId: id,
        data: { code: existing.code, name: existing.name },
      });
      return null;
    });

    if (errMsg) return { ok: false, error: errMsg };

    revalidatePath("/master/pemasok");
    revalidatePath("/");
    return {
      ok: true,
      data: undefined,
      message: "Pemasok berhasil dihapus.",
    };
  } catch (err) {
    return toActionError(err);
  }
}
