import { relations } from "drizzle-orm";
import { accounts, sessions, users, verifications } from "./auth";
import {
  customerPrices,
  customers,
  items,
  itemUnits,
  suppliers,
  warehouses,
} from "./master";
import { purchaseOrderLines, purchaseOrders } from "./purchasing";
import {
  deliveryOrderLines,
  deliveryOrders,
  invoiceLines,
  invoices,
  payments,
} from "./sales";
import {
  auditLogs,
  companySettings,
  docSequences,
  notifications,
} from "./settings";
import {
  stockBalances,
  stockDocLines,
  stockDocs,
  stockMovements,
} from "./stock";

export * from "./auth";
export * from "./settings";
export * from "./master";
export * from "./purchasing";
export * from "./sales";
export * from "./stock";

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  accounts: many(accounts),
  auditLogs: many(auditLogs),
  notifications: many(notifications),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, { fields: [auditLogs.userId], references: [users.id] }),
}));

export const itemsRelations = relations(items, ({ many }) => ({
  units: many(itemUnits),
  customerPrices: many(customerPrices),
  stockBalances: many(stockBalances),
}));

export const itemUnitsRelations = relations(itemUnits, ({ one }) => ({
  item: one(items, { fields: [itemUnits.itemId], references: [items.id] }),
}));

export const customersRelations = relations(customers, ({ many }) => ({
  specialPrices: many(customerPrices),
}));

export const customerPricesRelations = relations(customerPrices, ({ one }) => ({
  customer: one(customers, {
    fields: [customerPrices.customerId],
    references: [customers.id],
  }),
  item: one(items, {
    fields: [customerPrices.itemId],
    references: [items.id],
  }),
}));

export const warehousesRelations = relations(warehouses, ({ many }) => ({
  stockBalances: many(stockBalances),
}));

export const purchaseOrdersRelations = relations(purchaseOrders, ({ one, many }) => ({
  supplier: one(suppliers, {
    fields: [purchaseOrders.supplierId],
    references: [suppliers.id],
  }),
  warehouse: one(warehouses, {
    fields: [purchaseOrders.warehouseId],
    references: [warehouses.id],
  }),
  createdByUser: one(users, {
    fields: [purchaseOrders.createdBy],
    references: [users.id],
    relationName: "poCreatedBy",
  }),
  approvedByUser: one(users, {
    fields: [purchaseOrders.approvedBy],
    references: [users.id],
    relationName: "poApprovedBy",
  }),
  closedByUser: one(users, {
    fields: [purchaseOrders.closedBy],
    references: [users.id],
    relationName: "poClosedBy",
  }),
  lines: many(purchaseOrderLines),
  receipts: many(stockDocs),
}));

export const purchaseOrderLinesRelations = relations(purchaseOrderLines, ({ one }) => ({
  po: one(purchaseOrders, {
    fields: [purchaseOrderLines.poId],
    references: [purchaseOrders.id],
  }),
  item: one(items, {
    fields: [purchaseOrderLines.itemId],
    references: [items.id],
  }),
}));

export const stockDocsRelations = relations(stockDocs, ({ one, many }) => ({
  warehouse: one(warehouses, {
    fields: [stockDocs.warehouseId],
    references: [warehouses.id],
    relationName: "stockDocWarehouse",
  }),
  toWarehouse: one(warehouses, {
    fields: [stockDocs.toWarehouseId],
    references: [warehouses.id],
    relationName: "stockDocToWarehouse",
  }),
  supplier: one(suppliers, {
    fields: [stockDocs.supplierId],
    references: [suppliers.id],
  }),
  po: one(purchaseOrders, {
    fields: [stockDocs.poId],
    references: [purchaseOrders.id],
  }),
  createdByUser: one(users, {
    fields: [stockDocs.createdBy],
    references: [users.id],
    relationName: "stockDocCreatedBy",
  }),
  postedByUser: one(users, {
    fields: [stockDocs.postedBy],
    references: [users.id],
    relationName: "stockDocPostedBy",
  }),
  cancelledByUser: one(users, {
    fields: [stockDocs.cancelledBy],
    references: [users.id],
    relationName: "stockDocCancelledBy",
  }),
  lines: many(stockDocLines),
}));

export const stockDocLinesRelations = relations(stockDocLines, ({ one }) => ({
  doc: one(stockDocs, {
    fields: [stockDocLines.docId],
    references: [stockDocs.id],
  }),
  item: one(items, {
    fields: [stockDocLines.itemId],
    references: [items.id],
  }),
  poLine: one(purchaseOrderLines, {
    fields: [stockDocLines.poLineId],
    references: [purchaseOrderLines.id],
  }),
}));

export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  item: one(items, {
    fields: [stockMovements.itemId],
    references: [items.id],
  }),
  warehouse: one(warehouses, {
    fields: [stockMovements.warehouseId],
    references: [warehouses.id],
  }),
  user: one(users, {
    fields: [stockMovements.userId],
    references: [users.id],
  }),
}));

export const stockBalancesRelations = relations(stockBalances, ({ one }) => ({
  item: one(items, {
    fields: [stockBalances.itemId],
    references: [items.id],
  }),
  warehouse: one(warehouses, {
    fields: [stockBalances.warehouseId],
    references: [warehouses.id],
  }),
}));

export const deliveryOrdersRelations = relations(deliveryOrders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [deliveryOrders.customerId],
    references: [customers.id],
  }),
  warehouse: one(warehouses, {
    fields: [deliveryOrders.warehouseId],
    references: [warehouses.id],
  }),
  createdByUser: one(users, {
    fields: [deliveryOrders.createdBy],
    references: [users.id],
    relationName: "doCreatedBy",
  }),
  postedByUser: one(users, {
    fields: [deliveryOrders.postedBy],
    references: [users.id],
    relationName: "doPostedBy",
  }),
  deliveredByUser: one(users, {
    fields: [deliveryOrders.deliveredBy],
    references: [users.id],
    relationName: "doDeliveredBy",
  }),
  cancelledByUser: one(users, {
    fields: [deliveryOrders.cancelledBy],
    references: [users.id],
    relationName: "doCancelledBy",
  }),
  lines: many(deliveryOrderLines),
}));

export const deliveryOrderLinesRelations = relations(
  deliveryOrderLines,
  ({ one, many }) => ({
    deliveryOrder: one(deliveryOrders, {
      fields: [deliveryOrderLines.doId],
      references: [deliveryOrders.id],
    }),
    item: one(items, {
      fields: [deliveryOrderLines.itemId],
      references: [items.id],
    }),
    invoiceLines: many(invoiceLines),
  })
);

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  customer: one(customers, {
    fields: [invoices.customerId],
    references: [customers.id],
  }),
  createdByUser: one(users, {
    fields: [invoices.createdBy],
    references: [users.id],
    relationName: "invCreatedBy",
  }),
  postedByUser: one(users, {
    fields: [invoices.postedBy],
    references: [users.id],
    relationName: "invPostedBy",
  }),
  cancelledByUser: one(users, {
    fields: [invoices.cancelledBy],
    references: [users.id],
    relationName: "invCancelledBy",
  }),
  lines: many(invoiceLines),
  payments: many(payments),
}));

export const invoiceLinesRelations = relations(invoiceLines, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceLines.invoiceId],
    references: [invoices.id],
  }),
  doLine: one(deliveryOrderLines, {
    fields: [invoiceLines.doLineId],
    references: [deliveryOrderLines.id],
  }),
  item: one(items, {
    fields: [invoiceLines.itemId],
    references: [items.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  invoice: one(invoices, {
    fields: [payments.invoiceId],
    references: [invoices.id],
  }),
  createdByUser: one(users, {
    fields: [payments.createdBy],
    references: [users.id],
    relationName: "paymentCreatedBy",
  }),
}));

export const schema = {
  users,
  sessions,
  accounts,
  verifications,
  companySettings,
  auditLogs,
  notifications,
  docSequences,
  items,
  itemUnits,
  warehouses,
  customers,
  customerPrices,
  suppliers,
  purchaseOrders,
  purchaseOrderLines,
  deliveryOrders,
  deliveryOrderLines,
  invoices,
  invoiceLines,
  payments,
  stockDocs,
  stockDocLines,
  stockMovements,
  stockBalances,
};
