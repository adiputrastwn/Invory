import { describe, expect, it } from "vitest";
import {
  canCancelDo,
  canDeliverDo,
  canPostDo,
  getDoPrintWatermark,
  isDoUnbilled,
  resolveDoPriceSource,
} from "@/lib/do-status";

describe("Surat Jalan status transitions, guards & pricing helpers (PRD §3.5, AB-3, AB-9)", () => {
  it("hanya mengizinkan posting pada status draft", () => {
    expect(canPostDo({ status: "draft" }).ok).toBe(true);
    expect(canPostDo({ status: "posted" }).ok).toBe(false);
    expect(canPostDo({ status: "delivered" }).ok).toBe(false);
    expect(canPostDo({ status: "cancelled" }).ok).toBe(false);
  });

  it("hanya mengizinkan konfirmasi terkirim pada status posted", () => {
    expect(canDeliverDo({ status: "posted" }).ok).toBe(true);
    expect(canDeliverDo({ status: "draft" }).ok).toBe(false);
    expect(canDeliverDo({ status: "delivered" }).ok).toBe(false);
    expect(canDeliverDo({ status: "cancelled" }).ok).toBe(false);
  });

  it("menolak pembatalan Surat Jalan jika masih draft, sudah batal, atau masuk invoice aktif (AB-3)", () => {
    expect(canCancelDo({ status: "draft" }, false).ok).toBe(false);
    expect(canCancelDo({ status: "cancelled" }, false).ok).toBe(false);
    expect(canCancelDo({ status: "posted" }, false).ok).toBe(true);
    expect(canCancelDo({ status: "delivered" }, false).ok).toBe(true);

    const invoicedAttempt = canCancelDo({ status: "delivered" }, true);
    expect(invoicedAttempt.ok).toBe(false);
    if (!invoicedAttempt.ok) {
      expect(invoicedAttempt.reason).toContain("AB-3");
    }
  });

  it("menentukan status belum ditagih dan watermark cetak", () => {
    expect(isDoUnbilled({ status: "posted" }, false)).toBe(true);
    expect(isDoUnbilled({ status: "delivered" }, false)).toBe(true);
    expect(isDoUnbilled({ status: "delivered" }, true)).toBe(false);
    expect(isDoUnbilled({ status: "draft" }, false)).toBe(false);
    expect(isDoUnbilled({ status: "cancelled" }, false)).toBe(false);

    expect(getDoPrintWatermark("draft")).toBe("DRAFT");
    expect(getDoPrintWatermark("cancelled")).toBe("BATAL");
    expect(getDoPrintWatermark("posted")).toBeNull();
    expect(getDoPrintWatermark("delivered")).toBeNull();
  });

  it("menentukan sumber harga baris SJ (CUSTOMER, DEFAULT, MANUAL)", () => {
    expect(
      resolveDoPriceSource(850000, { price: 850000, source: "CUSTOMER" })
    ).toBe("CUSTOMER");
    expect(
      resolveDoPriceSource(900000, { price: 900000, source: "DEFAULT" })
    ).toBe("DEFAULT");
    expect(
      resolveDoPriceSource(800000, { price: 850000, source: "CUSTOMER" })
    ).toBe("MANUAL");
    expect(resolveDoPriceSource(50000, null)).toBe("MANUAL");
  });
});
