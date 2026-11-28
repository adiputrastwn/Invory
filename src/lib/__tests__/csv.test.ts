import { describe, expect, it } from "vitest";
import { generateCsv, parseCsv } from "@/lib/csv";

describe("CSV parser & generator", () => {
  it("mendukung pemisah koma, UTF-8 BOM, kutip dengan koma, dan tanda kutip ganda", () => {
    const raw =
      '\uFEFFsku,name,note\r\nBRG-001,"Sabun Cair, 500ml","Ukuran ""Besar"""\r\nBRG-002,Tisu Gulung,Normal\r\n\r\n';
    const parsed = parseCsv(raw);
    expect(parsed.delimiter).toBe(",");
    expect(parsed.headers).toEqual(["sku", "name", "note"]);
    expect(parsed.rows).toEqual([
      { sku: "BRG-001", name: "Sabun Cair, 500ml", note: 'Ukuran "Besar"' },
      { sku: "BRG-002", name: "Tisu Gulung", note: "Normal" },
    ]);
  });

  it("mendukung pemisah titik koma (;) dari Excel regional Indonesia", () => {
    const raw = "customer_code;sku;unit;price\nPLG-01;BRG-001;karton;850000\n";
    const parsed = parseCsv(raw);
    expect(parsed.delimiter).toBe(";");
    expect(parsed.rows).toEqual([
      { customer_code: "PLG-01", sku: "BRG-001", unit: "karton", price: "850000" },
    ]);
  });

  it("melakukan round-trip generateCsv -> parseCsv dengan bersih", () => {
    const csv = generateCsv(
      ["sku", "name", "price"],
      [["BRG-01", "Barang, Spesial", 125000]]
    );
    const parsed = parseCsv(csv);
    expect(parsed.rows).toEqual([
      { sku: "BRG-01", name: "Barang, Spesial", price: "125000" },
    ]);
  });
});
