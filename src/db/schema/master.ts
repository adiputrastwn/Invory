import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const items = pgTable(
  "items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sku: text("sku").notNull().unique(),
    name: text("name").notNull(),
    category: text("category").notNull().default(""),
    baseUnit: text("base_unit").notNull(),
    minStock: numeric("min_stock", { precision: 18, scale: 4 }).notNull().default("0"),
    taxable: boolean("taxable").notNull().default(true),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("items_min_stock_nonneg", sql`${t.minStock} >= 0`)]
);

export const itemUnits = pgTable(
  "item_units",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    unit: text("unit").notNull(),
    factor: numeric("factor", { precision: 18, scale: 4 }).notNull(),
    sellPrice: bigint("sell_price", { mode: "number" }).notNull().default(0),
    lastBuyPrice: bigint("last_buy_price", { mode: "number" }).notNull().default(0),
    isBase: boolean("is_base").notNull().default(false),
  },
  (t) => [
    check("item_units_factor_pos", sql`${t.factor} > 0`),
    check("item_units_sell_price_nonneg", sql`${t.sellPrice} >= 0`),
    check("item_units_buy_price_nonneg", sql`${t.lastBuyPrice} >= 0`),
    check("item_units_base_factor_one", sql`NOT ${t.isBase} OR ${t.factor} = 1`),
    unique("item_units_item_unit_uniq").on(t.itemId, t.unit),
  ]
);

export const warehouses = pgTable("warehouses", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    shipAddress: text("ship_address").notNull().default(""),
    billAddress: text("bill_address").notNull().default(""),
    npwp: text("npwp"),
    termDays: integer("term_days").notNull().default(30),
    contactName: text("contact_name").notNull().default(""),
    contactPhone: text("contact_phone").notNull().default(""),
    contactEmail: text("contact_email").notNull().default(""),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("customers_term_nonneg", sql`${t.termDays} >= 0`)]
);

export const customerPrices = pgTable(
  "customer_prices",
  {
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    unit: text("unit").notNull(),
    price: bigint("price", { mode: "number" }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.customerId, t.itemId, t.unit] }),
    check("customer_prices_nonneg", sql`${t.price} >= 0`),
    foreignKey({
      columns: [t.itemId, t.unit],
      foreignColumns: [itemUnits.itemId, itemUnits.unit],
      name: "customer_prices_item_unit_fk",
    })
      .onUpdate("cascade")
      .onDelete("restrict"),
  ]
);

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    address: text("address").notNull().default(""),
    npwp: text("npwp"),
    termDays: integer("term_days").notNull().default(30),
    contactName: text("contact_name").notNull().default(""),
    contactPhone: text("contact_phone").notNull().default(""),
    contactEmail: text("contact_email").notNull().default(""),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("suppliers_term_nonneg", sql`${t.termDays} >= 0`)]
);
