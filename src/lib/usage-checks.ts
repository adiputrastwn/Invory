import { and, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  customerPrices,
  deliveryOrderLines,
  deliveryOrders,
  invoiceLines,
  invoices,
  purchaseOrderLines,
  purchaseOrders,
  stockBalances,
  stockDocLines,
  stockDocs,
  stockMovements,
} from "@/db/schema";

/**
 * M-7 integrity checks: master data used in transactions cannot be deleted,
 * and unit conversion factors used in transactions cannot be modified.
 */
export async function isItemUsed(itemId: string): Promise<boolean> {
  const [line, movement, balance, poLine, doLine, invLine] = await Promise.all([
    db.query.stockDocLines.findFirst({
      where: eq(stockDocLines.itemId, itemId),
      columns: { id: true },
    }),
    db.query.stockMovements.findFirst({
      where: eq(stockMovements.itemId, itemId),
      columns: { id: true },
    }),
    db.query.stockBalances.findFirst({
      where: eq(stockBalances.itemId, itemId),
      columns: { itemId: true },
    }),
    db.query.purchaseOrderLines.findFirst({
      where: eq(purchaseOrderLines.itemId, itemId),
      columns: { id: true },
    }),
    db.query.deliveryOrderLines.findFirst({
      where: eq(deliveryOrderLines.itemId, itemId),
      columns: { id: true },
    }),
    db.query.invoiceLines.findFirst({
      where: eq(invoiceLines.itemId, itemId),
      columns: { id: true },
    }),
  ]);
  return Boolean(line || movement || balance || poLine || doLine || invLine);
}

export async function isItemUnitUsed(itemId: string, unit: string): Promise<boolean> {
  const jsonFilter = JSON.stringify([{ unit }]);
  const [stockLine, poLine, doLine, invLine] = await Promise.all([
    db.query.stockDocLines.findFirst({
      where: and(
        eq(stockDocLines.itemId, itemId),
        or(
          eq(stockDocLines.unit, unit),
          sql`${stockDocLines.countBreakdown} @> ${jsonFilter}::jsonb`
        )
      ),
      columns: { id: true },
    }),
    db.query.purchaseOrderLines.findFirst({
      where: and(
        eq(purchaseOrderLines.itemId, itemId),
        eq(purchaseOrderLines.unit, unit)
      ),
      columns: { id: true },
    }),
    db.query.deliveryOrderLines.findFirst({
      where: and(
        eq(deliveryOrderLines.itemId, itemId),
        eq(deliveryOrderLines.unit, unit)
      ),
      columns: { id: true },
    }),
    db.query.invoiceLines.findFirst({
      where: and(eq(invoiceLines.itemId, itemId), eq(invoiceLines.unit, unit)),
      columns: { id: true },
    }),
  ]);
  return Boolean(stockLine || poLine || doLine || invLine);
}

export async function isItemUnitReferencedByCustomerPrice(
  itemId: string,
  unit: string
): Promise<boolean> {
  const cp = await db.query.customerPrices.findFirst({
    where: and(eq(customerPrices.itemId, itemId), eq(customerPrices.unit, unit)),
    columns: { customerId: true },
  });
  return Boolean(cp);
}

export async function isWarehouseUsed(warehouseId: string): Promise<boolean> {
  const [doc, movement, balance, po, deliveryOrder] = await Promise.all([
    db.query.stockDocs.findFirst({
      where: or(
        eq(stockDocs.warehouseId, warehouseId),
        eq(stockDocs.toWarehouseId, warehouseId)
      ),
      columns: { id: true },
    }),
    db.query.stockMovements.findFirst({
      where: eq(stockMovements.warehouseId, warehouseId),
      columns: { id: true },
    }),
    db.query.stockBalances.findFirst({
      where: eq(stockBalances.warehouseId, warehouseId),
      columns: { warehouseId: true },
    }),
    db.query.purchaseOrders.findFirst({
      where: eq(purchaseOrders.warehouseId, warehouseId),
      columns: { id: true },
    }),
    db.query.deliveryOrders.findFirst({
      where: eq(deliveryOrders.warehouseId, warehouseId),
      columns: { id: true },
    }),
  ]);
  return Boolean(doc || movement || balance || po || deliveryOrder);
}

export async function isSupplierUsed(supplierId: string): Promise<boolean> {
  const [doc, po] = await Promise.all([
    db.query.stockDocs.findFirst({
      where: eq(stockDocs.supplierId, supplierId),
      columns: { id: true },
    }),
    db.query.purchaseOrders.findFirst({
      where: eq(purchaseOrders.supplierId, supplierId),
      columns: { id: true },
    }),
  ]);
  return Boolean(doc || po);
}

export async function isCustomerUsed(customerId: string): Promise<boolean> {
  const [price, deliveryOrder, invoice] = await Promise.all([
    db.query.customerPrices.findFirst({
      where: eq(customerPrices.customerId, customerId),
      columns: { customerId: true },
    }),
    db.query.deliveryOrders.findFirst({
      where: eq(deliveryOrders.customerId, customerId),
      columns: { id: true },
    }),
    db.query.invoices.findFirst({
      where: eq(invoices.customerId, customerId),
      columns: { id: true },
    }),
  ]);
  return Boolean(price || deliveryOrder || invoice);
}
