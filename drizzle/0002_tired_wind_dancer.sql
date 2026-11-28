CREATE TABLE "purchase_order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"po_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"unit" text NOT NULL,
	"qty" numeric(18, 4) NOT NULL,
	"factor" numeric(18, 4) NOT NULL,
	"base_qty" numeric(18, 4) NOT NULL,
	"price" bigint NOT NULL,
	"discount_pct" numeric(5, 2) DEFAULT '0' NOT NULL,
	"amount" bigint NOT NULL,
	"taxable" boolean DEFAULT true NOT NULL,
	"received_base_qty" numeric(18, 4) DEFAULT '0' NOT NULL,
	CONSTRAINT "po_lines_qty_pos" CHECK ("purchase_order_lines"."qty" > 0),
	CONSTRAINT "po_lines_factor_pos" CHECK ("purchase_order_lines"."factor" > 0),
	CONSTRAINT "po_lines_base_qty_pos" CHECK ("purchase_order_lines"."base_qty" > 0),
	CONSTRAINT "po_lines_received_nonneg" CHECK ("purchase_order_lines"."received_base_qty" >= 0),
	CONSTRAINT "po_lines_received_lte_base" CHECK ("purchase_order_lines"."received_base_qty" <= "purchase_order_lines"."base_qty"),
	CONSTRAINT "po_lines_price_nonneg" CHECK ("purchase_order_lines"."price" >= 0),
	CONSTRAINT "po_lines_discount_range" CHECK ("purchase_order_lines"."discount_pct" >= 0 AND "purchase_order_lines"."discount_pct" <= 100),
	CONSTRAINT "po_lines_amount_nonneg" CHECK ("purchase_order_lines"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text,
	"date" date NOT NULL,
	"expected_date" date,
	"supplier_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"submitted_at" timestamp with time zone,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"reject_reason" text,
	"close_reason" text,
	"cancel_reason" text,
	"closed_by" text,
	"closed_at" timestamp with time zone,
	"tax_enabled" boolean DEFAULT true NOT NULL,
	"tax_rate" numeric(5, 2) DEFAULT '12.00' NOT NULL,
	"dpp_num" integer DEFAULT 11 NOT NULL,
	"dpp_den" integer DEFAULT 12 NOT NULL,
	"price_includes_tax" boolean DEFAULT false NOT NULL,
	"subtotal" bigint DEFAULT 0 NOT NULL,
	"discount" bigint DEFAULT 0 NOT NULL,
	"dpp" bigint DEFAULT 0 NOT NULL,
	"tax" bigint DEFAULT 0 NOT NULL,
	"total" bigint DEFAULT 0 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_orders_number_unique" UNIQUE("number"),
	CONSTRAINT "po_status_check" CHECK ("purchase_orders"."status" IN ('draft','pending_approval','open','partial','received','closed','cancelled')),
	CONSTRAINT "po_approver_not_creator" CHECK ("purchase_orders"."approved_by" IS NULL OR "purchase_orders"."created_by" IS NULL OR "purchase_orders"."approved_by" <> "purchase_orders"."created_by"),
	CONSTRAINT "po_dpp_num_pos" CHECK ("purchase_orders"."dpp_num" > 0),
	CONSTRAINT "po_dpp_den_pos" CHECK ("purchase_orders"."dpp_den" > 0),
	CONSTRAINT "po_tax_rate_range" CHECK ("purchase_orders"."tax_rate" >= 0 AND "purchase_orders"."tax_rate" <= 100),
	CONSTRAINT "po_totals_nonneg" CHECK ("purchase_orders"."subtotal" >= 0 AND "purchase_orders"."discount" >= 0 AND "purchase_orders"."dpp" >= 0 AND "purchase_orders"."tax" >= 0 AND "purchase_orders"."total" >= 0)
);
--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "po_status_date_idx" ON "purchase_orders" USING btree ("status","date");--> statement-breakpoint
CREATE INDEX "po_supplier_idx" ON "purchase_orders" USING btree ("supplier_id");--> statement-breakpoint
ALTER TABLE "stock_doc_lines" ADD CONSTRAINT "stock_doc_lines_po_line_id_purchase_order_lines_id_fk" FOREIGN KEY ("po_line_id") REFERENCES "public"."purchase_order_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_docs" ADD CONSTRAINT "stock_docs_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_docs" ADD CONSTRAINT "stock_docs_gr_requires_po" CHECK ("stock_docs"."type" <> 'GR' OR "stock_docs"."po_id" IS NOT NULL);