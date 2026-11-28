import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  customerPrices,
  itemUnits,
  purchaseOrderLines,
  purchaseOrders,
} from "@/db/schema";

export type ResolvedPrice = {
  price: number;
  source: "CUSTOMER" | "DEFAULT";
};

/**
 * AB-9 price lookup: customer special price (customer + item + unit) -> item unit default sell price.
 */
export async function resolveDefaultSellPrice(
  customerId: string,
  itemId: string,
  unit: string
): Promise<ResolvedPrice | null> {
  const special = await db.query.customerPrices.findFirst({
    where: and(
      eq(customerPrices.customerId, customerId),
      eq(customerPrices.itemId, itemId),
      eq(customerPrices.unit, unit)
    ),
  });

  if (special) {
    return { price: special.price, source: "CUSTOMER" };
  }

  const itemUnit = await db.query.itemUnits.findFirst({
    where: and(eq(itemUnits.itemId, itemId), eq(itemUnits.unit, unit)),
  });

  if (itemUnit) {
    return { price: itemUnit.sellPrice, source: "DEFAULT" };
  }

  return null;
}

export type ResolvedBuyPrice = {
  price: number;
  source: "SUPPLIER_PO" | "ITEM_LAST_BUY";
};

/**
 * PRD §3.2 PO default price lookup:
 * Latest approved/active PO price from the same supplier for (item, unit) -> item unit last_buy_price.
 */
export async function resolveDefaultBuyPrice(
  supplierId: string | null | undefined,
  itemId: string,
  unit: string
): Promise<ResolvedBuyPrice | null> {
  if (supplierId) {
    const latestFromSupplier = await db
      .select({ price: purchaseOrderLines.price })
      .from(purchaseOrderLines)
      .innerJoin(purchaseOrders, eq(purchaseOrderLines.poId, purchaseOrders.id))
      .where(
        and(
          eq(purchaseOrders.supplierId, supplierId),
          eq(purchaseOrderLines.itemId, itemId),
          eq(purchaseOrderLines.unit, unit),
          inArray(purchaseOrders.status, ["open", "partial", "received", "closed"])
        )
      )
      .orderBy(desc(purchaseOrders.date), desc(purchaseOrders.createdAt))
      .limit(1);

    if (latestFromSupplier[0]) {
      return { price: latestFromSupplier[0].price, source: "SUPPLIER_PO" };
    }
  }

  const itemUnit = await db.query.itemUnits.findFirst({
    where: and(eq(itemUnits.itemId, itemId), eq(itemUnits.unit, unit)),
  });

  if (itemUnit) {
    return { price: itemUnit.lastBuyPrice, source: "ITEM_LAST_BUY" };
  }

  return null;
}
