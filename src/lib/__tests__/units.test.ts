import { describe, expect, it } from "vitest";
import { formatMultiUnitBreakdown, toBaseQty } from "@/lib/units";

describe("Multi-unit conversion & breakdown (PRD §3.2)", () => {
  it("mengonversi qty ke satuan dasar secara presisi tanpa float drift", () => {
    expect(toBaseQty("2", "144")).toBe("288");
    expect(toBaseQty("1.25", "12")).toBe("15");
    expect(toBaseQty("0.3333", "3")).toBe("0.9999");
    expect(toBaseQty("0.1", "0.2")).toBe("0.02");
  });

  it("memformat rincian multi-satuan seperti contoh PRD §3.2 (150 pcs) termasuk nilai negatif", () => {
    const units = [
      { unit: "pcs", factor: "1" },
      { unit: "dus", factor: "12" },
      { unit: "karton", factor: "144" },
    ];
    expect(formatMultiUnitBreakdown("150", units)).toBe("1 karton 0 dus 6 pcs");
    expect(formatMultiUnitBreakdown("-150", units)).toBe("-1 karton 0 dus 6 pcs");
    expect(formatMultiUnitBreakdown("20", units)).toBe("1 dus 8 pcs");
    expect(formatMultiUnitBreakdown("5", units)).toBe("5 pcs");
    expect(formatMultiUnitBreakdown("0", units)).toBe("0 pcs");
  });
});
