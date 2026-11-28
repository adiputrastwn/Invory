"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  items,
  itemUnits,
  stockBalances,
  stockDocLines,
  stockDocs,
  suppliers,
  warehouses,
  type OpnameCountEntry,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { nextDocNumber } from "@/lib/doc-sequence";
import { getJakartaDateParts } from "@/lib/format";
import { computeOpnameLine, subtractBaseQuantities } from "@/lib/stock-calc";
import {
  applyStockDeltas,
  InsufficientStockError,
  lockStockBalancesForWarehouse,
  OptimisticLockError,
} from "@/lib/stock-ledger";
import { fromScaledInt, toBaseQty, toScaledInt } from "@/lib/units";
import {
  cancelStockDocSchema,
  postStockDocSchema,
  stockInDraftSchema,
  stockOpnameDraftSchema,
  stockTransferDraftSchema,
} from "@/lib/validations/stock";

function revalidateStockPaths(docPath?: string) {
  revalidatePath("/");
  revalidatePath("/master/barang");
  revalidatePath("/gudang/stok");
  revalidatePath("/gudang/kartu-stok");
  revalidatePath("/gudang/barang-masuk");
  revalidatePath("/gudang/transfer");
  revalidatePath("/gudang/opname");
  if (docPath) revalidatePath(docPath);
}

function mapStockActionError(err: unknown): { ok: false; error: string } {
  if (
    err instanceof InsufficientStockError ||
    err instanceof OptimisticLockError
  ) {
    return { ok: false, error: err.message };
  }
  return toActionError(err);
}

export async function saveStockInDraftAction(
  input: unknown
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const actor = await requirePermission("stock.write");
    const parsed = stockInDraftSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data barang masuk tidak valid.",
      };
    }

    const data = parsed.data;
    const wh = await db.query.warehouses.findFirst({
      where: eq(warehouses.id, data.warehouseId),
    });
    if (!wh || !wh.active) {
      return { ok: false, error: "Gudang tujuan tidak ditemukan atau nonaktif." };
    }

    if (data.supplierId) {
      const sup = await db.query.suppliers.findFirst({
        where: eq(suppliers.id, data.supplierId),
        columns: { id: true, active: true },
      });
      if (!sup || !sup.active) {
        return { ok: false, error: "Pemasok tidak ditemukan atau nonaktif." };
      }
    }

    const itemIds = Array.from(new Set(data.lines.map((l) => l.itemId)));
    const itemRows = await db.query.items.findMany({
      where: inArray(items.id, itemIds),
      with: { units: true },
    });
    const itemMap = new Map(itemRows.map((i) => [i.id, i]));

    const computedLines: Array<{
      itemId: string;
      unit: string;
      qty: string;
      factor: string;
      baseQty: string;
      cost: number;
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
          error: `Satuan "${line.unit}" tidak valid untuk barang ${item.sku}.`,
        };
      }
      const baseQty = toBaseQty(line.qty, unitObj.factor);
      computedLines.push({
        itemId: item.id,
        unit: unitObj.unit,
        qty: fromScaledInt(toScaledInt(line.qty)),
        factor: fromScaledInt(toScaledInt(unitObj.factor)),
        baseQty,
        cost: line.cost,
      });
    }

    const saved = await db.transaction(async (tx) => {
      if (data.id) {
        if (!data.version) {
          throw new OptimisticLockError();
        }
        const [updated] = await tx
          .update(stockDocs)
          .set({
            date: data.date,
            warehouseId: data.warehouseId,
            supplierId: data.supplierId ?? null,
            reason: data.reason,
            note: data.note,
            version: data.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(stockDocs.id, data.id),
              eq(stockDocs.type, "IN"),
              eq(stockDocs.status, "draft"),
              eq(stockDocs.version, data.version)
            )
          )
          .returning({ id: stockDocs.id, version: stockDocs.version });

        if (!updated) {
          throw new OptimisticLockError();
        }

        await tx.delete(stockDocLines).where(eq(stockDocLines.docId, updated.id));
        await tx.insert(stockDocLines).values(
          computedLines.map((l) => ({ ...l, docId: updated.id }))
        );

        await recordAudit(tx, {
          userId: actor.id,
          action: "update_stock_in_draft",
          entity: "stock_docs",
          entityId: updated.id,
          data: { version: updated.version, lineCount: computedLines.length },
        });

        return updated;
      }

      const [created] = await tx
        .insert(stockDocs)
        .values({
          type: "IN",
          date: data.date,
          warehouseId: data.warehouseId,
          supplierId: data.supplierId ?? null,
          status: "draft",
          reason: data.reason,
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
        action: "create_stock_in_draft",
        entity: "stock_docs",
        entityId: created.id,
        data: { lineCount: computedLines.length },
      });

      return created;
    });

    revalidateStockPaths(`/gudang/barang-masuk/${saved.id}`);
    return {
      ok: true,
      data: saved,
      message: "Draft barang masuk berhasil disimpan.",
    };
  } catch (err) {
    return mapStockActionError(err);
  }
}

export async function postStockInAction(
  input: unknown
): Promise<ActionResult<{ number: string }>> {
  try {
    const actor = await requirePermission("stock.write");
    const parsed = postStockDocSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Parameter posting tidak valid." };
    }

    const { id, version } = parsed.data;

    const docNumber = await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        type: string;
        date: string;
        warehouse_id: string;
        status: string;
        version: number;
      }>(sql`
        SELECT id, type, date::text, warehouse_id, status, version
        FROM stock_docs
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const doc = locked.rows[0];
      if (!doc || doc.type !== "IN") {
        throw new Error("Dokumen barang masuk tidak ditemukan.");
      }
      if (doc.status !== "draft" || Number(doc.version) !== version) {
        throw new OptimisticLockError();
      }

      const lines = await tx.query.stockDocLines.findMany({
        where: eq(stockDocLines.docId, id),
      });
      if (lines.length === 0) {
        throw new Error("Dokumen tidak memiliki baris barang.");
      }

      const generatedNo = await nextDocNumber(tx, "BM", doc.date);

      await applyStockDeltas(
        tx,
        lines.map((l) => ({
          itemId: l.itemId,
          warehouseId: doc.warehouse_id,
          deltaBaseQty: l.baseQty,
          sourceType: "IN",
          sourceId: id,
          movementDate: doc.date,
          userId: actor.id,
        }))
      );

      for (const line of lines) {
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
          number: generatedNo,
          status: "posted",
          postedBy: actor.id,
          postedAt: new Date(),
          version: Number(doc.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(stockDocs.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "post_stock_in",
        entity: "stock_docs",
        entityId: id,
        data: { number: generatedNo, lineCount: lines.length },
      });

      return generatedNo;
    });

    revalidateStockPaths(`/gudang/barang-masuk/${id}`);
    return {
      ok: true,
      data: { number: docNumber },
      message: `Barang masuk berhasil diposting (${docNumber}).`,
    };
  } catch (err) {
    return mapStockActionError(err);
  }
}

export async function saveTransferDraftAction(
  input: unknown
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const actor = await requirePermission("stock.write");
    const parsed = stockTransferDraftSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data transfer tidak valid.",
      };
    }

    const data = parsed.data;
    const [originWh, destWh] = await Promise.all([
      db.query.warehouses.findFirst({ where: eq(warehouses.id, data.warehouseId) }),
      db.query.warehouses.findFirst({ where: eq(warehouses.id, data.toWarehouseId) }),
    ]);

    if (!originWh || !originWh.active) {
      return { ok: false, error: "Gudang asal tidak ditemukan atau nonaktif." };
    }
    if (!destWh || !destWh.active) {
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
      unit: string;
      qty: string;
      factor: string;
      baseQty: string;
      cost: number;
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
          error: `Satuan "${line.unit}" tidak valid untuk barang ${item.sku}.`,
        };
      }
      computedLines.push({
        itemId: item.id,
        unit: unitObj.unit,
        qty: fromScaledInt(toScaledInt(line.qty)),
        factor: fromScaledInt(toScaledInt(unitObj.factor)),
        baseQty: toBaseQty(line.qty, unitObj.factor),
        cost: 0,
      });
    }

    const saved = await db.transaction(async (tx) => {
      if (data.id) {
        if (!data.version) {
          throw new OptimisticLockError();
        }
        const [updated] = await tx
          .update(stockDocs)
          .set({
            date: data.date,
            warehouseId: data.warehouseId,
            toWarehouseId: data.toWarehouseId,
            reason: "Transfer antar gudang",
            note: data.note,
            version: data.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(stockDocs.id, data.id),
              eq(stockDocs.type, "TRANSFER"),
              eq(stockDocs.status, "draft"),
              eq(stockDocs.version, data.version)
            )
          )
          .returning({ id: stockDocs.id, version: stockDocs.version });

        if (!updated) {
          throw new OptimisticLockError();
        }

        await tx.delete(stockDocLines).where(eq(stockDocLines.docId, updated.id));
        await tx.insert(stockDocLines).values(
          computedLines.map((l) => ({ ...l, docId: updated.id }))
        );

        await recordAudit(tx, {
          userId: actor.id,
          action: "update_transfer_draft",
          entity: "stock_docs",
          entityId: updated.id,
          data: { version: updated.version, lineCount: computedLines.length },
        });

        return updated;
      }

      const [created] = await tx
        .insert(stockDocs)
        .values({
          type: "TRANSFER",
          date: data.date,
          warehouseId: data.warehouseId,
          toWarehouseId: data.toWarehouseId,
          status: "draft",
          reason: "Transfer antar gudang",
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
        action: "create_transfer_draft",
        entity: "stock_docs",
        entityId: created.id,
        data: { lineCount: computedLines.length },
      });

      return created;
    });

    revalidateStockPaths(`/gudang/transfer/${saved.id}`);
    return {
      ok: true,
      data: saved,
      message: "Draft transfer gudang berhasil disimpan.",
    };
  } catch (err) {
    return mapStockActionError(err);
  }
}

export async function postTransferAction(
  input: unknown
): Promise<ActionResult<{ number: string }>> {
  try {
    const actor = await requirePermission("stock.write");
    const parsed = postStockDocSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Parameter posting tidak valid." };
    }

    const { id, version } = parsed.data;

    const docNumber = await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        type: string;
        date: string;
        warehouse_id: string;
        to_warehouse_id: string | null;
        status: string;
        version: number;
      }>(sql`
        SELECT id, type, date::text, warehouse_id, to_warehouse_id, status, version
        FROM stock_docs
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const doc = locked.rows[0];
      if (!doc || doc.type !== "TRANSFER") {
        throw new Error("Dokumen transfer tidak ditemukan.");
      }
      if (doc.status !== "draft" || Number(doc.version) !== version) {
        throw new OptimisticLockError();
      }
      if (!doc.to_warehouse_id || doc.to_warehouse_id === doc.warehouse_id) {
        throw new Error("Gudang asal dan tujuan harus berbeda.");
      }

      const lines = await tx.query.stockDocLines.findMany({
        where: eq(stockDocLines.docId, id),
      });
      if (lines.length === 0) {
        throw new Error("Dokumen transfer tidak memiliki baris barang.");
      }

      const generatedNo = await nextDocNumber(tx, "TR", doc.date);

      const deltas = lines.flatMap((line) => [
        {
          itemId: line.itemId,
          warehouseId: doc.warehouse_id,
          deltaBaseQty: fromScaledInt(-toScaledInt(line.baseQty)),
          sourceType: "TRANSFER",
          sourceId: id,
          movementDate: doc.date,
          userId: actor.id,
        },
        {
          itemId: line.itemId,
          warehouseId: doc.to_warehouse_id!,
          deltaBaseQty: line.baseQty,
          sourceType: "TRANSFER",
          sourceId: id,
          movementDate: doc.date,
          userId: actor.id,
        },
      ]);

      await applyStockDeltas(tx, deltas);

      await tx
        .update(stockDocs)
        .set({
          number: generatedNo,
          status: "posted",
          postedBy: actor.id,
          postedAt: new Date(),
          version: Number(doc.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(stockDocs.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "post_transfer",
        entity: "stock_docs",
        entityId: id,
        data: {
          number: generatedNo,
          fromWarehouseId: doc.warehouse_id,
          toWarehouseId: doc.to_warehouse_id,
          lineCount: lines.length,
        },
      });

      return generatedNo;
    });

    revalidateStockPaths(`/gudang/transfer/${id}`);
    return {
      ok: true,
      data: { number: docNumber },
      message: `Transfer stok berhasil diposting (${docNumber}).`,
    };
  } catch (err) {
    return mapStockActionError(err);
  }
}

export async function saveOpnameDraftAction(
  input: unknown
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const actor = await requirePermission("stock.write");
    const parsed = stockOpnameDraftSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data stock opname tidak valid.",
      };
    }

    const data = parsed.data;
    const wh = await db.query.warehouses.findFirst({
      where: eq(warehouses.id, data.warehouseId),
    });
    if (!wh || !wh.active) {
      return { ok: false, error: "Gudang tidak ditemukan atau nonaktif." };
    }

    const itemIds = data.lines.map((l) => l.itemId);
    const [itemRows, balanceRows] = await Promise.all([
      db.query.items.findMany({
        where: inArray(items.id, itemIds),
        with: { units: true },
      }),
      db
        .select()
        .from(stockBalances)
        .where(
          and(
            eq(stockBalances.warehouseId, data.warehouseId),
            inArray(stockBalances.itemId, itemIds)
          )
        ),
    ]);

    const itemMap = new Map(itemRows.map((i) => [i.id, i]));
    const balMap = new Map(balanceRows.map((b) => [b.itemId, b.qty]));

    const computedLines: Array<{
      itemId: string;
      unit: string;
      qty: string;
      factor: string;
      baseQty: string;
      cost: number;
      systemBaseQty: string;
      physicalBaseQty: string;
      countBreakdown: OpnameCountEntry[];
    }> = [];
    for (const line of data.lines) {
      const item = itemMap.get(line.itemId);
      if (!item || !item.active) {
        return { ok: false, error: "Salah satu barang tidak ditemukan atau nonaktif." };
      }

      const unitMap = new Map(item.units.map((u) => [u.unit, u]));
      const countInputs = [];
      for (const c of line.counts) {
        const unitObj = unitMap.get(c.unit);
        if (!unitObj) {
          return {
            ok: false,
            error: `Satuan "${c.unit}" tidak valid untuk barang ${item.sku}.`,
          };
        }
        countInputs.push({
          unit: unitObj.unit,
          qty: c.qty,
          factor: unitObj.factor,
        });
      }

      const systemQty = balMap.get(item.id) ?? "0";
      const calc = computeOpnameLine(countInputs, systemQty);
      computedLines.push({
        itemId: item.id,
        unit: item.baseUnit,
        qty: calc.diffBaseQty,
        factor: "1",
        baseQty: calc.diffBaseQty,
        cost: 0,
        systemBaseQty: calc.systemBaseQty,
        physicalBaseQty: calc.physicalBaseQty,
        countBreakdown: calc.breakdown,
      });
    }

    const saved = await db.transaction(async (tx) => {
      if (data.id) {
        if (!data.version) {
          throw new OptimisticLockError();
        }
        const [updated] = await tx
          .update(stockDocs)
          .set({
            date: data.date,
            warehouseId: data.warehouseId,
            reason: data.reason,
            note: data.note,
            version: data.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(stockDocs.id, data.id),
              eq(stockDocs.type, "ADJUST"),
              eq(stockDocs.status, "draft"),
              eq(stockDocs.version, data.version)
            )
          )
          .returning({ id: stockDocs.id, version: stockDocs.version });

        if (!updated) {
          throw new OptimisticLockError();
        }

        await tx.delete(stockDocLines).where(eq(stockDocLines.docId, updated.id));
        await tx.insert(stockDocLines).values(
          computedLines.map((l) => ({ ...l, docId: updated.id }))
        );

        await recordAudit(tx, {
          userId: actor.id,
          action: "update_opname_draft",
          entity: "stock_docs",
          entityId: updated.id,
          data: { version: updated.version, lineCount: computedLines.length },
        });

        return updated;
      }

      const [created] = await tx
        .insert(stockDocs)
        .values({
          type: "ADJUST",
          date: data.date,
          warehouseId: data.warehouseId,
          status: "draft",
          reason: data.reason,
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
        action: "create_opname_draft",
        entity: "stock_docs",
        entityId: created.id,
        data: { lineCount: computedLines.length },
      });

      return created;
    });

    revalidateStockPaths(`/gudang/opname/${saved.id}`);
    return {
      ok: true,
      data: saved,
      message: "Draft stock opname berhasil disimpan.",
    };
  } catch (err) {
    return mapStockActionError(err);
  }
}

export async function postOpnameAction(
  input: unknown
): Promise<ActionResult<{ number: string }>> {
  try {
    const actor = await requirePermission("stock.write");
    const parsed = postStockDocSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Parameter posting tidak valid." };
    }

    const { id, version } = parsed.data;

    const docNumber = await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        type: string;
        date: string;
        warehouse_id: string;
        status: string;
        version: number;
      }>(sql`
        SELECT id, type, date::text, warehouse_id, status, version
        FROM stock_docs
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const doc = locked.rows[0];
      if (!doc || doc.type !== "ADJUST") {
        throw new Error("Dokumen opname tidak ditemukan.");
      }
      if (doc.status !== "draft" || Number(doc.version) !== version) {
        throw new OptimisticLockError();
      }

      const lines = await tx.query.stockDocLines.findMany({
        where: eq(stockDocLines.docId, id),
      });
      if (lines.length === 0) {
        throw new Error("Dokumen opname tidak memiliki baris barang.");
      }

      const liveBalances = await lockStockBalancesForWarehouse(
        tx,
        doc.warehouse_id,
        lines.map((l) => l.itemId)
      );

      const deltas = [];
      for (const line of lines) {
        const physicalQty = line.physicalBaseQty ?? "0";
        const liveSystemQty = liveBalances.get(line.itemId) ?? "0";
        const diffQty = subtractBaseQuantities(physicalQty, liveSystemQty);

        await tx
          .update(stockDocLines)
          .set({
            systemBaseQty: liveSystemQty,
            qty: diffQty,
            baseQty: diffQty,
          })
          .where(eq(stockDocLines.id, line.id));

        if (toScaledInt(diffQty) !== 0n) {
          deltas.push({
            itemId: line.itemId,
            warehouseId: doc.warehouse_id,
            deltaBaseQty: diffQty,
            sourceType: "ADJUST",
            sourceId: id,
            movementDate: doc.date,
            userId: actor.id,
          });
        }
      }

      const generatedNo = await nextDocNumber(tx, "ADJ", doc.date);

      if (deltas.length > 0) {
        await applyStockDeltas(tx, deltas);
      }

      await tx
        .update(stockDocs)
        .set({
          number: generatedNo,
          status: "posted",
          postedBy: actor.id,
          postedAt: new Date(),
          version: Number(doc.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(stockDocs.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "post_opname",
        entity: "stock_docs",
        entityId: id,
        data: {
          number: generatedNo,
          lineCount: lines.length,
          adjustedCount: deltas.length,
        },
      });

      return generatedNo;
    });

    revalidateStockPaths(`/gudang/opname/${id}`);
    return {
      ok: true,
      data: { number: docNumber },
      message: `Stock opname berhasil diposting (${docNumber}).`,
    };
  } catch (err) {
    return mapStockActionError(err);
  }
}

export async function deleteStockDocDraftAction(
  id: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("stock.write");

    await db.transaction(async (tx) => {
      const existing = await tx.query.stockDocs.findFirst({
        where: eq(stockDocs.id, id),
      });
      if (!existing) {
        throw new Error("Dokumen tidak ditemukan.");
      }
      if (existing.status !== "draft") {
        throw new Error("Hanya dokumen berstatus draft yang dapat dihapus.");
      }

      await tx.delete(stockDocs).where(eq(stockDocs.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_stock_doc_draft",
        entity: "stock_docs",
        entityId: id,
        data: { type: existing.type },
      });
    });

    revalidateStockPaths();
    return {
      ok: true,
      data: undefined,
      message: "Draft dokumen berhasil dihapus.",
    };
  } catch (err) {
    return mapStockActionError(err);
  }
}

export async function cancelStockDocAction(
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

    await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        type: string;
        number: string | null;
        warehouse_id: string;
        to_warehouse_id: string | null;
        status: string;
        version: number;
      }>(sql`
        SELECT id, type, number, warehouse_id, to_warehouse_id, status, version
        FROM stock_docs
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const doc = locked.rows[0];
      if (!doc) {
        throw new Error("Dokumen tidak ditemukan.");
      }
      if (doc.status !== "posted") {
        throw new Error("Hanya dokumen yang sudah diposting yang dapat dibatalkan.");
      }
      if (!["IN", "TRANSFER", "ADJUST"].includes(doc.type)) {
        throw new Error("Jenis dokumen ini tidak dapat dibatalkan melalui menu stok.");
      }

      const lines = await tx.query.stockDocLines.findMany({
        where: eq(stockDocLines.docId, id),
      });

      const deltas = [];
      if (doc.type === "IN") {
        for (const line of lines) {
          deltas.push({
            itemId: line.itemId,
            warehouseId: doc.warehouse_id,
            deltaBaseQty: fromScaledInt(-toScaledInt(line.baseQty)),
            sourceType: "IN_CANCEL",
            sourceId: id,
            movementDate: cancelDate,
            userId: actor.id,
          });
        }
      } else if (doc.type === "TRANSFER") {
        if (!doc.to_warehouse_id) {
          throw new Error("Gudang tujuan transfer tidak ditemukan.");
        }
        for (const line of lines) {
          deltas.push(
            {
              itemId: line.itemId,
              warehouseId: doc.warehouse_id,
              deltaBaseQty: line.baseQty,
              sourceType: "TRANSFER_CANCEL",
              sourceId: id,
              movementDate: cancelDate,
              userId: actor.id,
            },
            {
              itemId: line.itemId,
              warehouseId: doc.to_warehouse_id,
              deltaBaseQty: fromScaledInt(-toScaledInt(line.baseQty)),
              sourceType: "TRANSFER_CANCEL",
              sourceId: id,
              movementDate: cancelDate,
              userId: actor.id,
            }
          );
        }
      } else if (doc.type === "ADJUST") {
        for (const line of lines) {
          const reversed = fromScaledInt(-toScaledInt(line.baseQty));
          if (toScaledInt(reversed) !== 0n) {
            deltas.push({
              itemId: line.itemId,
              warehouseId: doc.warehouse_id,
              deltaBaseQty: reversed,
              sourceType: "ADJUST_CANCEL",
              sourceId: id,
              movementDate: cancelDate,
              userId: actor.id,
            });
          }
        }
      }

      if (deltas.length > 0) {
        await applyStockDeltas(tx, deltas);
      }

      await tx
        .update(stockDocs)
        .set({
          status: "cancelled",
          cancelledBy: actor.id,
          cancelledAt: new Date(),
          cancelReason: reason,
          version: Number(doc.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(stockDocs.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "cancel_stock_doc",
        entity: "stock_docs",
        entityId: id,
        data: {
          type: doc.type,
          number: doc.number,
          reason,
        },
      });
    });

    revalidateStockPaths();
    return {
      ok: true,
      data: undefined,
      message: "Dokumen berhasil dibatalkan dan saldo stok telah dikembalikan.",
    };
  } catch (err) {
    return mapStockActionError(err);
  }
}

export type WarehouseStockSnapshotItem = {
  itemId: string;
  sku: string;
  name: string;
  category: string;
  baseUnit: string;
  qty: string;
  units: Array<{ unit: string; factor: string; lastBuyPrice: number }>;
};

export async function getWarehouseStockSnapshotAction(
  warehouseId: string
): Promise<ActionResult<WarehouseStockSnapshotItem[]>> {
  try {
    await requirePermission("stock.read");
    if (!warehouseId) {
      return { ok: true, data: [] };
    }

    const [activeItems, balances] = await Promise.all([
      db.query.items.findMany({
        where: eq(items.active, true),
        with: { units: true },
        orderBy: [asc(items.sku)],
      }),
      db
        .select()
        .from(stockBalances)
        .where(eq(stockBalances.warehouseId, warehouseId)),
    ]);

    const balMap = new Map(balances.map((b) => [b.itemId, b.qty]));

    const result: WarehouseStockSnapshotItem[] = activeItems.map((item) => ({
      itemId: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category,
      baseUnit: item.baseUnit,
      qty: fromScaledInt(toScaledInt(balMap.get(item.id) ?? "0")),
      units: [...item.units]
        .sort((a, b) => Number(a.factor) - Number(b.factor))
        .map((u) => ({
          unit: u.unit,
          factor: fromScaledInt(toScaledInt(u.factor)),
          lastBuyPrice: u.lastBuyPrice,
        })),
    }));

    return { ok: true, data: result };
  } catch (err) {
    return mapStockActionError(err);
  }
}
