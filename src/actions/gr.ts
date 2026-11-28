"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  items,
  itemUnits,
  purchaseOrderLines,
  purchaseOrders,
  stockDocLines,
  stockDocs,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { nextDocNumber } from "@/lib/doc-sequence";
import { formatQty, getJakartaDateParts } from "@/lib/format";
import { canReceivePo, computePoReceiptStatus } from "@/lib/po-status";
import {
  applyStockDeltas,
  InsufficientStockError,
  OptimisticLockError,
} from "@/lib/stock-ledger";
import { fromScaledInt, toBaseQty, toScaledInt } from "@/lib/units";
import {
  grDraftSchema,
} from "@/lib/validations/purchasing";
import {
  cancelStockDocSchema,
  postStockDocSchema,
} from "@/lib/validations/stock";

function revalidateGrPaths(grId?: string, poId?: string) {
  revalidatePath("/");
  revalidatePath("/pembelian/penerimaan");
  revalidatePath("/pembelian/po");
  revalidatePath("/gudang/stok");
  revalidatePath("/gudang/kartu-stok");
  revalidatePath("/master/barang");
  if (grId) revalidatePath(`/pembelian/penerimaan/${grId}`);
  if (poId) revalidatePath(`/pembelian/po/${poId}`);
}

function mapGrError(err: unknown): { ok: false; error: string } {
  if (
    err instanceof InsufficientStockError ||
    err instanceof OptimisticLockError
  ) {
    return { ok: false, error: err.message };
  }
  return toActionError(err);
}

export type ReceivablePoLine = {
  poLineId: string;
  itemId: string;
  sku: string;
  itemName: string;
  baseUnit: string;
  poUnit: string;
  poQty: string;
  poFactor: string;
  orderedBaseQty: string;
  receivedBaseQty: string;
  remainingBaseQty: string;
  defaultCost: number;
  units: Array<{ unit: string; factor: string }>;
};

export type ReceivablePoDetails = {
  poId: string;
  number: string | null;
  status: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  warehouseName: string;
  lines: ReceivablePoLine[];
};

export async function getReceivablePoLinesAction(
  poId: string
): Promise<ActionResult<ReceivablePoDetails | null>> {
  try {
    await requirePermission("stock.read");
    if (!poId) return { ok: true, data: null };

    const po = await db.query.purchaseOrders.findFirst({
      where: eq(purchaseOrders.id, poId),
      with: {
        supplier: { columns: { name: true } },
        warehouse: { columns: { name: true } },
        lines: {
          with: {
            item: {
              with: { units: true },
            },
          },
        },
      },
    });

    if (!po || !canReceivePo(po)) {
      return { ok: true, data: null };
    }

    const lines: ReceivablePoLine[] = po.lines
      .map((l) => {
        const orderedScaled = toScaledInt(l.baseQty);
        const receivedScaled = toScaledInt(l.receivedBaseQty);
        const remScaled = orderedScaled - receivedScaled;
        return {
          poLineId: l.id,
          itemId: l.itemId,
          sku: l.item.sku,
          itemName: l.item.name,
          baseUnit: l.item.baseUnit,
          poUnit: l.unit,
          poQty: fromScaledInt(toScaledInt(l.qty)),
          poFactor: fromScaledInt(toScaledInt(l.factor)),
          orderedBaseQty: fromScaledInt(orderedScaled),
          receivedBaseQty: fromScaledInt(receivedScaled),
          remainingBaseQty: fromScaledInt(remScaled),
          defaultCost: l.price,
          units: [...l.item.units]
            .sort((a, b) => Number(a.factor) - Number(b.factor))
            .map((u) => ({
              unit: u.unit,
              factor: fromScaledInt(toScaledInt(u.factor)),
            })),
        };
      })
      .filter((l) => toScaledInt(l.remainingBaseQty) > 0n);

    return {
      ok: true,
      data: {
        poId: po.id,
        number: po.number,
        status: po.status,
        supplierId: po.supplierId,
        supplierName: po.supplier.name,
        warehouseId: po.warehouseId,
        warehouseName: po.warehouse.name,
        lines,
      },
    };
  } catch (err) {
    return mapGrError(err);
  }
}

export async function saveGrDraftAction(
  input: unknown
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const actor = await requirePermission("stock.write");
    const parsed = grDraftSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data penerimaan tidak valid.",
      };
    }

    const data = parsed.data;
    const po = await db.query.purchaseOrders.findFirst({
      where: eq(purchaseOrders.id, data.poId),
      with: {
        lines: {
          with: {
            item: { with: { units: true } },
          },
        },
      },
    });

    if (!po) {
      return { ok: false, error: "Purchase Order tidak ditemukan." };
    }
    if (!canReceivePo(po)) {
      return {
        ok: false,
        error:
          "Hanya Purchase Order berstatus Disetujui (Open) atau Diterima Sebagian yang dapat diterima barangnya (AB-13).",
      };
    }

    const poLineMap = new Map(po.lines.map((l) => [l.id, l]));
    const incomingSumByPoLine = new Map<string, bigint>();
    const computedLines: Array<{
      poLineId: string;
      itemId: string;
      unit: string;
      qty: string;
      factor: string;
      baseQty: string;
      cost: number;
    }> = [];

    for (const line of data.lines) {
      const poLine = poLineMap.get(line.poLineId);
      if (!poLine) {
        return {
          ok: false,
          error: "Salah satu baris barang tidak cocok dengan PO yang dipilih.",
        };
      }
      const unitObj = poLine.item.units.find((u) => u.unit === line.unit);
      if (!unitObj) {
        return {
          ok: false,
          error: `Satuan "${line.unit}" tidak terdaftar pada barang ${poLine.item.sku}.`,
        };
      }
      const baseQty = toBaseQty(line.qty, unitObj.factor);
      const baseScaled = toScaledInt(baseQty);
      const prevSum = incomingSumByPoLine.get(poLine.id) ?? 0n;
      const nextSum = prevSum + baseScaled;
      incomingSumByPoLine.set(poLine.id, nextSum);

      const remainingScaled =
        toScaledInt(poLine.baseQty) - toScaledInt(poLine.receivedBaseQty);
      if (nextSum > remainingScaled) {
        return {
          ok: false,
          error: `Qty penerimaan ${poLine.item.sku} melebihi sisa PO (${formatQty(fromScaledInt(remainingScaled))} ${poLine.item.baseUnit}).`,
        };
      }

      computedLines.push({
        poLineId: poLine.id,
        itemId: poLine.itemId,
        unit: unitObj.unit,
        qty: fromScaledInt(toScaledInt(line.qty)),
        factor: fromScaledInt(toScaledInt(unitObj.factor)),
        baseQty,
        cost: line.cost,
      });
    }

    const saved = await db.transaction(async (tx) => {
      if (data.id) {
        if (!data.version) throw new OptimisticLockError();

        const [updated] = await tx
          .update(stockDocs)
          .set({
            poId: po.id,
            warehouseId: po.warehouseId,
            supplierId: po.supplierId,
            date: data.date,
            reason: `Penerimaan PO ${po.number ?? ""}`.trim(),
            note: data.note,
            version: data.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(stockDocs.id, data.id),
              eq(stockDocs.type, "GR"),
              eq(stockDocs.status, "draft"),
              eq(stockDocs.version, data.version)
            )
          )
          .returning({ id: stockDocs.id, version: stockDocs.version });

        if (!updated) throw new OptimisticLockError();

        await tx.delete(stockDocLines).where(eq(stockDocLines.docId, updated.id));
        await tx.insert(stockDocLines).values(
          computedLines.map((l) => ({ ...l, docId: updated.id }))
        );

        await recordAudit(tx, {
          userId: actor.id,
          action: "update_gr_draft",
          entity: "stock_docs",
          entityId: updated.id,
          data: { poId: po.id, version: updated.version },
        });

        return updated;
      }

      const [created] = await tx
        .insert(stockDocs)
        .values({
          type: "GR",
          poId: po.id,
          warehouseId: po.warehouseId,
          supplierId: po.supplierId,
          date: data.date,
          status: "draft",
          reason: `Penerimaan PO ${po.number ?? ""}`.trim(),
          note: data.note,
          version: 1,
          createdBy: actor.id,
        })
        .returning({ id: stockDocs.id, version: stockDocs.version });

      await tx.insert(stockDocLines).values(
        computedLines.map((l) => ({ ...l, docId: created.id }))
      );

      await recordAudit(tx, {
        userId: actor.id,
        action: "create_gr_draft",
        entity: "stock_docs",
        entityId: created.id,
        data: { poId: po.id, lineCount: computedLines.length },
      });

      return created;
    });

    revalidateGrPaths(saved.id, po.id);
    return {
      ok: true,
      data: saved,
      message: "Draft penerimaan barang berhasil disimpan.",
    };
  } catch (err) {
    return mapGrError(err);
  }
}

export async function postGrAction(
  input: unknown
): Promise<ActionResult<{ number: string; poStatus: string }>> {
  try {
    const actor = await requirePermission("stock.write");
    const parsed = postStockDocSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Parameter posting tidak valid." };
    }

    const { id, version } = parsed.data;

    const result = await db.transaction(async (tx) => {
      const lockedGr = await tx.execute<{
        id: string;
        type: string;
        date: string;
        warehouse_id: string;
        po_id: string | null;
        status: string;
        version: number;
      }>(sql`
        SELECT id, type, date::text, warehouse_id, po_id, status, version
        FROM stock_docs
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const gr = lockedGr.rows[0];
      if (!gr || gr.type !== "GR") {
        throw new Error("Dokumen penerimaan barang tidak ditemukan.");
      }
      if (gr.status !== "draft" || Number(gr.version) !== version) {
        throw new OptimisticLockError();
      }
      if (!gr.po_id) {
        throw new Error("Dokumen penerimaan harus mengacu pada PO yang sah.");
      }

      const lockedPo = await tx.execute<{
        id: string;
        number: string | null;
        status: string;
        version: number;
        warehouse_id: string;
      }>(sql`
        SELECT id, number, status, version, warehouse_id
        FROM purchase_orders
        WHERE id = ${gr.po_id}::uuid
        FOR UPDATE
      `);
      const po = lockedPo.rows[0];
      if (!po || !canReceivePo(po)) {
        throw new Error(
          "Purchase Order acuan tidak lagi terbuka untuk penerimaan barang."
        );
      }

      const grLines = await tx.query.stockDocLines.findMany({
        where: eq(stockDocLines.docId, id),
      });
      if (grLines.length === 0) {
        throw new Error("Dokumen penerimaan tidak memiliki baris barang.");
      }

      const lockedPoLines = await tx.execute<{
        id: string;
        item_id: string;
        base_qty: string;
        received_base_qty: string;
      }>(sql`
        SELECT id, item_id, base_qty::text, received_base_qty::text
        FROM purchase_order_lines
        WHERE po_id = ${po.id}::uuid
        ORDER BY id
        FOR UPDATE
      `);

      const poLineMap = new Map(lockedPoLines.rows.map((l) => [l.id, l]));
      const incomingByPoLine = new Map<string, bigint>();

      for (const gl of grLines) {
        if (!gl.poLineId || !poLineMap.has(gl.poLineId)) {
          throw new Error("Baris penerimaan tidak terhubung dengan baris PO yang sah.");
        }
        const prev = incomingByPoLine.get(gl.poLineId) ?? 0n;
        incomingByPoLine.set(gl.poLineId, prev + toScaledInt(gl.baseQty));
      }

      const itemIds = Array.from(new Set(grLines.map((l) => l.itemId)));
      const itemList = await tx.query.items.findMany({
        where: inArray(items.id, itemIds),
        columns: { id: true, sku: true, baseUnit: true },
      });
      const itemMap = new Map(itemList.map((i) => [i.id, i]));

      const updatedPoLinesStatusInput: Array<{
        baseQty: string;
        receivedBaseQty: string;
      }> = [];

      for (const poLine of lockedPoLines.rows) {
        const orderedScaled = toScaledInt(poLine.base_qty);
        const currentReceivedScaled = toScaledInt(poLine.received_base_qty);
        const addScaled = incomingByPoLine.get(poLine.id) ?? 0n;
        const nextReceivedScaled = currentReceivedScaled + addScaled;

        if (nextReceivedScaled > orderedScaled) {
          const item = itemMap.get(poLine.item_id);
          const remScaled = orderedScaled - currentReceivedScaled;
          throw new Error(
            `Qty penerimaan ${item?.sku ?? "barang"} melebihi sisa PO (sisa ${formatQty(fromScaledInt(remScaled))} ${item?.baseUnit ?? ""}).`
          );
        }

        const nextReceivedStr = fromScaledInt(nextReceivedScaled);
        if (addScaled > 0n) {
          await tx
            .update(purchaseOrderLines)
            .set({ receivedBaseQty: nextReceivedStr })
            .where(eq(purchaseOrderLines.id, poLine.id));
        }

        updatedPoLinesStatusInput.push({
          baseQty: poLine.base_qty,
          receivedBaseQty: nextReceivedStr,
        });
      }

      const nextPoStatus = computePoReceiptStatus(updatedPoLinesStatusInput);
      await tx
        .update(purchaseOrders)
        .set({
          status: nextPoStatus,
          version: Number(po.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, po.id));

      const grNumber = await nextDocNumber(tx, "GR", gr.date);

      await applyStockDeltas(
        tx,
        grLines.map((l) => ({
          itemId: l.itemId,
          warehouseId: gr.warehouse_id,
          deltaBaseQty: l.baseQty,
          sourceType: "GR",
          sourceId: id,
          movementDate: gr.date,
          userId: actor.id,
        }))
      );

      for (const line of grLines) {
        if (line.cost > 0) {
          await tx
            .update(itemUnits)
            .set({ lastBuyPrice: line.cost })
            .where(
              and(
                eq(itemUnits.itemId, line.itemId),
                eq(itemUnits.unit, line.unit)
              )
            );
        }
      }

      await tx
        .update(stockDocs)
        .set({
          number: grNumber,
          status: "posted",
          postedBy: actor.id,
          postedAt: new Date(),
          version: Number(gr.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(stockDocs.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "post_gr",
        entity: "stock_docs",
        entityId: id,
        data: {
          number: grNumber,
          poId: po.id,
          poNumber: po.number,
          poStatus: nextPoStatus,
          lineCount: grLines.length,
        },
      });

      return { number: grNumber, poId: po.id, poStatus: nextPoStatus };
    });

    revalidateGrPaths(id, result.poId);
    return {
      ok: true,
      data: { number: result.number, poStatus: result.poStatus },
      message: `Penerimaan barang berhasil diposting (${result.number}).`,
    };
  } catch (err) {
    return mapGrError(err);
  }
}

export async function deleteGrDraftAction(
  id: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("stock.write");

    const poId = await db.transaction(async (tx) => {
      const existing = await tx.query.stockDocs.findFirst({
        where: and(eq(stockDocs.id, id), eq(stockDocs.type, "GR")),
      });
      if (!existing) throw new Error("Dokumen penerimaan tidak ditemukan.");
      if (existing.status !== "draft") {
        throw new Error("Hanya draft penerimaan yang dapat dihapus.");
      }

      await tx.delete(stockDocs).where(eq(stockDocs.id, id));
      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_gr_draft",
        entity: "stock_docs",
        entityId: id,
        data: { poId: existing.poId },
      });

      return existing.poId ?? undefined;
    });

    revalidateGrPaths(undefined, poId);
    return {
      ok: true,
      data: undefined,
      message: "Draft penerimaan barang berhasil dihapus.",
    };
  } catch (err) {
    return mapGrError(err);
  }
}

export async function cancelGrAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("stock.write");
    const parsed = cancelStockDocSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Alasan pembatalan wajib diisi.",
      };
    }

    const { id, reason } = parsed.data;
    const cancelDate = getJakartaDateParts().isoDate;

    const poId = await db.transaction(async (tx) => {
      const lockedGr = await tx.execute<{
        id: string;
        type: string;
        number: string | null;
        warehouse_id: string;
        po_id: string | null;
        status: string;
        version: number;
      }>(sql`
        SELECT id, type, number, warehouse_id, po_id, status, version
        FROM stock_docs
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const gr = lockedGr.rows[0];
      if (!gr || gr.type !== "GR") {
        throw new Error("Dokumen penerimaan tidak ditemukan.");
      }
      if (gr.status !== "posted") {
        throw new Error("Hanya penerimaan yang sudah diposting yang dapat dibatalkan.");
      }
      if (!gr.po_id) {
        throw new Error("Referensi PO tidak ditemukan.");
      }

      const lockedPo = await tx.execute<{
        id: string;
        status: string;
        version: number;
      }>(sql`
        SELECT id, status, version
        FROM purchase_orders
        WHERE id = ${gr.po_id}::uuid
        FOR UPDATE
      `);
      const po = lockedPo.rows[0];
      if (!po) throw new Error("PO acuan tidak ditemukan.");
      if (po.status === "closed" || po.status === "cancelled") {
        throw new Error(
          "PO acuan sudah ditutup atau dibatalkan; penerimaan tidak dapat dibatalkan."
        );
      }

      const grLines = await tx.query.stockDocLines.findMany({
        where: eq(stockDocLines.docId, id),
      });

      const poLines = await tx.query.purchaseOrderLines.findMany({
        where: eq(purchaseOrderLines.poId, po.id),
        orderBy: [asc(purchaseOrderLines.id)],
      });

      const subtractByPoLine = new Map<string, bigint>();
      for (const gl of grLines) {
        if (gl.poLineId) {
          subtractByPoLine.set(
            gl.poLineId,
            (subtractByPoLine.get(gl.poLineId) ?? 0n) + toScaledInt(gl.baseQty)
          );
        }
      }

      const nextPoLinesStatusInput: Array<{
        baseQty: string;
        receivedBaseQty: string;
      }> = [];

      for (const pl of poLines) {
        const sub = subtractByPoLine.get(pl.id) ?? 0n;
        const currRec = toScaledInt(pl.receivedBaseQty);
        const nextRec = currRec > sub ? currRec - sub : 0n;
        const nextRecStr = fromScaledInt(nextRec);

        if (sub > 0n) {
          await tx
            .update(purchaseOrderLines)
            .set({ receivedBaseQty: nextRecStr })
            .where(eq(purchaseOrderLines.id, pl.id));
        }

        nextPoLinesStatusInput.push({
          baseQty: pl.baseQty,
          receivedBaseQty: nextRecStr,
        });
      }

      const nextPoStatus = computePoReceiptStatus(nextPoLinesStatusInput);
      await tx
        .update(purchaseOrders)
        .set({
          status: nextPoStatus,
          version: Number(po.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, po.id));

      await applyStockDeltas(
        tx,
        grLines.map((l) => ({
          itemId: l.itemId,
          warehouseId: gr.warehouse_id,
          deltaBaseQty: fromScaledInt(-toScaledInt(l.baseQty)),
          sourceType: "GR_CANCEL",
          sourceId: id,
          movementDate: cancelDate,
          userId: actor.id,
        }))
      );

      await tx
        .update(stockDocs)
        .set({
          status: "cancelled",
          cancelledBy: actor.id,
          cancelledAt: new Date(),
          cancelReason: reason,
          version: Number(gr.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(stockDocs.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "cancel_gr",
        entity: "stock_docs",
        entityId: id,
        data: {
          number: gr.number,
          poId: po.id,
          nextPoStatus,
          reason,
        },
      });

      return po.id;
    });

    revalidateGrPaths(id, poId);
    return {
      ok: true,
      data: undefined,
      message: "Penerimaan barang dibatalkan dan saldo stok/sisa PO telah disesuaikan.",
    };
  } catch (err) {
    return mapGrError(err);
  }
}
