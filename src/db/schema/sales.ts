import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { customers, items, warehouses } from "./master";

export const deliveryOrders = pgTable(
  "delivery_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    number: text("number").unique(),
    date: date("date").notNull(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    shipAddress: text("ship_address").notNull().default(""),
    driver: text("driver").notNull().default(""),
    vehicle: text("vehicle").notNull().default(""),
    customerPoRef: text("customer_po_ref").notNull().default(""),
    status: text("status").notNull().default("draft"),
    version: integer("version").notNull().default(1),
    note: text("note").notNull().default(""),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    postedBy: text("posted_by").references(() => users.id, { onDelete: "set null" }),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    deliveredBy: text("delivered_by").references(() => users.id, {
      onDelete: "set null",
    }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    receivedBy: text("received_by"),
    cancelledBy: text("cancelled_by").references(() => users.id, {
      onDelete: "set null",
    }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "do_status_check",
      sql`${t.status} IN ('draft','posted','delivered','cancelled')`
    ),
    index("do_status_date_idx").on(t.status, t.date),
    index("do_customer_idx").on(t.customerId),
    index("do_warehouse_idx").on(t.warehouseId),
  ]
);

export const deliveryOrderLines = pgTable(
  "delivery_order_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    doId: uuid("do_id")
      .notNull()
      .references(() => deliveryOrders.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    unit: text("unit").notNull(),
    qty: numeric("qty", { precision: 18, scale: 4 }).notNull(),
    factor: numeric("factor", { precision: 18, scale: 4 }).notNull(),
    baseQty: numeric("base_qty", { precision: 18, scale: 4 }).notNull(),
    price: bigint("price", { mode: "number" }).notNull().default(0),
    priceSource: text("price_source").notNull().default("DEFAULT"),
  },
  (t) => [
    check("do_lines_qty_pos", sql`${t.qty} > 0`),
    check("do_lines_factor_pos", sql`${t.factor} > 0`),
    check("do_lines_base_qty_pos", sql`${t.baseQty} > 0`),
    check("do_lines_price_nonneg", sql`${t.price} >= 0`),
    check(
      "do_lines_price_source_check",
      sql`${t.priceSource} IN ('CUSTOMER','DEFAULT','MANUAL')`
    ),
    index("do_lines_do_idx").on(t.doId),
  ]
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    number: text("number").unique(),
    date: date("date").notNull(),
    dueDate: date("due_date").notNull(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    taxEnabled: boolean("tax_enabled").notNull().default(true),
    taxRate: numeric("tax_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("12.00"),
    dppNum: integer("dpp_num").notNull().default(11),
    dppDen: integer("dpp_den").notNull().default(12),
    priceIncludesTax: boolean("price_includes_tax").notNull().default(false),
    subtotal: bigint("subtotal", { mode: "number" }).notNull().default(0),
    discount: bigint("discount", { mode: "number" }).notNull().default(0),
    dpp: bigint("dpp", { mode: "number" }).notNull().default(0),
    tax: bigint("tax", { mode: "number" }).notNull().default(0),
    total: bigint("total", { mode: "number" }).notNull().default(0),
    paidAmount: bigint("paid_amount", { mode: "number" }).notNull().default(0),
    status: text("status").notNull().default("draft"),
    version: integer("version").notNull().default(1),
    note: text("note").notNull().default(""),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    postedBy: text("posted_by").references(() => users.id, { onDelete: "set null" }),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by").references(() => users.id, {
      onDelete: "set null",
    }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "inv_status_check",
      sql`${t.status} IN ('draft','unpaid','partial','paid','cancelled')`
    ),
    check("inv_dpp_num_pos", sql`${t.dppNum} > 0`),
    check("inv_dpp_den_pos", sql`${t.dppDen} > 0`),
    check("inv_tax_rate_range", sql`${t.taxRate} >= 0 AND ${t.taxRate} <= 100`),
    check(
      "inv_totals_nonneg",
      sql`${t.subtotal} >= 0 AND ${t.discount} >= 0 AND ${t.dpp} >= 0 AND ${t.tax} >= 0 AND ${t.total} >= 0`
    ),
    check(
      "inv_paid_bounds",
      sql`${t.paidAmount} >= 0 AND ${t.paidAmount} <= ${t.total}`
    ),
    index("inv_status_date_idx").on(t.status, t.date),
    index("inv_customer_idx").on(t.customerId),
    index("inv_due_date_idx").on(t.dueDate),
  ]
);

export const invoiceLines = pgTable(
  "invoice_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    doLineId: uuid("do_line_id").references(() => deliveryOrderLines.id, {
      onDelete: "restrict",
    }),
    isActive: boolean("is_active").notNull().default(true),
    itemId: uuid("item_id").references(() => items.id, { onDelete: "restrict" }),
    unit: text("unit").notNull(),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 18, scale: 4 }).notNull(),
    price: bigint("price", { mode: "number" }).notNull().default(0),
    discountPct: numeric("discount_pct", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    amount: bigint("amount", { mode: "number" }).notNull().default(0),
    taxable: boolean("taxable").notNull().default(true),
  },
  (t) => [
    check("inv_lines_qty_pos", sql`${t.qty} > 0`),
    check("inv_lines_price_nonneg", sql`${t.price} >= 0`),
    check(
      "inv_lines_discount_range",
      sql`${t.discountPct} >= 0 AND ${t.discountPct} <= 100`
    ),
    check("inv_lines_amount_nonneg", sql`${t.amount} >= 0`),
    uniqueIndex("inv_lines_active_do_line_uniq")
      .on(t.doLineId)
      .where(sql`${t.doLineId} IS NOT NULL AND ${t.isActive} = true`),
    index("inv_lines_invoice_idx").on(t.invoiceId),
    index("inv_lines_do_line_idx").on(t.doLineId),
  ]
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    number: text("number").notNull().unique(),
    date: date("date").notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
    method: text("method").notNull(),
    reference: text("reference").notNull().default(""),
    note: text("note").notNull().default(""),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("payments_amount_pos", sql`${t.amount} > 0`),
    check("payments_method_check", sql`${t.method} IN ('transfer','tunai','giro')`),
    index("payments_invoice_idx").on(t.invoiceId),
    index("payments_date_idx").on(t.date),
  ]
);
