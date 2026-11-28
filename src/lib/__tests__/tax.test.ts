import { describe, expect, it } from "vitest";
import { calculateLineAmount, calculateTax, type TaxConfig } from "@/lib/tax";

const baseExcl11_12: TaxConfig = {
  taxEnabled: true,
  taxRate: "12.00",
  dppNum: 11,
  dppDen: 12,
  priceIncludesTax: false,
};

const baseExclFull: TaxConfig = {
  taxEnabled: true,
  taxRate: "11.00",
  dppNum: 1,
  dppDen: 1,
  priceIncludesTax: false,
};

const baseIncl11_12: TaxConfig = {
  taxEnabled: true,
  taxRate: "12.00",
  dppNum: 11,
  dppDen: 12,
  priceIncludesTax: true,
};

const baseInclFull: TaxConfig = {
  taxEnabled: true,
  taxRate: "11.00",
  dppNum: 1,
  dppDen: 1,
  priceIncludesTax: true,
};

describe("calculateTax (PRD §3.6)", () => {
  it("menghitung dengan benar saat PPN nonaktif", () => {
    const res = calculateTax(
      [
        { amount: 1_000_000, taxable: true },
        { amount: 250_000, taxable: false },
      ],
      50_000,
      { ...baseExcl11_12, taxEnabled: false }
    );
    expect(res).toEqual({
      subtotal: 1_250_000,
      discount: 50_000,
      taxableSubtotal: 1_000_000,
      taxableNet: 0,
      dpp: 0,
      tax: 0,
      total: 1_200_000,
    });
  });

  it("cocok dengan contoh Purchase Order di FORMAT-DOKUMEN.md §2 (belum termasuk PPN, DPP 11/12, tarif 12%)", () => {
    const line1 = calculateLineAmount("10", 720_000, "0");
    const line2 = calculateLineAmount("25", 48_000, "5");
    expect(line1).toBe(7_200_000);
    expect(line2).toBe(1_140_000);

    const res = calculateTax(
      [
        { amount: line1, taxable: true },
        { amount: line2, taxable: true },
      ],
      0,
      baseExcl11_12
    );
    expect(res.subtotal).toBe(8_340_000);
    expect(res.dpp).toBe(7_645_000);
    expect(res.tax).toBe(917_400);
    expect(res.total).toBe(9_257_400);
  });

  it("cocok dengan contoh campuran kena & tidak kena PPN di FORMAT-DOKUMEN.md §4 (DPP 11/12, tarif 12%)", () => {
    const res = calculateTax(
      [
        { amount: 1_700_000, taxable: true },
        { amount: 300_000, taxable: true },
        { amount: 50_000, taxable: false },
      ],
      0,
      baseExcl11_12
    );
    expect(res.subtotal).toBe(2_050_000);
    expect(res.dpp).toBe(1_833_333);
    expect(res.tax).toBe(220_000);
    expect(res.total).toBe(2_270_000);
  });

  it("menghitung harga belum termasuk PPN dengan DPP 1/1", () => {
    const res = calculateTax(
      [{ amount: 1_000_000, taxable: true }],
      0,
      baseExclFull
    );
    expect(res.dpp).toBe(1_000_000);
    expect(res.tax).toBe(110_000);
    expect(res.total).toBe(1_110_000);
  });

  it("menghitung harga termasuk PPN dengan DPP 11/12 (tarif 12%)", () => {
    const res = calculateTax(
      [{ amount: 111_000, taxable: true }],
      0,
      baseIncl11_12
    );
    expect(res.dpp).toBe(91_667);
    expect(res.tax).toBe(11_000);
    expect(res.total).toBe(111_000);
  });

  it("menghitung harga termasuk PPN dengan DPP 1/1 (tarif 11%)", () => {
    const res = calculateTax(
      [{ amount: 1_110_000, taxable: true }],
      0,
      baseInclFull
    );
    expect(res.dpp).toBe(1_000_000);
    expect(res.tax).toBe(110_000);
    expect(res.total).toBe(1_110_000);
  });

  it("menghitung diskon total pada barang kena PPN penuh", () => {
    const res = calculateTax(
      [{ amount: 1_200_000, taxable: true }],
      200_000,
      baseExclFull
    );
    expect(res.taxableNet).toBe(1_000_000);
    expect(res.dpp).toBe(1_000_000);
    expect(res.tax).toBe(110_000);
    expect(res.total).toBe(1_110_000);
  });

  it("mengalokasikan diskon total secara proporsional pada campuran kena PPN & bebas PPN", () => {
    // Taxable = 800.000 (80%), Non-taxable = 200.000 (20%), Total Discount = 100.000
    // Porsi diskon kena PPN = 80.000 -> Kena = 720.000
    const res = calculateTax(
      [
        { amount: 800_000, taxable: true },
        { amount: 200_000, taxable: false },
      ],
      100_000,
      baseExcl11_12
    );
    expect(res.taxableNet).toBe(720_000);
    expect(res.dpp).toBe(660_000);
    expect(res.tax).toBe(79_200);
    expect(res.total).toBe(979_200);
  });

  it("menghitung harga termasuk PPN dengan campuran kena & tidak kena PPN serta diskon total", () => {
    // 1.110.000 taxable + 110.000 non-taxable = 1.220.000; discount 0 -> total stays 1.220.000
    const res = calculateTax(
      [
        { amount: 1_110_000, taxable: true },
        { amount: 110_000, taxable: false },
      ],
      0,
      baseInclFull
    );
    expect(res.dpp).toBe(1_000_000);
    expect(res.tax).toBe(110_000);
    expect(res.total).toBe(1_220_000);
  });

  it("menghindari galat float pada angka pecahan diskon baris", () => {
    // qty 1.5 * 333333 * (100 - 10)% = 449999.55 -> half-up 450000
    expect(calculateLineAmount("1.5", 333_333, "10")).toBe(450_000);
  });
});
