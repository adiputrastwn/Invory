import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { items, suppliers, warehouses } from "./master";
import { purchaseOrderLines, purchaseOrders } from "./purchasing";

export type OpnameCountEntry = {
  unit: string;
  qty: string;
  factor: string;
  baseQty: string;
};

export const stockDocs = pgTable(
  "stock_docs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    type: text("type").notNull(),
    number: text("number").unique(),
    date: date("date").notNull(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    toWarehouseId: uuid("to_warehouse_id").references(() => warehouses.id, {
      onDelete: "restrict",
    }),
    supplierId: uuid("supplier_id").references(() => suppliers.id, {
      onDelete: "restrict",
    }),
    poId: uuid("po_id").references(() => purchaseOrders.id, {
      onDelete: "restrict",
    }),
    status: text("status").notNull().default("draft"),
    reason: text("reason").notNull().default(""),
    note: text("note").notNull().default(""),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    postedBy: text("posted_by").references(() => users.id, { onDelete: "set null" }),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by").references(() => users.id, { onDelete: "set null" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("stock_docs_type_check", sql`${t.type} IN ('GR','IN','TRANSFER','ADJUST')`),
    check("stock_docs_status_check", sql`${t.status} IN ('draft','posted','cancelled')`),
    check(
      "stock_docs_transfer_diff_wh",
      sql`${t.type} <> 'TRANSFER' OR (${t.toWarehouseId} IS NOT NULL AND ${t.toWarehouseId} <> ${t.warehouseId})`
    ),
    check(
      "stock_docs_gr_requires_po",
      sql`${t.type} <> 'GR' OR ${t.poId} IS NOT NULL`
    ),
    index("stock_docs_type_date_idx").on(t.type, t.date),
  ]
);

export const stockDocLines = pgTable(
  "stock_doc_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    docId: uuid("doc_id")
      .notNull()
      .references(() => stockDocs.id, { onDelete: "cascade" }),
    poLineId: uuid("po_line_id").references(() => purchaseOrderLines.id, {
      onDelete: "restrict",
    }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    unit: text("unit").notNull(),
    qty: numeric("qty", { precision: 18, scale: 4 }).notNull(),
    factor: numeric("factor", { precision: 18, scale: 4 }).notNull(),
    baseQty: numeric("base_qty", { precision: 18, scale: 4 }).notNull(),
    cost: bigint("cost", { mode: "number" }).notNull().default(0),
    systemBaseQty: numeric("system_base_qty", { precision: 18, scale: 4 }),
    physicalBaseQty: numeric("physical_base_qty", { precision: 18, scale: 4 }),
    countBreakdown: jsonb("count_breakdown").$type<OpnameCountEntry[]>(),
  },
  (t) => [
    check("stock_doc_lines_factor_pos", sql`${t.factor} > 0`),
    check(
      "stock_doc_lines_physical_nonneg",
      sql`${t.physicalBaseQty} IS NULL OR ${t.physicalBaseQty} >= 0`
    ),
  ]
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    baseQty: numeric("base_qty", { precision: 18, scale: 4 }).notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    movementDate: date("movement_date").notNull().default(sql`CURRENT_DATE`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    index("stock_movements_item_wh_idx").on(t.itemId, t.warehouseId, t.createdAt),
    index("stock_movements_item_wh_date_idx").on(
      t.itemId,
      t.warehouseId,
      t.movementDate,
      t.createdAt
    ),
  ]
);

export const stockBalances = pgTable(
  "stock_balances",
  {
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    qty: numeric("qty", { precision: 18, scale: 4 }).notNull().default("0"),
  },
  (t) => [
    primaryKey({ columns: [t.itemId, t.warehouseId] }),
    check("stock_balances_nonneg", sql`${t.qty} >= 0`),
  ]
);
