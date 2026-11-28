import { describe, expect, it } from "vitest";
import {
  aggregateArAgingByCustomer,
  diffCalendarDays,
  getArAgingBucket,
  getMonthDateRange,
} from "@/lib/report-calc";

describe("Laporan calculations & AR Aging helpers (PRD §3.9, R-4, R-7)", () => {
  it("menghitung selisih hari kalender dan seluruh bucket umur piutang beserta batasnya", () => {
    expect(diffCalendarDays("2026-11-01", "2026-11-28")).toBe(27);
    expect(diffCalendarDays("2026-12-05", "2026-11-28")).toBe(-7);

    expect(getArAgingBucket("2026-11-28", "2026-11-28")).toEqual({
      daysOverdue: 0,
      bucket: "current",
      label: "Belum Jatuh Tempo",
    });
    expect(getArAgingBucket("2026-11-27", "2026-11-28").bucket).toBe("d1_30");
    expect(getArAgingBucket("2026-10-29", "2026-11-28").bucket).toBe("d1_30"); // 30 days
    expect(getArAgingBucket("2026-10-28", "2026-11-28").bucket).toBe("d31_60"); // 31 days
    expect(getArAgingBucket("2026-09-29", "2026-11-28").bucket).toBe("d31_60"); // 60 days
    expect(getArAgingBucket("2026-09-28", "2026-11-28").bucket).toBe("d61_90"); // 61 days
    expect(getArAgingBucket("2026-08-30", "2026-11-28").bucket).toBe("d61_90"); // 90 days
    expect(getArAgingBucket("2026-08-29", "2026-11-28").bucket).toBe("d90_plus"); // 91 days
  });

  it("menghitung rentang tanggal bulan termasuk tahun kabisat & non-kabisat", () => {
    expect(getMonthDateRange("2024-02")).toEqual({
      month: "2024-02",
      from: "2024-02-01",
      to: "2024-02-29",
    });
    expect(getMonthDateRange("2026-02")).toEqual({
      month: "2026-02",
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(getMonthDateRange("2026-04")).toEqual({
      month: "2026-04",
      from: "2026-04-01",
      to: "2026-04-30",
    });
    expect(getMonthDateRange("2026-12")).toEqual({
      month: "2026-12",
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  it("mengagregasi piutang per pelanggan dengan total identik dengan jumlah seluruh bucket", () => {
    const res = aggregateArAgingByCustomer([
      {
        customerId: "c1",
        customerCode: "C-001",
        customerName: "Toko A",
        bucket: "current",
        remaining: 1_000_000,
      },
      {
        customerId: "c1",
        customerCode: "C-001",
        customerName: "Toko A",
        bucket: "d1_30",
        remaining: 1_400_000,
      },
      {
        customerId: "c2",
        customerCode: "C-002",
        customerName: "Toko B",
        bucket: "d90_plus",
        remaining: 500_000,
      },
      {
        customerId: "c3",
        customerCode: "C-003",
        customerName: "Toko C",
        bucket: "d61_90",
        remaining: 3_000_000,
      },
    ]);

    expect(res.customerRows.map((c) => c.customerId)).toEqual(["c3", "c1", "c2"]);
    expect(res.totals).toEqual({
      invoiceCount: 4,
      current: 1_000_000,
      d1_30: 1_400_000,
      d31_60: 0,
      d61_90: 3_000_000,
      d90_plus: 500_000,
      totalReceivable: 5_900_000,
    });
    expect(
      res.totals.current +
        res.totals.d1_30 +
        res.totals.d31_60 +
        res.totals.d61_90 +
        res.totals.d90_plus
    ).toBe(res.totals.totalReceivable);
  });
});
