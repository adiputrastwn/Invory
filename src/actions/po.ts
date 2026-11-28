"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  companySettings,
  items,
  purchaseOrderLines,
  purchaseOrders,
  suppliers,
  warehouses,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requireAnyPermission,
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { nextDocNumber } from "@/lib/doc-sequence";
import { findApproverUserIds, notifyUsers } from "@/lib/notifications";
import {
  canApprovePo,
  canCancelPo,
  canClosePo,
} from "@/lib/po-status";
import { resolveDefaultBuyPrice, type ResolvedBuyPrice } from "@/lib/pricing";
import { OptimisticLockError } from "@/lib/stock-ledger";
import { calculateLineAmount, calculateTax } from "@/lib/tax";
import { fromScaledInt, toBaseQty, toScaledInt } from "@/lib/units";
import {
  poDraftSchema,
  poReasonSchema,
  poVersionSchema,
} from "@/lib/validations/purchasing";

function revalidatePoPaths(poId?: string) {
  revalidatePath("/");
  revalidatePath("/pembelian/po");
  revalidatePath("/pembelian/persetujuan");
  revalidatePath("/pembelian/penerimaan");
  revalidatePath("/gudang/stok");
  if (poId) {
    revalidatePath(`/pembelian/po/${poId}`);
    revalidatePath(`/pembelian/po/${poId}/cetak`);
  }
}

function mapPoError(err: unknown): { ok: false; error: string } {
  if (err instanceof OptimisticLockError) {
    return { ok: false, error: err.message };
  }
  return toActionError(err);
}

export async function getDefaultBuyPriceAction(
  supplierId: string,
  itemId: string,
  unit: string
): Promise<ActionResult<ResolvedBuyPrice | null>> {
  try {
    await requirePermission("po.read");
    const resolved = await resolveDefaultBuyPrice(supplierId || null, itemId, unit);
    return { ok: true, data: resolved };
  } catch (err) {
    return mapPoError(err);
  }
}

export async function savePoDraftAction(
  input: unknown
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const actor = await requirePermission("po.write");
    const parsed = poDraftSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data Purchase Order tidak valid.",
      };
    }

    const data = parsed.data;
    const [supplier, warehouse, settings] = await Promise.all([
      db.query.suppliers.findFirst({ where: eq(suppliers.id, data.supplierId) }),
      db.query.warehouses.findFirst({ where: eq(warehouses.id, data.warehouseId) }),
      db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
    ]);

    if (!supplier || !supplier.active) {
      return { ok: false, error: "Pemasok tidak ditemukan atau berstatus nonaktif." };
    }
    if (!warehouse || !warehouse.active) {
      return { ok: false, error: "Gudang tujuan tidak ditemukan atau nonaktif." };
    }

    const itemIds = Array.from(new Set(data.lines.map((l) => l.itemId)));
    const itemRows = await db.query.items.findMany({
      where: inArray(items.id, itemIds),
      with: { units: true },
    });
    const itemMap = new Map(itemRows.map((i) => [i.id, i]));

    const computedLines: Array<{
      itemId: string;
      sku: string;
      unit: string;
      qty: string;
      factor: string;
      baseQty: string;
      price: number;
      discountPct: string;
      amount: number;
      taxable: boolean;
      defaultPrice: number;
    }> = [];

    for (const line of data.lines) {
      const item = itemMap.get(line.itemId);
      if (!item || !item.active) {
        return { ok: false, error: "Salah satu barang tidak ditemukan atau nonaktif." };
      }
      const unitObj = item.units.find((u) => u.unit === line.unit);
      if (!unitObj) {
        return {
          ok: false,
          error: `Satuan "${line.unit}" tidak terdaftar pada barang ${item.sku}.`,
        };
      }

      const defaultBuy = await resolveDefaultBuyPrice(
        supplier.id,
        item.id,
        unitObj.unit
      );
      const baseQty = toBaseQty(line.qty, unitObj.factor);
      const amount = calculateLineAmount(line.qty, line.price, line.discountPct);

      computedLines.push({
        itemId: item.id,
        sku: item.sku,
        unit: unitObj.unit,
        qty: fromScaledInt(toScaledInt(line.qty)),
        factor: fromScaledInt(toScaledInt(unitObj.factor)),
        baseQty,
        price: line.price,
        discountPct: Number(line.discountPct).toFixed(2),
        amount,
        taxable: item.taxable,
        defaultPrice: defaultBuy?.price ?? unitObj.lastBuyPrice,
      });
    }

    const priceOverrides = computedLines
      .filter((l) => l.price !== l.defaultPrice)
      .map((l) => ({
        sku: l.sku,
        unit: l.unit,
        defaultPrice: l.defaultPrice,
        overridePrice: l.price,
      }));

    const expectedDate = data.expectedDate?.trim() ? data.expectedDate.trim() : null;

    const saved = await db.transaction(async (tx) => {
      if (data.id) {
        if (!data.version) {
          throw new OptimisticLockError();
        }
        const existing = await tx.query.purchaseOrders.findFirst({
          where: eq(purchaseOrders.id, data.id),
        });
        if (!existing) {
          throw new Error("Purchase Order tidak ditemukan.");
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
          .update(purchaseOrders)
          .set({
            date: data.date,
            expectedDate,
            supplierId: supplier.id,
            warehouseId: warehouse.id,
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
              eq(purchaseOrders.id, data.id),
              eq(purchaseOrders.status, "draft"),
              eq(purchaseOrders.version, data.version)
            )
          )
          .returning({ id: purchaseOrders.id, version: purchaseOrders.version });

        if (!updated) {
          throw new OptimisticLockError();
        }

        await tx
          .delete(purchaseOrderLines)
          .where(eq(purchaseOrderLines.poId, updated.id));
        await tx.insert(purchaseOrderLines).values(
          computedLines.map((l) => ({
            poId: updated.id,
            itemId: l.itemId,
            unit: l.unit,
            qty: l.qty,
            factor: l.factor,
            baseQty: l.baseQty,
            price: l.price,
            discountPct: l.discountPct,
            amount: l.amount,
            taxable: l.taxable,
            receivedBaseQty: "0",
          }))
        );

        await recordAudit(tx, {
          userId: actor.id,
          action: "update_po_draft",
          entity: "purchase_orders",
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
        .insert(purchaseOrders)
        .values({
          date: data.date,
          expectedDate,
          supplierId: supplier.id,
          warehouseId: warehouse.id,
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
          note: data.note,
        })
        .returning({ id: purchaseOrders.id, version: purchaseOrders.version });

      await tx.insert(purchaseOrderLines).values(
        computedLines.map((l) => ({
          poId: created.id,
          itemId: l.itemId,
          unit: l.unit,
          qty: l.qty,
          factor: l.factor,
          baseQty: l.baseQty,
          price: l.price,
          discountPct: l.discountPct,
          amount: l.amount,
          taxable: l.taxable,
          receivedBaseQty: "0",
        }))
      );

      await recordAudit(tx, {
        userId: actor.id,
        action: "create_po_draft",
        entity: "purchase_orders",
        entityId: created.id,
        data: {
          supplierCode: supplier.code,
          total: taxResult.total,
          taxToggledManual: taxEnabled !== defaultTaxEnabled,
          priceOverrides,
        },
      });

      return created;
    });

    revalidatePoPaths(saved.id);
    return {
      ok: true,
      data: saved,
      message: "Draft Purchase Order berhasil disimpan.",
    };
  } catch (err) {
    return mapPoError(err);
  }
}

export async function deletePoDraftAction(
  id: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("po.write");

    await db.transaction(async (tx) => {
      const existing = await tx.query.purchaseOrders.findFirst({
        where: eq(purchaseOrders.id, id),
      });
      if (!existing) throw new Error("Purchase Order tidak ditemukan.");
      if (existing.status !== "draft") {
        throw new Error("Hanya PO berstatus draft yang dapat dihapus.");
      }

      await tx.delete(purchaseOrders).where(eq(purchaseOrders.id, id));
      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_po_draft",
        entity: "purchase_orders",
        entityId: id,
      });
    });

    revalidatePoPaths();
    return {
      ok: true,
      data: undefined,
      message: "Draft Purchase Order berhasil dihapus.",
    };
  } catch (err) {
    return mapPoError(err);
  }
}

export async function submitPoAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("po.write");
    const parsed = poVersionSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Parameter pengajuan PO tidak valid." };
    }

    const { id, version } = parsed.data;

    await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        status: string;
        version: number;
        created_by: string | null;
        supplier_id: string;
      }>(sql`
        SELECT id, status, version, created_by, supplier_id
        FROM purchase_orders
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const po = locked.rows[0];
      if (!po) throw new Error("Purchase Order tidak ditemukan.");
      if (po.status !== "draft" || Number(po.version) !== version) {
        throw new OptimisticLockError();
      }

      const lines = await tx.query.purchaseOrderLines.findMany({
        where: eq(purchaseOrderLines.poId, id),
        columns: { id: true },
      });
      if (lines.length === 0) {
        throw new Error("PO tidak dapat diajukan tanpa baris barang.");
      }

      await tx
        .update(purchaseOrders)
        .set({
          status: "pending_approval",
          submittedAt: new Date(),
          rejectReason: null,
          version: Number(po.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, id));

      const sup = await tx.query.suppliers.findFirst({
        where: eq(suppliers.id, po.supplier_id),
        columns: { name: true },
      });

      const approverIds = await findApproverUserIds(tx, po.created_by);
      await notifyUsers(
        tx,
        approverIds,
        `PO baru dari ${actor.name} (${sup?.name ?? "Pemasok"}) menunggu persetujuan Anda.`,
        `/pembelian/po/${id}`
      );

      await recordAudit(tx, {
        userId: actor.id,
        action: "submit_po",
        entity: "purchase_orders",
        entityId: id,
        data: { notifiedApprovers: approverIds.length },
      });
    });

    revalidatePoPaths(id);
    return {
      ok: true,
      data: undefined,
      message: "PO berhasil diajukan untuk persetujuan.",
    };
  } catch (err) {
    return mapPoError(err);
  }
}

export async function approvePoAction(
  input: unknown
): Promise<ActionResult<{ number: string }>> {
  try {
    const actor = await requirePermission("po.approve");
    const parsed = poVersionSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Parameter persetujuan PO tidak valid." };
    }

    const { id, version } = parsed.data;

    const poNumber = await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        date: string;
        status: string;
        version: number;
        created_by: string | null;
      }>(sql`
        SELECT id, date::text, status, version, created_by
        FROM purchase_orders
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const po = locked.rows[0];
      if (!po) throw new Error("Purchase Order tidak ditemukan.");
      if (Number(po.version) !== version) {
        throw new OptimisticLockError();
      }

      const check = canApprovePo(
        { status: po.status, createdBy: po.created_by },
        actor.id
      );
      if (!check.ok) {
        throw new Error(check.reason);
      }

      const generatedNo = await nextDocNumber(tx, "PO", po.date);

      await tx
        .update(purchaseOrders)
        .set({
          number: generatedNo,
          status: "open",
          approvedBy: actor.id,
          approvedAt: new Date(),
          rejectReason: null,
          version: Number(po.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, id));

      if (po.created_by) {
        await notifyUsers(
          tx,
          [po.created_by],
          `PO ${generatedNo} telah disetujui oleh ${actor.name}.`,
          `/pembelian/po/${id}`
        );
      }

      await recordAudit(tx, {
        userId: actor.id,
        action: "approve_po",
        entity: "purchase_orders",
        entityId: id,
        data: { number: generatedNo },
      });

      return generatedNo;
    });

    revalidatePoPaths(id);
    return {
      ok: true,
      data: { number: poNumber },
      message: `PO disetujui dan diterbitkan dengan nomor ${poNumber}.`,
    };
  } catch (err) {
    return mapPoError(err);
  }
}

export async function rejectPoAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("po.approve");
    const parsed = poReasonSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Alasan penolakan wajib diisi.",
      };
    }

    const { id, version, reason } = parsed.data;

    await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        status: string;
        version: number;
        created_by: string | null;
      }>(sql`
        SELECT id, status, version, created_by
        FROM purchase_orders
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const po = locked.rows[0];
      if (!po) throw new Error("Purchase Order tidak ditemukan.");
      if (Number(po.version) !== version) {
        throw new OptimisticLockError();
      }

      const check = canApprovePo(
        { status: po.status, createdBy: po.created_by },
        actor.id
      );
      if (!check.ok) {
        throw new Error(check.reason);
      }

      await tx
        .update(purchaseOrders)
        .set({
          status: "draft",
          rejectReason: reason,
          submittedAt: null,
          version: Number(po.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, id));

      if (po.created_by) {
        await notifyUsers(
          tx,
          [po.created_by],
          `PO ditolak oleh ${actor.name}: ${reason}`,
          `/pembelian/po/${id}`
        );
      }

      await recordAudit(tx, {
        userId: actor.id,
        action: "reject_po",
        entity: "purchase_orders",
        entityId: id,
        data: { reason },
      });
    });

    revalidatePoPaths(id);
    return {
      ok: true,
      data: undefined,
      message: "PO dikembalikan ke draft beserta alasan penolakan.",
    };
  } catch (err) {
    return mapPoError(err);
  }
}

export async function closePoAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requireAnyPermission(["po.write", "po.approve"]);
    const parsed = poReasonSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Alasan penutupan PO wajib diisi.",
      };
    }

    const { id, version, reason } = parsed.data;

    await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        number: string | null;
        status: string;
        version: number;
      }>(sql`
        SELECT id, number, status, version
        FROM purchase_orders
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const po = locked.rows[0];
      if (!po) throw new Error("Purchase Order tidak ditemukan.");
      if (Number(po.version) !== version) {
        throw new OptimisticLockError();
      }
      if (!canClosePo(po)) {
        throw new Error(
          "Hanya PO berstatus Disetujui (Open) atau Diterima Sebagian yang dapat ditutup manual."
        );
      }

      await tx
        .update(purchaseOrders)
        .set({
          status: "closed",
          closeReason: reason,
          closedBy: actor.id,
          closedAt: new Date(),
          version: Number(po.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "close_po",
        entity: "purchase_orders",
        entityId: id,
        data: { number: po.number, reason },
      });
    });

    revalidatePoPaths(id);
    return {
      ok: true,
      data: undefined,
      message: "Purchase Order berhasil ditutup.",
    };
  } catch (err) {
    return mapPoError(err);
  }
}

export async function cancelPoAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requireAnyPermission(["po.write", "po.approve"]);
    const parsed = poReasonSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Alasan pembatalan PO wajib diisi.",
      };
    }

    const { id, version, reason } = parsed.data;

    await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        number: string | null;
        status: string;
        version: number;
      }>(sql`
        SELECT id, number, status, version
        FROM purchase_orders
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const po = locked.rows[0];
      if (!po) throw new Error("Purchase Order tidak ditemukan.");
      if (Number(po.version) !== version) {
        throw new OptimisticLockError();
      }

      const lines = await tx.query.purchaseOrderLines.findMany({
        where: eq(purchaseOrderLines.poId, id),
        columns: { receivedBaseQty: true },
      });

      const check = canCancelPo(po, lines);
      if (!check.ok) {
        throw new Error(check.reason);
      }

      await tx
        .update(purchaseOrders)
        .set({
          status: "cancelled",
          cancelReason: reason,
          version: Number(po.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "cancel_po",
        entity: "purchase_orders",
        entityId: id,
        data: { number: po.number, reason },
      });
    });

    revalidatePoPaths(id);
    return {
      ok: true,
      data: undefined,
      message: "Purchase Order berhasil dibatalkan.",
    };
  } catch (err) {
    return mapPoError(err);
  }
}
