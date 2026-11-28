"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  customers,
  deliveryOrderLines,
  deliveryOrders,
  invoiceLines,
  items,
  itemUnits,
  warehouses,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { nextDocNumber } from "@/lib/doc-sequence";
import {
  canCancelDo,
  canDeliverDo,
  canPostDo,
  resolveDoPriceSource,
} from "@/lib/do-status";
import { getJakartaDateParts } from "@/lib/format";
import { resolveDefaultSellPrice, type ResolvedPrice } from "@/lib/pricing";
import {
  applyStockDeltas,
  InsufficientStockError,
  OptimisticLockError,
} from "@/lib/stock-ledger";
import { fromScaledInt, toBaseQty, toScaledInt } from "@/lib/units";
import {
  cancelDoSchema,
  deliverDoSchema,
  doDraftSchema,
  doVersionSchema,
} from "@/lib/validations/sales";

function revalidateDoPaths(doId?: string) {
  revalidatePath("/");
  revalidatePath("/penjualan/surat-jalan");
  revalidatePath("/gudang/stok");
  revalidatePath("/gudang/kartu-stok");
  if (doId) {
    revalidatePath(`/penjualan/surat-jalan/${doId}`);
    revalidatePath(`/penjualan/surat-jalan/${doId}/cetak`);
  }
}

function mapDoError(err: unknown): { ok: false; error: string } {
  if (
    err instanceof InsufficientStockError ||
    err instanceof OptimisticLockError
  ) {
    return { ok: false, error: err.message };
  }
  return toActionError(err);
}

/**
 * AB-3: Surat Jalan cannot be cancelled if linked to any active invoice line.
 */
async function hasActiveInvoiceForDo(
  tx: Pick<typeof db, "select">,
  doId: string
): Promise<boolean> {
  const active = await tx
    .select({ id: invoiceLines.id })
    .from(invoiceLines)
    .innerJoin(
      deliveryOrderLines,
      eq(invoiceLines.doLineId, deliveryOrderLines.id)
    )
    .where(
      and(
        eq(deliveryOrderLines.doId, doId),
        eq(invoiceLines.isActive, true)
      )
    )
    .limit(1);
  return active.length > 0;
}

export async function getDefaultSellPriceAction(
  customerId: string,
  itemId: string,
  unit: string
): Promise<ActionResult<ResolvedPrice | null>> {
  try {
    await requirePermission("do.read");
    if (!itemId || !unit) {
      return { ok: true, data: null };
    }
    if (!customerId?.trim()) {
      const itemUnit = await db.query.itemUnits.findFirst({
        where: and(eq(itemUnits.itemId, itemId), eq(itemUnits.unit, unit)),
      });
      return {
        ok: true,
        data: itemUnit ? { price: itemUnit.sellPrice, source: "DEFAULT" } : null,
      };
    }
    const resolved = await resolveDefaultSellPrice(customerId, itemId, unit);
    return { ok: true, data: resolved };
  } catch (err) {
    return mapDoError(err);
  }
}

export async function saveDoDraftAction(
  input: unknown
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const actor = await requirePermission("do.write");
    const parsed = doDraftSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data Surat Jalan tidak valid.",
      };
    }

    const data = parsed.data;
    const [customer, warehouse] = await Promise.all([
      db.query.customers.findFirst({ where: eq(customers.id, data.customerId) }),
      db.query.warehouses.findFirst({ where: eq(warehouses.id, data.warehouseId) }),
    ]);

    if (!customer || !customer.active) {
      return { ok: false, error: "Pelanggan tidak ditemukan atau berstatus nonaktif." };
    }
    if (!warehouse || !warehouse.active) {
      return { ok: false, error: "Gudang asal tidak ditemukan atau nonaktif." };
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
      priceSource: "CUSTOMER" | "DEFAULT" | "MANUAL";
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

      const resolvedDefault = await resolveDefaultSellPrice(
        customer.id,
        item.id,
        unitObj.unit
      );
      const priceSource = resolveDoPriceSource(line.price, resolvedDefault);
      const baseQty = toBaseQty(line.qty, unitObj.factor);

      computedLines.push({
        itemId: item.id,
        sku: item.sku,
        unit: unitObj.unit,
        qty: fromScaledInt(toScaledInt(line.qty)),
        factor: fromScaledInt(toScaledInt(unitObj.factor)),
        baseQty,
        price: line.price,
        priceSource,
        defaultPrice: resolvedDefault?.price ?? unitObj.sellPrice,
      });
    }

    const priceOverrides = computedLines
      .filter((l) => l.priceSource === "MANUAL")
      .map((l) => ({
        sku: l.sku,
        unit: l.unit,
        defaultPrice: l.defaultPrice,
        overridePrice: l.price,
      }));

    const saved = await db.transaction(async (tx) => {
      if (data.id) {
        if (!data.version) {
          throw new OptimisticLockError();
        }
        const existing = await tx.query.deliveryOrders.findFirst({
          where: eq(deliveryOrders.id, data.id),
        });
        if (!existing) {
          throw new Error("Surat Jalan tidak ditemukan.");
        }
        if (existing.status !== "draft" || existing.version !== data.version) {
          throw new OptimisticLockError();
        }

        const [updated] = await tx
          .update(deliveryOrders)
          .set({
            date: data.date,
            customerId: customer.id,
            warehouseId: warehouse.id,
            shipAddress: data.shipAddress,
            driver: data.driver,
            vehicle: data.vehicle,
            customerPoRef: data.customerPoRef,
            note: data.note,
            version: existing.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(deliveryOrders.id, data.id),
              eq(deliveryOrders.status, "draft"),
              eq(deliveryOrders.version, data.version)
            )
          )
          .returning({ id: deliveryOrders.id, version: deliveryOrders.version });

        if (!updated) {
          throw new OptimisticLockError();
        }

        await tx
          .delete(deliveryOrderLines)
          .where(eq(deliveryOrderLines.doId, updated.id));
        await tx.insert(deliveryOrderLines).values(
          computedLines.map((l) => ({
            doId: updated.id,
            itemId: l.itemId,
            unit: l.unit,
            qty: l.qty,
            factor: l.factor,
            baseQty: l.baseQty,
            price: l.price,
            priceSource: l.priceSource,
          }))
        );

        await recordAudit(tx, {
          userId: actor.id,
          action: "update_do_draft",
          entity: "delivery_orders",
          entityId: updated.id,
          data: {
            version: updated.version,
            customerCode: customer.code,
            priceOverrides,
          },
        });

        return updated;
      }

      const [created] = await tx
        .insert(deliveryOrders)
        .values({
          date: data.date,
          customerId: customer.id,
          warehouseId: warehouse.id,
          shipAddress: data.shipAddress,
          driver: data.driver,
          vehicle: data.vehicle,
          customerPoRef: data.customerPoRef,
          status: "draft",
          version: 1,
          note: data.note,
          createdBy: actor.id,
        })
        .returning({ id: deliveryOrders.id, version: deliveryOrders.version });

      await tx.insert(deliveryOrderLines).values(
        computedLines.map((l) => ({
          doId: created.id,
          itemId: l.itemId,
          unit: l.unit,
          qty: l.qty,
          factor: l.factor,
          baseQty: l.baseQty,
          price: l.price,
          priceSource: l.priceSource,
        }))
      );

      await recordAudit(tx, {
        userId: actor.id,
        action: "create_do_draft",
        entity: "delivery_orders",
        entityId: created.id,
        data: {
          customerCode: customer.code,
          lineCount: computedLines.length,
          priceOverrides,
        },
      });

      return created;
    });

    revalidateDoPaths(saved.id);
    return {
      ok: true,
      data: saved,
      message: "Draft Surat Jalan berhasil disimpan.",
    };
  } catch (err) {
    return mapDoError(err);
  }
}

export async function deleteDoDraftAction(
  id: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("do.write");

    await db.transaction(async (tx) => {
      const existing = await tx.query.deliveryOrders.findFirst({
        where: eq(deliveryOrders.id, id),
      });
      if (!existing) throw new Error("Surat Jalan tidak ditemukan.");
      if (existing.status !== "draft") {
        throw new Error("Hanya Surat Jalan berstatus draft yang dapat dihapus.");
      }

      await tx.delete(deliveryOrders).where(eq(deliveryOrders.id, id));
      await recordAudit(tx, {
        userId: actor.id,
        action: "delete_do_draft",
        entity: "delivery_orders",
        entityId: id,
      });
    });

    revalidateDoPaths();
    return {
      ok: true,
      data: undefined,
      message: "Draft Surat Jalan berhasil dihapus.",
    };
  } catch (err) {
    return mapDoError(err);
  }
}

export async function postDoAction(
  input: unknown
): Promise<ActionResult<{ number: string }>> {
  try {
    const actor = await requirePermission("do.write");
    const parsed = doVersionSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Parameter posting Surat Jalan tidak valid." };
    }

    const { id, version } = parsed.data;

    const doNumber = await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        date: string;
        warehouse_id: string;
        status: string;
        version: number;
      }>(sql`
        SELECT id, date::text, warehouse_id, status, version
        FROM delivery_orders
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const doc = locked.rows[0];
      if (!doc) throw new Error("Surat Jalan tidak ditemukan.");
      if (Number(doc.version) !== version) {
        throw new OptimisticLockError();
      }

      const check = canPostDo(doc);
      if (!check.ok) {
        throw new Error(check.reason);
      }

      const lines = await tx.query.deliveryOrderLines.findMany({
        where: eq(deliveryOrderLines.doId, id),
      });
      if (lines.length === 0) {
        throw new Error("Surat Jalan tidak memiliki baris barang.");
      }

      const generatedNo = await nextDocNumber(tx, "SJ", doc.date);

      await applyStockDeltas(
        tx,
        lines.map((l) => ({
          itemId: l.itemId,
          warehouseId: doc.warehouse_id,
          deltaBaseQty: fromScaledInt(-toScaledInt(l.baseQty)),
          sourceType: "DO",
          sourceId: id,
          movementDate: doc.date,
          userId: actor.id,
        }))
      );

      await tx
        .update(deliveryOrders)
        .set({
          number: generatedNo,
          status: "posted",
          postedBy: actor.id,
          postedAt: new Date(),
          version: Number(doc.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(deliveryOrders.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "post_do",
        entity: "delivery_orders",
        entityId: id,
        data: {
          number: generatedNo,
          lineCount: lines.length,
        },
      });

      return generatedNo;
    });

    revalidateDoPaths(id);
    return {
      ok: true,
      data: { number: doNumber },
      message: `Surat Jalan berhasil diposting (${doNumber}) dan stok telah dikurangi.`,
    };
  } catch (err) {
    return mapDoError(err);
  }
}

export async function confirmDoDeliveredAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("do.deliver");
    const parsed = deliverDoSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? "Data konfirmasi pengiriman tidak valid.",
      };
    }

    const { id, version, deliveredDate, receivedBy } = parsed.data;
    const deliveredAt = new Date(`${deliveredDate}T12:00:00+07:00`);

    await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        number: string | null;
        status: string;
        version: number;
      }>(sql`
        SELECT id, number, status, version
        FROM delivery_orders
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const doc = locked.rows[0];
      if (!doc) throw new Error("Surat Jalan tidak ditemukan.");
      if (Number(doc.version) !== version) {
        throw new OptimisticLockError();
      }

      const check = canDeliverDo(doc);
      if (!check.ok) {
        throw new Error(check.reason);
      }

      await tx
        .update(deliveryOrders)
        .set({
          status: "delivered",
          deliveredBy: actor.id,
          deliveredAt,
          receivedBy,
          version: Number(doc.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(deliveryOrders.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "deliver_do",
        entity: "delivery_orders",
        entityId: id,
        data: {
          number: doc.number,
          deliveredDate,
          receivedBy,
        },
      });
    });

    revalidateDoPaths(id);
    return {
      ok: true,
      data: undefined,
      message: "Pengiriman Surat Jalan berhasil dikonfirmasi terkirim.",
    };
  } catch (err) {
    return mapDoError(err);
  }
}

export async function cancelDoAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("do.write");
    const parsed = cancelDoSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? "Alasan pembatalan Surat Jalan wajib diisi.",
      };
    }

    const { id, version, reason } = parsed.data;
    const cancelDate = getJakartaDateParts().isoDate;

    await db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        number: string | null;
        warehouse_id: string;
        status: string;
        version: number;
      }>(sql`
        SELECT id, number, warehouse_id, status, version
        FROM delivery_orders
        WHERE id = ${id}::uuid
        FOR UPDATE
      `);

      const doc = locked.rows[0];
      if (!doc) throw new Error("Surat Jalan tidak ditemukan.");
      if (Number(doc.version) !== version) {
        throw new OptimisticLockError();
      }

      const activeInvoice = await hasActiveInvoiceForDo(tx, id);
      const check = canCancelDo(doc, activeInvoice);
      if (!check.ok) {
        throw new Error(check.reason);
      }

      const lines = await tx.query.deliveryOrderLines.findMany({
        where: eq(deliveryOrderLines.doId, id),
      });

      await applyStockDeltas(
        tx,
        lines.map((l) => ({
          itemId: l.itemId,
          warehouseId: doc.warehouse_id,
          deltaBaseQty: l.baseQty,
          sourceType: "DO_CANCEL",
          sourceId: id,
          movementDate: cancelDate,
          userId: actor.id,
        }))
      );

      await tx
        .update(deliveryOrders)
        .set({
          status: "cancelled",
          cancelledBy: actor.id,
          cancelledAt: new Date(),
          cancelReason: reason,
          version: Number(doc.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(deliveryOrders.id, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "cancel_do",
        entity: "delivery_orders",
        entityId: id,
        data: {
          number: doc.number,
          reason,
        },
      });
    });

    revalidateDoPaths(id);
    return {
      ok: true,
      data: undefined,
      message: "Surat Jalan dibatalkan dan saldo stok telah dikembalikan.",
    };
  } catch (err) {
    return mapDoError(err);
  }
}
