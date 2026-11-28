"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  companySettings,
  customers,
  deliveryOrderLines,
  deliveryOrders,
  invoiceLines,
  invoices,
  payments,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { nextDocNumber } from "@/lib/doc-sequence";
import {
  canCancelInvoice,
  canPostInvoice,
  computeDueDate,
} from "@/lib/invoice-status";
import { OptimisticLockError } from "@/lib/stock-ledger";
import { calculateLineAmount, calculateTax } from "@/lib/tax";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import {
  cancelInvoiceSchema,
  invoiceDraftSchema,
  invoiceVersionSchema,
} from "@/lib/validations/sales";

export type UnbilledDoLineOption = {
  doLineId: string;
  doId: string;
  doNumber: string;
  doDate: string;
  itemId: string;
  sku: string;
  itemName: string;
  unit: string;
  qty: string;
  price: number;
  priceSource: string;
  taxable: boolean;
};

export type UnbilledDoOption = {
  id: string;
  number: string;
  date: string;
  status: string;
  warehouseName: string;
  lines: UnbilledDoLineOption[];
};

function revalidateInvoicePaths(invoiceId?: string) {
  revalidatePath("/");
  revalidatePath("/penjualan/invoice");
  revalidatePath("/penjualan/surat-jalan");
  revalidatePath("/penjualan/pembayaran");
  if (invoiceId) {
    revalidatePath(`/penjualan/invoice/${invoiceId}`);
    revalidatePath(`/penjualan/invoice/${invoiceId}/cetak`);
  }
}

function mapInvoiceError(err: unknown): { ok: false; error: string } {
  if (err instanceof OptimisticLockError) {
    return { ok: false, error: err.message };
  }
  const msg =
    String(err) + " " + String((err as { cause?: unknown })?.cause ?? "");
  if (msg.includes("inv_lines_active_do_line_uniq")) {
    return {
      ok: false,
      error: "Salah satu baris Surat Jalan sudah masuk ke invoice aktif lain (AB-2).",
    };
  }
  return toActionError(err);
}

export async function getUnbilledDosForCustomerAction(
  customerId: string,
  excludeInvoiceId?: string
): Promise<
  ActionResult<{
    customerTermDays: number;
    deliveryOrders: UnbilledDoOption[];
  }>
> {
  try {
    await requirePermission("invoice.read");
    if (!customerId?.trim()) {
      return {
        ok: true,
        data: { customerTermDays: 30, deliveryOrders: [] },
      };
    }

    const [customer, doRows] = await Promise.all([
      db.query.customers.findFirst({
        where: eq(customers.id, customerId),
        columns: { termDays: true },
      }),
      db.query.deliveryOrders.findMany({
        where: and(
          eq(deliveryOrders.customerId, customerId),
          inArray(deliveryOrders.status, ["posted", "delivered"])
        ),
        with: {
          warehouse: { columns: { name: true } },
          lines: {
            with: {
              item: { columns: { sku: true, name: true, taxable: true } },
            },
          },
        },
        orderBy: [asc(deliveryOrders.date), asc(deliveryOrders.createdAt)],
      }),
    ]);

    const allDoLineIds = doRows.flatMap((d) => d.lines.map((l) => l.id));
    const claimedSet = new Set<string>();

    if (allDoLineIds.length > 0) {
      const claimConditions = [
        inArray(invoiceLines.doLineId, allDoLineIds),
        eq(invoiceLines.isActive, true),
      ];
      if (excludeInvoiceId) {
        claimConditions.push(ne(invoiceLines.invoiceId, excludeInvoiceId));
      }
      const claimedRows = await db
        .select({ doLineId: invoiceLines.doLineId })
        .from(invoiceLines)
        .where(and(...claimConditions));
      for (const r of claimedRows) {
        if (r.doLineId) claimedSet.add(r.doLineId);
      }
    }

    const result: UnbilledDoOption[] = doRows
      .map((d) => ({
        id: d.id,
        number: d.number ?? "-",
        date: d.date,
        status: d.status,
        warehouseName: d.warehouse.name,
        lines: d.lines
          .filter((l) => !claimedSet.has(l.id))
          .map((l) => ({
            doLineId: l.id,
            doId: d.id,
            doNumber: d.number ?? "-",
            doDate: d.date,
            itemId: l.itemId,
            sku: l.item.sku,
            itemName: l.item.name,
            unit: l.unit,
            qty: fromScaledInt(toScaledInt(l.qty)),
            price: l.price,
            priceSource: l.priceSource,
            taxable: l.item.taxable,
          })),
      }))
      .filter((d) => d.lines.length > 0);

    return {
      ok: true,
      data: {
        customerTermDays: customer?.termDays ?? 30,
        deliveryOrders: result,
      },
    };
  } catch (err) {
    return mapInvoiceError(err);
  }
}

export async function saveInvoiceDraftAction(
  input: unknown
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const actor = await requirePermission("invoice.write");
    const parsed = invoiceDraftSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data Invoice tidak valid.",
      };
    }

    const data = parsed.data;
    const [customer, settings] = await Promise.all([
      db.query.customers.findFirst({ where: eq(customers.id, data.customerId) }),
      db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
    ]);

    if (!customer || !customer.active) {
      return {
        ok: false,
        error: "Pelanggan tidak ditemukan atau berstatus nonaktif.",
      };
    }

    const dueDate = data.dueDate?.trim()
      ? data.dueDate.trim()
      : computeDueDate(data.date, customer.termDays);

    const requestedDoLineIds = data.lines
      .map((l) => l.doLineId)
      .filter((id): id is string => Boolean(id));

    if (new Set(requestedDoLineIds).size !== requestedDoLineIds.length) {
      return {
        ok: false,
        error: "Baris Surat Jalan yang sama tidak boleh dimasukkan lebih dari satu kali.",
      };
    }

    const doLineMap = new Map<
      string,
      {
        id: string;
        itemId: string;
        unit: string;
        qty: string;
        price: number;
        itemSku: string;
        itemName: string;
        customerId: string;
        doStatus: string;
      }
    >();

    if (requestedDoLineIds.length > 0) {
      const rows = await db.query.deliveryOrderLines.findMany({
        where: inArray(deliveryOrderLines.id, requestedDoLineIds),
        with: {
          deliveryOrder: {
            columns: { customerId: true, status: true },
          },
          item: {
            columns: { sku: true, name: true },
          },
        },
      });
      for (const r of rows) {
        doLineMap.set(r.id, {
          id: r.id,
          itemId: r.itemId,
          unit: r.unit,
          qty: r.qty,
          price: r.price,
          itemSku: r.item.sku,
          itemName: r.item.name,
          customerId: r.deliveryOrder.customerId,
          doStatus: r.deliveryOrder.status,
        });
      }
    }

    const computedLines: Array<{
      doLineId: string | null;
      itemId: string | null;
      unit: string;
      description: string;
      qty: string;
      price: number;
      discountPct: string;
      amount: number;
      taxable: boolean;
    }> = [];

    const priceOverrides: Array<{
      sku: string;
      unit: string;
      defaultPrice: number;
      overridePrice: number;
    }> = [];

    for (const line of data.lines) {
      if (line.doLineId) {
        const ref = doLineMap.get(line.doLineId);
        if (!ref) {
          return {
            ok: false,
            error: "Salah satu baris Surat Jalan acuan tidak ditemukan.",
          };
        }
        if (ref.customerId !== customer.id) {
          return {
            ok: false,
            error: "Semua Surat Jalan dalam satu Invoice harus milik pelanggan yang sama.",
          };
        }
        if (ref.doStatus !== "posted" && ref.doStatus !== "delivered") {
          return {
            ok: false,
            error: "Hanya Surat Jalan berstatus Diposting atau Terkirim yang dapat ditagih.",
          };
        }

        // Lock qty & unit from Surat Jalan (INV-1), allow price/discount/taxable update
        const lockedQty = fromScaledInt(toScaledInt(ref.qty));
        const discPct = Number(line.discountPct).toFixed(2);
        const amount = calculateLineAmount(lockedQty, line.price, discPct);
        const description = line.description.trim() || ref.itemName;

        if (line.price !== ref.price) {
          priceOverrides.push({
            sku: ref.itemSku,
            unit: ref.unit,
            defaultPrice: ref.price,
            overridePrice: line.price,
          });
        }

        computedLines.push({
          doLineId: ref.id,
          itemId: ref.itemId,
          unit: ref.unit,
          description,
          qty: lockedQty,
          price: line.price,
          discountPct: discPct,
          amount,
          taxable: line.taxable,
        });
      } else {
        const qtyStr = fromScaledInt(toScaledInt(line.qty));
        const discPct = Number(line.discountPct).toFixed(2);
        const amount = calculateLineAmount(qtyStr, line.price, discPct);

        computedLines.push({
          doLineId: null,
          itemId: line.itemId ?? null,
          unit: line.unit.trim(),
          description: line.description.trim(),
          qty: qtyStr,
          price: line.price,
          discountPct: discPct,
          amount,
          taxable: line.taxable,
        });
      }
    }

    const saved = await db.transaction(async (tx) => {
      if (requestedDoLineIds.length > 0) {
        const claimConditions = [
          inArray(invoiceLines.doLineId, requestedDoLineIds),
          eq(invoiceLines.isActive, true),
        ];
        if (data.id) {
          claimConditions.push(ne(invoiceLines.invoiceId, data.id));
        }
        const alreadyClaimed = await tx
          .select({ id: invoiceLines.id })
          .from(invoiceLines)
          .where(and(...claimConditions))
          .limit(1);

        if (alreadyClaimed.length > 0) {
          throw new Error(
            "Salah satu baris Surat Jalan sudah masuk ke invoice aktif lain (AB-2)."
          );
        }
      }

      if (data.id) {
        if (!data.version) {
          throw new OptimisticLockError();
        }
        const existing = await tx.query.invoices.findFirst({
          where: eq(invoices.id, data.id),
        });
        if (!existing) {
          throw new Error("Invoice tidak ditemukan.");
        }
        if (existing.status !== "draft" || existing.version !== data.version) {
          throw new OptimisticLockError();
        }

        const taxEnabled =
          data.taxEnabled !== undefined ? data.taxEnabled : existing.taxEnabled;
        const taxResult = calculateTax(
          computedLines.map((l) => ({ amount: l.amount, taxable: l.taxable })),
          data.discount,
          {
            taxEnabled,
            taxRate: existing.taxRate,
            dppNum: existing.dppNum,
            dppDen: existing.dppDen,
            priceIncludesTax: existing.priceIncludesTax,
          }
        );

        const [updated] = await tx
          .update(invoices)
          .set({
            date: data.date,
            dueDate,
            customerId: customer.id,
            taxEnabled,
            subtotal: taxResult.subtotal,
            discount: taxResult.discount,
            dpp: taxResult.dpp,
            tax: taxResult.tax,
            total: taxResult.total,
            note: data.note,
            version: existing.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(invoices.id, data.id),
              eq(invoices.status, "draft"),
              eq(invoices.version, data.version)
            )
          )
          .returning({ id: invoices.id, version: invoices.version });

        if (!updated) {
          throw new OptimisticLockError();
        }

        await tx.delete(invoiceLines).where(eq(invoiceLines.invoiceId, updated.id));
        await tx.insert(invoiceLines).values(
          computedLines.map((l) => ({
            invoiceId: updated.id,
            doLineId: l.doLineId,
            isActive: true,
            itemId: l.itemId,
            unit: l.unit,
            description: l.description,
            qty: l.qty,
            price: l.price,
            discountPct: l.discountPct,
            amount: l.amount,
            taxable: l.taxable,
          }))
        );

        await recordAudit(tx, {
          userId: actor.id,
          action: "update_invoice_draft",
          entity: "invoices",
          entityId: updated.id,
          data: {
            version: updated.version,
            total: taxResult.total,
            taxToggledOff: existing.taxEnabled && !taxEnabled,
            priceOverrides,
          },
        });

        return updated;
      }

      const defaultTaxEnabled = settings?.taxEnabled ?? true;
      const taxEnabled =
        data.taxEnabled !== undefined ? data.taxEnabled : defaultTaxEnabled;
      const taxRate = settings?.taxRate ?? "12.00";
      const dppNum = settings?.dppNum ?? 11;
      const dppDen = settings?.dppDen ?? 12;
      const priceIncludesTax = settings?.priceIncludesTax ?? false;

      const taxResult = calculateTax(
        computedLines.map((l) => ({ amount: l.amount, taxable: l.taxable })),
        data.discount,
        {
          taxEnabled,
          taxRate,
          dppNum,
          dppDen,
          priceIncludesTax,
        }
      );

      const [created] = await tx
        .insert(invoices)
        .values({
          date: data.date,
          dueDate,
          customerId: customer.id,
          status: "draft",
          version: 1,
          createdBy: actor.id,
          taxEnabled,
          taxRate,
          dppNum,
          dppDen,
          priceIncludesTax,
          subtotal: taxResult.subtotal,
          discount: taxResult.discount,
          dpp: taxResult.dpp,
          tax: taxResult.tax,
          total: taxResult.total,
          paidAmount: 0,
          note: data.note,
        })
        .returning({ id: invoices.id, version: invoices.version });

      await tx.insert(invoiceLines).values(
        computedLines.map((l) => ({
          invoiceId: created.id,
          doLineId: l.doLineId,
          isActive: true,
          itemId: l.itemId,
          unit: l.unit,
          description: l.description,
          qty: l.qty,
          price: l.price,
          discountPct: l.discountPct,
          amount: l.amount,
          taxable: l.taxable,
        }))
      );

      await recordAudit(tx, {
        userId: actor.id,
        action: "create_invoice_draft",
        entity: "invoices",
        entityId: created.id,
        data: {
          customerCode: customer.code,
          total: taxResult.total,
          taxToggledManual: taxEnabled !== defaultTaxEnabled,
          priceOverrides,
        },
      });

      return created;
    });

    revalidateInvoicePaths(saved.id);
    return {
      ok: true,
      data: saved,
      message: "Draft Invoice berhasil disimpan.",
    };
  } catch (err) {
    return mapInvoiceError(err);
  }
}

export async function deleteInvoiceDraftAction(
  id: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("invoice.write");

    await db.transaction(async (tx) => {
      const existing = await tx.query.invoices.findFirst({
        where: eq(invoices.id, id),
      });
      if (!existing) throw new Error("Invoice tidak ditemukan.");
      if (existing.status !== "draft") {
        throw new Error("Hanya Invoice berstatus draft yang dapat dihapus.");
      }

      await tx.delete(invoices).where(eq(invoices.id, id));
      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_invoice_draft",
        entity: "invoices",
        entityId: id,
      });
    });

    revalidateInvoicePaths();
    return {
      ok: true,
      data: undefined,
      message: "Draft Invoice berhasil dihapus.",
    };
  } catch (err) {
    return mapInvoiceError(err);
  }
}

export async function postInvoiceAction(
  input: unknown
): Promise<ActionResult<{ number: string }>> {
  try {
    const actor = await requirePermission("invoice.write");
    const parsed = invoiceVersionSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Parameter posting Invoice tidak valid." };
    }

    const { id, version } = parsed.data;

    const invNumber = await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        date: string;
        total: string;
        status: string;
        version: number;
      }>(sql`
        SELECT id, date::text, total::text, status, version
        FROM invoices
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const inv = locked.rows[0];
      if (!inv) throw new Error("Invoice tidak ditemukan.");
      if (Number(inv.version) !== version) {
        throw new OptimisticLockError();
      }

      const check = canPostInvoice(inv);
      if (!check.ok) {
        throw new Error(check.reason);
      }

      const lines = await tx.query.invoiceLines.findMany({
        where: eq(invoiceLines.invoiceId, id),
      });
      if (lines.length === 0) {
        throw new Error("Invoice tidak dapat diposting tanpa baris tagihan.");
      }

      const doLineIds = lines
        .map((l) => l.doLineId)
        .filter((v): v is string => Boolean(v));
      if (doLineIds.length > 0) {
        const linkedDoLines = await tx.query.deliveryOrderLines.findMany({
          where: inArray(deliveryOrderLines.id, doLineIds),
          with: {
            deliveryOrder: { columns: { number: true, status: true } },
          },
        });
        for (const dl of linkedDoLines) {
          if (
            dl.deliveryOrder.status !== "posted" &&
            dl.deliveryOrder.status !== "delivered"
          ) {
            throw new Error(
              `Surat Jalan ${dl.deliveryOrder.number ?? ""} sudah tidak aktif dan tidak dapat ditagih.`
            );
          }
        }
      }

      const generatedNo = await nextDocNumber(tx, "INV", inv.date);
      const nextStatus = Number(inv.total) === 0 ? "paid" : "unpaid";

      await tx
        .update(invoices)
        .set({
          number: generatedNo,
          status: nextStatus,
          postedBy: actor.id,
          postedAt: new Date(),
          version: Number(inv.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "post_invoice",
        entity: "invoices",
        entityId: id,
        data: {
          number: generatedNo,
          total: Number(inv.total),
          status: nextStatus,
        },
      });

      return generatedNo;
    });

    revalidateInvoicePaths(id);
    return {
      ok: true,
      data: { number: invNumber },
      message: `Invoice berhasil diposting (${invNumber}).`,
    };
  } catch (err) {
    return mapInvoiceError(err);
  }
}

export async function cancelInvoiceAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("invoice.cancel");
    const parsed = cancelInvoiceSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? "Alasan pembatalan Invoice wajib diisi.",
      };
    }

    const { id, version, reason } = parsed.data;

    await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        number: string | null;
        status: string;
        paid_amount: string;
        version: number;
      }>(sql`
        SELECT id, number, status, paid_amount::text, version
        FROM invoices
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const inv = locked.rows[0];
      if (!inv) throw new Error("Invoice tidak ditemukan.");
      if (Number(inv.version) !== version) {
        throw new OptimisticLockError();
      }

      const paymentCountRows = await tx
        .select({ total: sql<number>`COUNT(*)::int` })
        .from(payments)
        .where(eq(payments.invoiceId, id));

      const hasPayments = Number(paymentCountRows[0]?.total ?? 0) > 0;
      const check = canCancelInvoice({
        status: inv.status,
        paidAmount: hasPayments ? Math.max(1, Number(inv.paid_amount)) : Number(inv.paid_amount),
      });
      if (!check.ok) {
        throw new Error(check.reason);
      }

      await tx
        .update(invoices)
        .set({
          status: "cancelled",
          cancelledBy: actor.id,
          cancelledAt: new Date(),
          cancelReason: reason,
          version: Number(inv.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, id));

      // INV-7: Release linked DO lines so SJ becomes unbilled again while preserving history
      await tx
        .update(invoiceLines)
        .set({ isActive: false })
        .where(eq(invoiceLines.invoiceId, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "cancel_invoice",
        entity: "invoices",
        entityId: id,
        data: {
          number: inv.number,
          reason,
        },
      });
    });

    revalidateInvoicePaths(id);
    return {
      ok: true,
      data: undefined,
      message: "Invoice dibatalkan dan Surat Jalan terkait kembali berstatus belum ditagih.",
    };
  } catch (err) {
    return mapInvoiceError(err);
  }
}
