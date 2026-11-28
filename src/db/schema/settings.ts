import { sql } from "drizzle-orm";
import {
  boolean,
  check,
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

export type BankAccount = {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
};

export const companySettings = pgTable(
  "company_settings",
  {
    id: integer("id").primaryKey().default(1),
    name: text("name").notNull(),
    address: text("address").notNull().default(""),
    npwp: text("npwp"),
    logo: text("logo"),
    phone: text("phone"),
    email: text("email"),
    bankAccounts: jsonb("bank_accounts").$type<BankAccount[]>().notNull().default([]),
    defaultTermDays: integer("default_term_days").notNull().default(30),
    taxEnabled: boolean("tax_enabled").notNull().default(true),
    taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("12.00"),
    dppNum: integer("dpp_num").notNull().default(11),
    dppDen: integer("dpp_den").notNull().default(12),
    priceIncludesTax: boolean("price_includes_tax").notNull().default(false),
    signerName: text("signer_name").notNull().default(""),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("company_settings_singleton", sql`${t.id} = 1`),
    check("company_default_term_nonneg", sql`${t.defaultTermDays} >= 0`),
    check("company_tax_rate_range", sql`${t.taxRate} >= 0 AND ${t.taxRate} <= 100`),
    check("company_dpp_num_pos", sql`${t.dppNum} > 0`),
    check("company_dpp_den_pos", sql`${t.dppDen} > 0`),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_logs_entity_idx").on(t.entity, t.entityId),
    index("audit_logs_created_at_idx").on(t.createdAt),
  ]
);

export const notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  link: text("link"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const docSequences = pgTable(
  "doc_sequences",
  {
    prefix: text("prefix").notNull(),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    lastNo: integer("last_no").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.prefix, t.year, t.month] })]
);
