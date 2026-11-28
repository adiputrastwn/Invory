ALTER TABLE "stock_doc_lines" ADD COLUMN "system_base_qty" numeric(18, 4);--> statement-breakpoint
ALTER TABLE "stock_doc_lines" ADD COLUMN "physical_base_qty" numeric(18, 4);--> statement-breakpoint
ALTER TABLE "stock_doc_lines" ADD COLUMN "count_breakdown" jsonb;--> statement-breakpoint
ALTER TABLE "stock_docs" ADD COLUMN "posted_by" text;--> statement-breakpoint
ALTER TABLE "stock_docs" ADD COLUMN "posted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "stock_docs" ADD COLUMN "cancelled_by" text;--> statement-breakpoint
ALTER TABLE "stock_docs" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "stock_docs" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "movement_date" date DEFAULT CURRENT_DATE NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_docs" ADD CONSTRAINT "stock_docs_posted_by_users_id_fk" FOREIGN KEY ("posted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_docs" ADD CONSTRAINT "stock_docs_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_docs_type_date_idx" ON "stock_docs" USING btree ("type","date");--> statement-breakpoint
CREATE INDEX "stock_movements_item_wh_date_idx" ON "stock_movements" USING btree ("item_id","warehouse_id","movement_date","created_at");--> statement-breakpoint
ALTER TABLE "stock_doc_lines" ADD CONSTRAINT "stock_doc_lines_physical_nonneg" CHECK ("stock_doc_lines"."physical_base_qty" IS NULL OR "stock_doc_lines"."physical_base_qty" >= 0);--> statement-breakpoint
ALTER TABLE "stock_docs" ADD CONSTRAINT "stock_docs_transfer_diff_wh" CHECK ("stock_docs"."type" <> 'TRANSFER' OR ("stock_docs"."to_warehouse_id" IS NOT NULL AND "stock_docs"."to_warehouse_id" <> "stock_docs"."warehouse_id"));