import { eq, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { items, stockMovements, warehouses } from "@/db/schema";
import { formatQty } from "./format";
import { fromScaledInt, toScaledInt } from "./units";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export class InsufficientStockError extends Error {
  readonly sku: string;
  readonly itemName: string;
  readonly warehouseName: string;
  readonly available: string;
  readonly requested: string;

  constructor(params: {
    sku: string;
    itemName: string;
    warehouseName: string;
    available: string;
    requested: string;
  }) {
    super(
      `Stok "${params.itemName}" (${params.sku}) di ${params.warehouseName} tidak mencukupi (tersedia ${params.available}, dibutuhkan ${params.requested}).`
    );
    this.name = "InsufficientStockError";
    this.sku = params.sku;
    this.itemName = params.itemName;
    this.warehouseName = params.warehouseName;
    this.available = params.available;
    this.requested = params.requested;
  }
}

export class OptimisticLockError extends Error {
  constructor(
    message = "Dokumen telah diubah oleh pengguna lain atau statusnya sudah berubah. Muat ulang halaman untuk melihat data terbaru."
  ) {
    super(message);
    this.name = "OptimisticLockError";
  }
}

export type StockDeltaInput = {
  itemId: string;
  warehouseId: string;
  deltaBaseQty: string;
  sourceType: string;
  sourceId: string;
  movementDate: string;
  userId: string;
};

/**
 * Atomically apply stock deltas within an active DB transaction:
 * 1. Aggregates net deltas per (itemId, warehouseId)
 * 2. Locks stock_balances rows in sorted deterministic order (SELECT ... FOR UPDATE)
 * 3. Rejects negative resulting balances (BR-2) with clear Indonesian details
 * 4. Updates stock_balances and appends immutable stock_movements ledger rows
 */
export async function applyStockDeltas(
  tx: Tx,
  deltas: readonly StockDeltaInput[]
): Promise<void> {
  const nonZeroDeltas = deltas.filter((d) => toScaledInt(d.deltaBaseQty) !== 0n);
  if (nonZeroDeltas.length === 0) return;

  const netByPair = new Map<
    string,
    { itemId: string; warehouseId: string; deltaScaled: bigint }
  >();

  for (const d of nonZeroDeltas) {
    const key = `${d.itemId}::${d.warehouseId}`;
    const existing = netByPair.get(key);
    const deltaScaled = toScaledInt(d.deltaBaseQty);
    if (existing) {
      existing.deltaScaled += deltaScaled;
    } else {
      netByPair.set(key, {
        itemId: d.itemId,
        warehouseId: d.warehouseId,
        deltaScaled,
      });
    }
  }

  // Deterministic lexicographical ordering avoids deadlocks across concurrent transactions
  const sortedPairs = Array.from(netByPair.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, val]) => val);

  for (const pair of sortedPairs) {
    await tx.execute(sql`
      INSERT INTO stock_balances (item_id, warehouse_id, qty)
      VALUES (${pair.itemId}::uuid, ${pair.warehouseId}::uuid, 0)
      ON CONFLICT (item_id, warehouse_id) DO NOTHING
    `);

    const locked = await tx.execute<{ qty: string }>(sql`
      SELECT qty
      FROM stock_balances
      WHERE item_id = ${pair.itemId}::uuid AND warehouse_id = ${pair.warehouseId}::uuid
      FOR UPDATE
    `);

    const currentScaled = toScaledInt(locked.rows[0]?.qty ?? "0");
    const nextScaled = currentScaled + pair.deltaScaled;

    if (nextScaled < 0n) {
      const [itemRow, whRow] = await Promise.all([
        tx.query.items.findFirst({
          where: eq(items.id, pair.itemId),
          columns: { sku: true, name: true, baseUnit: true },
        }),
        tx.query.warehouses.findFirst({
          where: eq(warehouses.id, pair.warehouseId),
          columns: { name: true },
        }),
      ]);
      const neededScaled = -pair.deltaScaled;
      throw new InsufficientStockError({
        sku: itemRow?.sku ?? pair.itemId,
        itemName: itemRow?.name ?? "Barang",
        warehouseName: whRow?.name ?? "Gudang",
        available: `${formatQty(fromScaledInt(currentScaled))} ${itemRow?.baseUnit ?? ""}`.trim(),
        requested: `${formatQty(fromScaledInt(neededScaled))} ${itemRow?.baseUnit ?? ""}`.trim(),
      });
    }

    await tx.execute(sql`
      UPDATE stock_balances
      SET qty = ${fromScaledInt(nextScaled)}::numeric
      WHERE item_id = ${pair.itemId}::uuid AND warehouse_id = ${pair.warehouseId}::uuid
    `);
  }

  await tx.insert(stockMovements).values(
    nonZeroDeltas.map((d) => ({
      itemId: d.itemId,
      warehouseId: d.warehouseId,
      baseQty: fromScaledInt(toScaledInt(d.deltaBaseQty)),
      sourceType: d.sourceType,
      sourceId: d.sourceId,
      movementDate: d.movementDate,
      userId: d.userId,
    }))
  );
}

/**
 * Lock and read current balances for a list of items in one warehouse in sorted order.
 */
export async function lockStockBalancesForWarehouse(
  tx: Tx,
  warehouseId: string,
  itemIds: readonly string[]
): Promise<Map<string, string>> {
  const uniqueSorted = Array.from(new Set(itemIds)).sort((a, b) => a.localeCompare(b));
  const result = new Map<string, string>();

  for (const itemId of uniqueSorted) {
    await tx.execute(sql`
      INSERT INTO stock_balances (item_id, warehouse_id, qty)
      VALUES (${itemId}::uuid, ${warehouseId}::uuid, 0)
      ON CONFLICT (item_id, warehouse_id) DO NOTHING
    `);

    const locked = await tx.execute<{ qty: string }>(sql`
      SELECT qty
      FROM stock_balances
      WHERE item_id = ${itemId}::uuid AND warehouse_id = ${warehouseId}::uuid
      FOR UPDATE
    `);

    result.set(itemId, fromScaledInt(toScaledInt(locked.rows[0]?.qty ?? "0")));
  }

  return result;
}
