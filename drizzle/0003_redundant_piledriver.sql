CREATE TABLE "delivery_order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"do_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"unit" text NOT NULL,
	"qty" numeric(18, 4) NOT NULL,
	"factor" numeric(18, 4) NOT NULL,
	"base_qty" numeric(18, 4) NOT NULL,
	"price" bigint DEFAULT 0 NOT NULL,
	"price_source" text DEFAULT 'DEFAULT' NOT NULL,
	CONSTRAINT "do_lines_qty_pos" CHECK ("delivery_order_lines"."qty" > 0),
	CONSTRAINT "do_lines_factor_pos" CHECK ("delivery_order_lines"."factor" > 0),
	CONSTRAINT "do_lines_base_qty_pos" CHECK ("delivery_order_lines"."base_qty" > 0),
	CONSTRAINT "do_lines_price_nonneg" CHECK ("delivery_order_lines"."price" >= 0),
	CONSTRAINT "do_lines_price_source_check" CHECK ("delivery_order_lines"."price_source" IN ('CUSTOMER','DEFAULT','MANUAL'))
);
--> statement-breakpoint
CREATE TABLE "delivery_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text,
	"date" date NOT NULL,
	"customer_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"ship_address" text DEFAULT '' NOT NULL,
	"driver" text DEFAULT '' NOT NULL,
	"vehicle" text DEFAULT '' NOT NULL,
	"customer_po_ref" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text,
	"posted_by" text,
	"posted_at" timestamp with time zone,
	"delivered_by" text,
	"delivered_at" timestamp with time zone,
	"received_by" text,
	"cancelled_by" text,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_orders_number_unique" UNIQUE("number"),
	CONSTRAINT "do_status_check" CHECK ("delivery_orders"."status" IN ('draft','posted','delivered','cancelled'))
);
--> statement-breakpoint
ALTER TABLE "delivery_order_lines" ADD CONSTRAINT "delivery_order_lines_do_id_delivery_orders_id_fk" FOREIGN KEY ("do_id") REFERENCES "public"."delivery_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_order_lines" ADD CONSTRAINT "delivery_order_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_posted_by_users_id_fk" FOREIGN KEY ("posted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_delivered_by_users_id_fk" FOREIGN KEY ("delivered_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "do_lines_do_idx" ON "delivery_order_lines" USING btree ("do_id");--> statement-breakpoint
CREATE INDEX "do_status_date_idx" ON "delivery_orders" USING btree ("status","date");--> statement-breakpoint
CREATE INDEX "do_customer_idx" ON "delivery_orders" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "do_warehouse_idx" ON "delivery_orders" USING btree ("warehouse_id");