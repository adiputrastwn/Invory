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
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { items, suppliers, warehouses } from "./master";

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    number: text("number").unique(),
    date: date("date").notNull(),
    expectedDate: date("expected_date"),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("draft"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    approvedBy: text("approved_by").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    rejectReason: text("reject_reason"),
    closeReason: text("close_reason"),
    cancelReason: text("cancel_reason"),
    closedBy: text("closed_by").references(() => users.id, { onDelete: "set null" }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    taxEnabled: boolean("tax_enabled").notNull().default(true),
    taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("12.00"),
    dppNum: integer("dpp_num").notNull().default(11),
    dppDen: integer("dpp_den").notNull().default(12),
    priceIncludesTax: boolean("price_includes_tax").notNull().default(false),
    subtotal: bigint("subtotal", { mode: "number" }).notNull().default(0),
    discount: bigint("discount", { mode: "number" }).notNull().default(0),
    dpp: bigint("dpp", { mode: "number" }).notNull().default(0),
    tax: bigint("tax", { mode: "number" }).notNull().default(0),
    total: bigint("total", { mode: "number" }).notNull().default(0),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "po_status_check",
      sql`${t.status} IN ('draft','pending_approval','open','partial','received','closed','cancelled')`
    ),
    check(
      "po_approver_not_creator",
      sql`${t.approvedBy} IS NULL OR ${t.createdBy} IS NULL OR ${t.approvedBy} <> ${t.createdBy}`
    ),
    check("po_dpp_num_pos", sql`${t.dppNum} > 0`),
    check("po_dpp_den_pos", sql`${t.dppDen} > 0`),
    check("po_tax_rate_range", sql`${t.taxRate} >= 0 AND ${t.taxRate} <= 100`),
    check(
      "po_totals_nonneg",
      sql`${t.subtotal} >= 0 AND ${t.discount} >= 0 AND ${t.dpp} >= 0 AND ${t.tax} >= 0 AND ${t.total} >= 0`
    ),
    index("po_status_date_idx").on(t.status, t.date),
    index("po_supplier_idx").on(t.supplierId),
  ]
);

export const purchaseOrderLines = pgTable(
  "purchase_order_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    poId: uuid("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    unit: text("unit").notNull(),
    qty: numeric("qty", { precision: 18, scale: 4 }).notNull(),
    factor: numeric("factor", { precision: 18, scale: 4 }).notNull(),
    baseQty: numeric("base_qty", { precision: 18, scale: 4 }).notNull(),
    price: bigint("price", { mode: "number" }).notNull(),
    discountPct: numeric("discount_pct", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    amount: bigint("amount", { mode: "number" }).notNull(),
    taxable: boolean("taxable").notNull().default(true),
    receivedBaseQty: numeric("received_base_qty", { precision: 18, scale: 4 })
      .notNull()
      .default("0"),
  },
  (t) => [
    check("po_lines_qty_pos", sql`${t.qty} > 0`),
    check("po_lines_factor_pos", sql`${t.factor} > 0`),
    check("po_lines_base_qty_pos", sql`${t.baseQty} > 0`),
    check("po_lines_received_nonneg", sql`${t.receivedBaseQty} >= 0`),
    check("po_lines_received_lte_base", sql`${t.receivedBaseQty} <= ${t.baseQty}`),
    check("po_lines_price_nonneg", sql`${t.price} >= 0`),
    check(
      "po_lines_discount_range",
      sql`${t.discountPct} >= 0 AND ${t.discountPct} <= 100`
    ),
    check("po_lines_amount_nonneg", sql`${t.amount} >= 0`),
  ]
);
