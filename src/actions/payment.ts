"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { invoices, payments } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { nextDocNumber } from "@/lib/doc-sequence";
import {
  canRecordPayment,
  computeInvoicePaymentStatus,
} from "@/lib/invoice-status";
import { recordPaymentSchema } from "@/lib/validations/sales";

function revalidatePaymentPaths(invoiceId?: string) {
  revalidatePath("/");
  revalidatePath("/penjualan/pembayaran");
  revalidatePath("/penjualan/invoice");
  if (invoiceId) {
    revalidatePath(`/penjualan/invoice/${invoiceId}`);
    revalidatePath(`/penjualan/invoice/${invoiceId}/cetak`);
  }
}

export async function recordPaymentAction(
  input: unknown
): Promise<ActionResult<{ id: string; number: string; invoiceStatus: string }>> {
  try {
    const actor = await requirePermission("payment.write");
    const parsed = recordPaymentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? "Data pembayaran tidak valid.",
      };
    }

    const data = parsed.data;

    const result = await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        number: string | null;
        total: string;
        paid_amount: string;
        status: string;
        version: number;
      }>(sql`
        SELECT id, number, total::text, paid_amount::text, status, version
        FROM invoices
        WHERE id = ${data.invoiceId}::uuid
        FOR UPDATE
      `);

      const inv = locked.rows[0];
      if (!inv) {
        throw new Error("Invoice tidak ditemukan.");
      }

      const total = Number(inv.total);
      const currentPaid = Number(inv.paid_amount);
      const check = canRecordPayment(
        { status: inv.status, total, paidAmount: currentPaid },
        data.amount
      );
      if (!check.ok) {
        throw new Error(check.reason);
      }

      const kwNumber = await nextDocNumber(tx, "KW", data.date);

      const [created] = await tx
        .insert(payments)
        .values({
          invoiceId: inv.id,
          number: kwNumber,
          date: data.date,
          amount: data.amount,
          method: data.method,
          reference: data.reference,
          note: data.note,
          createdBy: actor.id,
        })
        .returning({ id: payments.id });

      const nextPaid = currentPaid + data.amount;
      const nextStatus = computeInvoicePaymentStatus(total, nextPaid);

      await tx
        .update(invoices)
        .set({
          paidAmount: nextPaid,
          status: nextStatus,
          version: Number(inv.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, inv.id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "create_payment",
        entity: "payments",
        entityId: created.id,
        data: {
          number: kwNumber,
          invoiceId: inv.id,
          invoiceNumber: inv.number,
          amount: data.amount,
          method: data.method,
          invoiceStatus: nextStatus,
        },
      });

      return { id: created.id, number: kwNumber, invoiceStatus: nextStatus };
    });

    revalidatePaymentPaths(data.invoiceId);
    return {
      ok: true,
      data: result,
      message: `Pembayaran berhasil dicatat (${result.number}).`,
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deletePaymentAction(
  id: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("payment.write");

    const invoiceId = await db.transaction(async (tx) => {
      const existing = await tx.query.payments.findFirst({
        where: eq(payments.id, id),
      });
      if (!existing) {
        throw new Error("Data pembayaran tidak ditemukan.");
      }

      const lockedInv = await tx.execute<{
        id: string;
        number: string | null;
        total: string;
        status: string;
        version: number;
      }>(sql`
        SELECT id, number, total::text, status, version
        FROM invoices
        WHERE id = ${existing.invoiceId}::uuid
        FOR UPDATE
      `);

      const inv = lockedInv.rows[0];
      if (!inv) {
        throw new Error("Invoice acuan tidak ditemukan.");
      }

      await tx.delete(payments).where(eq(payments.id, id));

      const sumRows = await tx
        .select({
          totalPaid: sql<string>`COALESCE(SUM(${payments.amount}), 0)::text`,
        })
        .from(payments)
        .where(eq(payments.invoiceId, inv.id));

      const nextPaid = Number(sumRows[0]?.totalPaid ?? 0);
      const nextStatus = computeInvoicePaymentStatus(
        Number(inv.total),
        nextPaid
      );

      await tx
        .update(invoices)
        .set({
          paidAmount: nextPaid,
          status: nextStatus,
          version: Number(inv.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, inv.id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_payment",
        entity: "payments",
        entityId: id,
        data: {
          number: existing.number,
          invoiceId: inv.id,
          invoiceNumber: inv.number,
          deletedAmount: existing.amount,
          nextPaid,
          invoiceStatus: nextStatus,
        },
      });

      return inv.id;
    });

    revalidatePaymentPaths(invoiceId);
    return {
      ok: true,
      data: undefined,
      message: "Pembayaran berhasil dihapus dan saldo piutang invoice telah diperbarui.",
    };
  } catch (err) {
    return toActionError(err);
  }
}
