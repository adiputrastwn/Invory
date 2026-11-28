CREATE TABLE "invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"do_line_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"item_id" uuid,
	"unit" text NOT NULL,
	"description" text NOT NULL,
	"qty" numeric(18, 4) NOT NULL,
	"price" bigint DEFAULT 0 NOT NULL,
	"discount_pct" numeric(5, 2) DEFAULT '0' NOT NULL,
	"amount" bigint DEFAULT 0 NOT NULL,
	"taxable" boolean DEFAULT true NOT NULL,
	CONSTRAINT "inv_lines_qty_pos" CHECK ("invoice_lines"."qty" > 0),
	CONSTRAINT "inv_lines_price_nonneg" CHECK ("invoice_lines"."price" >= 0),
	CONSTRAINT "inv_lines_discount_range" CHECK ("invoice_lines"."discount_pct" >= 0 AND "invoice_lines"."discount_pct" <= 100),
	CONSTRAINT "inv_lines_amount_nonneg" CHECK ("invoice_lines"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text,
	"date" date NOT NULL,
	"due_date" date NOT NULL,
	"customer_id" uuid NOT NULL,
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
	"paid_amount" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text,
	"posted_by" text,
	"posted_at" timestamp with time zone,
	"cancelled_by" text,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_number_unique" UNIQUE("number"),
	CONSTRAINT "inv_status_check" CHECK ("invoices"."status" IN ('draft','unpaid','partial','paid','cancelled')),
	CONSTRAINT "inv_dpp_num_pos" CHECK ("invoices"."dpp_num" > 0),
	CONSTRAINT "inv_dpp_den_pos" CHECK ("invoices"."dpp_den" > 0),
	CONSTRAINT "inv_tax_rate_range" CHECK ("invoices"."tax_rate" >= 0 AND "invoices"."tax_rate" <= 100),
	CONSTRAINT "inv_totals_nonneg" CHECK ("invoices"."subtotal" >= 0 AND "invoices"."discount" >= 0 AND "invoices"."dpp" >= 0 AND "invoices"."tax" >= 0 AND "invoices"."total" >= 0),
	CONSTRAINT "inv_paid_bounds" CHECK ("invoices"."paid_amount" >= 0 AND "invoices"."paid_amount" <= "invoices"."total")
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"number" text NOT NULL,
	"date" date NOT NULL,
	"amount" bigint NOT NULL,
	"method" text NOT NULL,
	"reference" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_number_unique" UNIQUE("number"),
	CONSTRAINT "payments_amount_pos" CHECK ("payments"."amount" > 0),
	CONSTRAINT "payments_method_check" CHECK ("payments"."method" IN ('transfer','tunai','giro'))
);
--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_do_line_id_delivery_order_lines_id_fk" FOREIGN KEY ("do_line_id") REFERENCES "public"."delivery_order_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_posted_by_users_id_fk" FOREIGN KEY ("posted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inv_lines_active_do_line_uniq" ON "invoice_lines" USING btree ("do_line_id") WHERE "invoice_lines"."do_line_id" IS NOT NULL AND "invoice_lines"."is_active" = true;--> statement-breakpoint
CREATE INDEX "inv_lines_invoice_idx" ON "invoice_lines" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "inv_lines_do_line_idx" ON "invoice_lines" USING btree ("do_line_id");--> statement-breakpoint
CREATE INDEX "inv_status_date_idx" ON "invoices" USING btree ("status","date");--> statement-breakpoint
CREATE INDEX "inv_customer_idx" ON "invoices" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "inv_due_date_idx" ON "invoices" USING btree ("due_date");--> statement-breakpoint
CREATE INDEX "payments_invoice_idx" ON "payments" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "payments_date_idx" ON "payments" USING btree ("date");