import {
  and,
  asc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import {
  deliveryOrders,
  items,
  purchaseOrderLines,
  purchaseOrders,
  stockBalances,
  stockDocs,
  stockMovements,
  users,
  warehouses,
} from "@/db/schema";
import { getJakartaDateParts } from "./format";
import {
  computeStockCardRunningBalances,
  formatMovementSourceLabel,
  getStockDocHref,
} from "./stock-calc";
import { fromScaledInt, toScaledInt, type UnitOption } from "./units";

export type CurrentStockRow = {
  key: string;
  itemId: string;
  sku: string;
  itemName: string;
  category: string;
  baseUnit: string;
  warehouseId: string | null;
  warehouseCode: string;
  warehouseName: string;
  qty: string;
  minStock: string;
  inOrderQty: string;
  isBelowMin: boolean;
  isOutOfStock: boolean;
  units: UnitOption[];
};

export async function queryCurrentStock(filters: {
  q?: string;
  warehouseId?: string;
  category?: string;
  belowMin?: boolean;
}) {
  const q = filters.q?.trim() ?? "";
  const warehouseId = filters.warehouseId?.trim() ?? "";
  const category = filters.category?.trim() ?? "";
  const belowMinOnly = Boolean(filters.belowMin);

  const itemConditions: SQL[] = [];
  if (q) {
    itemConditions.push(or(ilike(items.sku, `%${q}%`), ilike(items.name, `%${q}%`))!);
  }
  if (category) {
    itemConditions.push(eq(items.category, category));
  }

  const [itemList, warehouseList, balanceList, inOrderRows, categoriesRaw] =
    await Promise.all([
      db.query.items.findMany({
        where: itemConditions.length > 0 ? and(...itemConditions) : undefined,
        with: { units: true },
        orderBy: [asc(items.sku)],
      }),
      db.query.warehouses.findMany({
        where: warehouseId ? eq(warehouses.id, warehouseId) : undefined,
        orderBy: [asc(warehouses.code)],
      }),
      db
        .select()
        .from(stockBalances)
        .where(warehouseId ? eq(stockBalances.warehouseId, warehouseId) : undefined),
      db
        .select({
          itemId: purchaseOrderLines.itemId,
          warehouseId: purchaseOrders.warehouseId,
          remaining: sql<string>`COALESCE(SUM(${purchaseOrderLines.baseQty} - ${purchaseOrderLines.receivedBaseQty}), 0)::text`,
        })
        .from(purchaseOrderLines)
        .innerJoin(purchaseOrders, eq(purchaseOrderLines.poId, purchaseOrders.id))
        .where(
          warehouseId
            ? and(
                inArray(purchaseOrders.status, ["open", "partial"]),
                eq(purchaseOrders.warehouseId, warehouseId)
              )
            : inArray(purchaseOrders.status, ["open", "partial"])
        )
        .groupBy(purchaseOrderLines.itemId, purchaseOrders.warehouseId),
      db
        .selectDistinct({ category: items.category })
        .from(items)
        .orderBy(asc(items.category)),
    ]);

  const warehouseMap = new Map(warehouseList.map((w) => [w.id, w]));
  const balancesByItem = new Map<string, Map<string, string>>();
  for (const b of balanceList) {
    const whMap = balancesByItem.get(b.itemId) ?? new Map<string, string>();
    whMap.set(b.warehouseId, fromScaledInt(toScaledInt(b.qty)));
    balancesByItem.set(b.itemId, whMap);
  }

  const inOrderByItem = new Map<string, Map<string, string>>();
  for (const row of inOrderRows) {
    const rem = fromScaledInt(toScaledInt(row.remaining));
    if (toScaledInt(rem) <= 0n) continue;
    const whMap = inOrderByItem.get(row.itemId) ?? new Map<string, string>();
    whMap.set(row.warehouseId, rem);
    inOrderByItem.set(row.itemId, whMap);
  }

  const allRows: CurrentStockRow[] = [];

  for (const item of itemList) {
    const units: UnitOption[] = [...item.units]
      .sort((a, b) => Number(a.factor) - Number(b.factor))
      .map((u) => ({ unit: u.unit, factor: u.factor }));

    const itemBalMap = balancesByItem.get(item.id) ?? new Map<string, string>();
    const itemOrderMap = inOrderByItem.get(item.id) ?? new Map<string, string>();
    const minScaled = toScaledInt(item.minStock);

    if (warehouseId) {
      const targetWh = warehouseMap.get(warehouseId);
      if (!targetWh) continue;
      const qty = itemBalMap.get(targetWh.id) ?? "0";
      const inOrderQty = itemOrderMap.get(targetWh.id) ?? "0";
      const qtyScaled = toScaledInt(qty);
      if (!item.active && qtyScaled <= 0n && toScaledInt(inOrderQty) <= 0n) continue;

      allRows.push({
        key: `${item.id}-${targetWh.id}`,
        itemId: item.id,
        sku: item.sku,
        itemName: item.name,
        category: item.category,
        baseUnit: item.baseUnit,
        warehouseId: targetWh.id,
        warehouseCode: targetWh.code,
        warehouseName: targetWh.name,
        qty,
        minStock: fromScaledInt(minScaled),
        inOrderQty,
        isOutOfStock: qtyScaled <= 0n,
        isBelowMin: minScaled > 0n && qtyScaled < minScaled,
        units,
      });
    } else {
      const whIds = new Set<string>([
        ...itemBalMap.keys(),
        ...itemOrderMap.keys(),
      ]);

      if (whIds.size > 0) {
        const sortedWhIds = Array.from(whIds).sort((a, b) => {
          const codeA = warehouseMap.get(a)?.code ?? a;
          const codeB = warehouseMap.get(b)?.code ?? b;
          return codeA.localeCompare(codeB);
        });

        for (const whId of sortedWhIds) {
          const wh = warehouseMap.get(whId);
          if (!wh) continue;
          const qty = itemBalMap.get(whId) ?? "0";
          const inOrderQty = itemOrderMap.get(whId) ?? "0";
          const qtyScaled = toScaledInt(qty);
          if (!item.active && qtyScaled <= 0n && toScaledInt(inOrderQty) <= 0n) continue;

          allRows.push({
            key: `${item.id}-${wh.id}`,
            itemId: item.id,
            sku: item.sku,
            itemName: item.name,
            category: item.category,
            baseUnit: item.baseUnit,
            warehouseId: wh.id,
            warehouseCode: wh.code,
            warehouseName: wh.name,
            qty,
            minStock: fromScaledInt(minScaled),
            inOrderQty,
            isOutOfStock: qtyScaled <= 0n,
            isBelowMin: minScaled > 0n && qtyScaled < minScaled,
            units,
          });
        }
      } else if (item.active) {
        allRows.push({
          key: `${item.id}-none`,
          itemId: item.id,
          sku: item.sku,
          itemName: item.name,
          category: item.category,
          baseUnit: item.baseUnit,
          warehouseId: null,
          warehouseCode: "-",
          warehouseName: "Belum ada saldo gudang",
          qty: "0",
          minStock: fromScaledInt(minScaled),
          inOrderQty: "0",
          isOutOfStock: true,
          isBelowMin: minScaled > 0n,
          units,
        });
      }
    }
  }

  const belowMinCount = allRows.filter((r) => r.isBelowMin).length;
  const outOfStockCount = allRows.filter((r) => r.isOutOfStock).length;
  const rows = belowMinOnly ? allRows.filter((r) => r.isBelowMin) : allRows;

  return {
    rows,
    totalRows: allRows.length,
    belowMinCount,
    outOfStockCount,
    categories: categoriesRaw.map((c) => c.category).filter(Boolean),
  };
}

export async function queryLowStockSummary(limit = 5) {
  const { rows, belowMinCount, outOfStockCount } = await queryCurrentStock({
    belowMin: true,
  });
  return {
    belowMinCount,
    outOfStockCount,
    lowItems: rows.slice(0, limit),
  };
}

export type StockCardRowView = {
  id: string;
  movementDate: string;
  createdAt: Date;
  warehouseName: string;
  warehouseCode: string;
  sourceType: string;
  sourceLabel: string;
  docNumber: string | null;
  docHref: string | null;
  reason: string;
  userName: string;
  inQty: string | null;
  outQty: string | null;
  runningBalance: string;
};

export async function queryStockCard(params: {
  itemId: string;
  warehouseId?: string;
  from?: string;
  to?: string;
}) {
  const todayParts = getJakartaDateParts();
  const defaultFrom = `${todayParts.year}-${String(todayParts.month).padStart(2, "0")}-01`;
  const from =
    params.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from)
      ? params.from
      : defaultFrom;
  const to =
    params.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to)
      ? params.to
      : todayParts.isoDate;

  const item = await db.query.items.findFirst({
    where: eq(items.id, params.itemId),
    with: { units: true },
  });

  if (!item) {
    return null;
  }

  const warehouseId = params.warehouseId?.trim() || "";

  const openingFilter = warehouseId
    ? sql`${stockMovements.itemId} = ${item.id}::uuid AND ${stockMovements.warehouseId} = ${warehouseId}::uuid AND ${stockMovements.movementDate} < ${from}::date`
    : sql`${stockMovements.itemId} = ${item.id}::uuid AND ${stockMovements.movementDate} < ${from}::date`;

  const rangeConditions: SQL[] = [
    eq(stockMovements.itemId, item.id),
    gte(stockMovements.movementDate, from),
    lte(stockMovements.movementDate, to),
  ];
  if (warehouseId) {
    rangeConditions.push(eq(stockMovements.warehouseId, warehouseId));
  }

  const [openingResult, movementsRaw] = await Promise.all([
    db
      .select({
        total: sql<string>`COALESCE(SUM(${stockMovements.baseQty}), 0)::text`,
      })
      .from(stockMovements)
      .where(openingFilter),
    db
      .select({
        id: stockMovements.id,
        baseQty: stockMovements.baseQty,
        sourceType: stockMovements.sourceType,
        sourceId: stockMovements.sourceId,
        movementDate: stockMovements.movementDate,
        createdAt: stockMovements.createdAt,
        warehouseName: warehouses.name,
        warehouseCode: warehouses.code,
        userName: users.name,
        docNumber: stockDocs.number,
        docReason: stockDocs.reason,
        doNumber: deliveryOrders.number,
        doCancelReason: deliveryOrders.cancelReason,
        doNote: deliveryOrders.note,
      })
      .from(stockMovements)
      .innerJoin(warehouses, eq(stockMovements.warehouseId, warehouses.id))
      .leftJoin(users, eq(stockMovements.userId, users.id))
      .leftJoin(stockDocs, eq(stockMovements.sourceId, stockDocs.id))
      .leftJoin(deliveryOrders, eq(stockMovements.sourceId, deliveryOrders.id))
      .where(and(...rangeConditions))
      .orderBy(
        asc(stockMovements.movementDate),
        asc(stockMovements.createdAt),
        asc(stockMovements.id)
      ),
  ]);

  const openingBaseQty = fromScaledInt(
    toScaledInt(openingResult[0]?.total ?? "0")
  );

  const computed = computeStockCardRunningBalances(
    openingBaseQty,
    movementsRaw.map((m) => ({
      ...m,
      docNumber: m.docNumber ?? m.doNumber ?? null,
      sourceLabel: formatMovementSourceLabel(m.sourceType, m.baseQty),
      docHref: getStockDocHref(m.sourceType, m.sourceId),
      reason:
        m.docReason ??
        (m.sourceType === "DO_CANCEL"
          ? (m.doCancelReason ?? "")
          : (m.doNote ?? "")),
      userName: m.userName ?? "Sistem",
    }))
  );

  const units: UnitOption[] = [...item.units]
    .sort((a, b) => Number(a.factor) - Number(b.factor))
    .map((u) => ({ unit: u.unit, factor: u.factor }));

  return {
    item: {
      id: item.id,
      sku: item.sku,
      name: item.name,
      baseUnit: item.baseUnit,
      units,
    },
    from,
    to,
    openingBaseQty,
    totalIn: computed.totalIn,
    totalOut: computed.totalOut,
    closingBalance: computed.closingBalance,
    rows: computed.rows as StockCardRowView[],
  };
}
