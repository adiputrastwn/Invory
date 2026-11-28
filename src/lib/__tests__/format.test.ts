import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatQty,
  formatRupiah,
} from "@/lib/format";

describe("Indonesian & Asia/Jakarta formatting (NF-7, NF-8)", () => {
  it("memformat angka dan rupiah dengan pemisah ribuan titik", () => {
    expect(formatNumber(1234567)).toBe("1.234.567");
    expect(formatRupiah(9257400)).toBe("Rp 9.257.400");
  });

  it("memformat qty dengan menghilangkan nol desimal di belakang", () => {
    expect(formatQty("10.0000")).toBe("10");
    expect(formatQty("1.2500")).toBe("1,25");
    expect(formatQty("1234.5")).toBe("1.234,5");
  });

  it("memformat tanggal dan jam dalam zona Asia/Jakarta", () => {
    // 2026-11-28T18:00:00Z = 2026-11-29 01:00 WIB (Asia/Jakarta, UTC+7)
    const utcTimestamp = new Date("2026-11-28T18:00:00.000Z");
    expect(formatDate(utcTimestamp)).toBe("29/11/2026");
    expect(formatDateTime(utcTimestamp)).toBe("29/11/2026 01:00");
    expect(formatDate("2026-11-28")).toBe("28/11/2026");
  });
});
