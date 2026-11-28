import { describe, expect, it } from "vitest";
import {
  computeOpnameLine,
  computeStockCardRunningBalances,
  formatMovementSourceLabel,
  getStockDocHref,
  subtractBaseQuantities,
  sumBaseQuantities,
} from "@/lib/stock-calc";

describe("stock-calc exact math & opname/card helpers", () => {
  it("menjumlahkan dan mengurangkan qty desimal presisi tanpa float drift", () => {
    expect(sumBaseQuantities(["0.1", "0.2", "1.7"])).toBe("2");
    expect(subtractBaseQuantities("10.5", "10.75")).toBe("-0.25");
  });

  it("menghitung selisih opname multi-satuan (PRD User Story #8)", () => {
    const res = computeOpnameLine(
      [
        { unit: "karton", qty: "1", factor: "144" },
        { unit: "dus", qty: "0", factor: "12" },
        { unit: "pcs", qty: "2", factor: "1" },
      ],
      "150"
    );
    expect(res.physicalBaseQty).toBe("146");
    expect(res.systemBaseQty).toBe("150");
    expect(res.diffBaseQty).toBe("-4");
    expect(res.breakdown).toEqual([
      { unit: "karton", qty: "1", factor: "144", baseQty: "144" },
      { unit: "dus", qty: "0", factor: "12", baseQty: "0" },
      { unit: "pcs", qty: "2", factor: "1", baseQty: "2" },
    ]);
  });

  it("menghitung selisih opname positif dengan angka pecahan", () => {
    const res = computeOpnameLine(
      [
        { unit: "roll", qty: "2", factor: "10.5" },
        { unit: "meter", qty: "1.25", factor: "1" },
      ],
      "20"
    );
    expect(res.physicalBaseQty).toBe("22.25");
    expect(res.diffBaseQty).toBe("2.25");
  });

  it("menghitung saldo berjalan kartu stok beserta total masuk & keluar", () => {
    const card = computeStockCardRunningBalances("50", [
      { id: "1", baseQty: "144" },
      { id: "2", baseQty: "-12" },
      { id: "3", baseQty: "-2.5" },
      { id: "4", baseQty: "0" },
    ]);

    expect(card.rows.map((r) => r.runningBalance)).toEqual([
      "194",
      "182",
      "179.5",
      "179.5",
    ]);
    expect(card.rows[0].inQty).toBe("144");
    expect(card.rows[0].outQty).toBeNull();
    expect(card.rows[1].inQty).toBeNull();
    expect(card.rows[1].outQty).toBe("12");
    expect(card.totalIn).toBe("144");
    expect(card.totalOut).toBe("14.5");
    expect(card.closingBalance).toBe("179.5");
  });

  it("memetakan label dan tautan dokumen pergerakan stok", () => {
    expect(formatMovementSourceLabel("TRANSFER", "-24")).toBe("Transfer Keluar");
    expect(formatMovementSourceLabel("TRANSFER", "24")).toBe("Transfer Masuk");
    expect(formatMovementSourceLabel("IN_CANCEL", "-10")).toBe("Batal Barang Masuk");
    expect(formatMovementSourceLabel("GR_CANCEL", "-12")).toBe("Batal Penerimaan Barang");
    expect(formatMovementSourceLabel("DO", "-144")).toBe("Surat Jalan");
    expect(formatMovementSourceLabel("DO_CANCEL", "144")).toBe("Batal Surat Jalan");
    expect(getStockDocHref("IN", "abc")).toBe("/gudang/barang-masuk/abc");
    expect(getStockDocHref("GR", "gr1")).toBe("/pembelian/penerimaan/gr1");
    expect(getStockDocHref("GR_CANCEL", "gr1")).toBe("/pembelian/penerimaan/gr1");
    expect(getStockDocHref("DO", "do1")).toBe("/penjualan/surat-jalan/do1");
    expect(getStockDocHref("DO_CANCEL", "do1")).toBe("/penjualan/surat-jalan/do1");
    expect(getStockDocHref("TRANSFER", "xyz")).toBe("/gudang/transfer/xyz");
    expect(getStockDocHref("ADJUST", "123")).toBe("/gudang/opname/123");
  });
});
