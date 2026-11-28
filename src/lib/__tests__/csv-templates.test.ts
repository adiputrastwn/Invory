import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import {
  customerPriceCsvRowSchema,
  itemCsvRowSchema,
  openingStockCsvRowSchema,
  parseCsvBoolean,
} from "@/lib/validations/csv";

const TEMPLATES_DIR = path.resolve(process.cwd(), "docs/templates");

describe("Template CSV Go-Live (docs/templates/*)", () => {
  it("impor-barang-satuan.csv valid dan konsisten dengan schema impor", () => {
    const raw = fs.readFileSync(
      path.join(TEMPLATES_DIR, "impor-barang-satuan.csv"),
      "utf-8"
    );
    const parsed = parseCsv(raw);
    expect(parsed.headers).toEqual([
      "sku",
      "name",
      "category",
      "base_unit",
      "min_stock",
      "taxable",
      "unit",
      "factor",
      "sell_price",
      "last_buy_price",
    ]);
    expect(parsed.rows.length).toBeGreaterThanOrEqual(3);

    const unitsBySku = new Map<string, Set<string>>();
    for (const row of parsed.rows) {
      const taxableBool = parseCsvBoolean(row.taxable ?? "");
      expect(taxableBool).not.toBeNull();
      const validated = itemCsvRowSchema.parse({
        ...row,
        taxable: taxableBool,
      });
      const units = unitsBySku.get(validated.sku) ?? new Set<string>();
      units.add(validated.unit);
      unitsBySku.set(validated.sku, units);
    }

    // Saldo awal CSV harus cocok skemanya dan referensinya valid ke master barang
    const stockRaw = fs.readFileSync(
      path.join(TEMPLATES_DIR, "impor-saldo-awal.csv"),
      "utf-8"
    );
    const stockParsed = parseCsv(stockRaw);
    expect(stockParsed.headers).toEqual([
      "warehouse_code",
      "sku",
      "unit",
      "qty",
      "cost",
      "date",
    ]);
    expect(stockParsed.rows.length).toBeGreaterThanOrEqual(1);
    for (const row of stockParsed.rows) {
      const validated = openingStockCsvRowSchema.parse(row);
      const skuUnits = unitsBySku.get(validated.sku);
      expect(skuUnits, `SKU ${validated.sku} harus ada di template barang`).toBeDefined();
      expect(skuUnits?.has(validated.unit)).toBe(true);
    }

    // Harga khusus CSV harus cocok skemanya dan referensinya valid ke master barang
    const priceRaw = fs.readFileSync(
      path.join(TEMPLATES_DIR, "impor-harga-khusus.csv"),
      "utf-8"
    );
    const priceParsed = parseCsv(priceRaw);
    expect(priceParsed.headers).toEqual([
      "customer_code",
      "sku",
      "unit",
      "price",
    ]);
    expect(priceParsed.rows.length).toBeGreaterThanOrEqual(1);
    for (const row of priceParsed.rows) {
      const validated = customerPriceCsvRowSchema.parse(row);
      const skuUnits = unitsBySku.get(validated.sku);
      expect(skuUnits, `SKU ${validated.sku} harus ada di template barang`).toBeDefined();
      expect(skuUnits?.has(validated.unit)).toBe(true);
    }
  });
});
