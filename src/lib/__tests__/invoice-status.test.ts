import { describe, expect, it } from "vitest";
import {
  canCancelInvoice,
  canPostInvoice,
  canRecordPayment,
  computeDueDate,
  computeInvoicePaymentStatus,
  getInvoicePrintWatermark,
  isInvoiceOverdue,
} from "@/lib/invoice-status";

describe("Invoice & Pembayaran helpers (PRD §3.7–3.8, AB-4, AB-5, AB-7)", () => {
  it("menghitung jatuh tempo dari tanggal invoice + termin pelanggan (AB-7)", () => {
    expect(computeDueDate("2026-11-28", 30)).toBe("2026-12-28");
    expect(computeDueDate("2026-01-15", 0)).toBe("2026-01-15");
    expect(computeDueDate("2026-02-20", 14)).toBe("2026-03-06");
  });

  it("mendeteksi status jatuh tempo (overdue) secara dinamis", () => {
    expect(
      isInvoiceOverdue({ status: "unpaid", dueDate: "2026-11-27" }, "2026-11-28")
    ).toBe(true);
    expect(
      isInvoiceOverdue({ status: "partial", dueDate: "2026-11-27" }, "2026-11-28")
    ).toBe(true);
    expect(
      isInvoiceOverdue({ status: "unpaid", dueDate: "2026-11-28" }, "2026-11-28")
    ).toBe(false);
    expect(
      isInvoiceOverdue({ status: "paid", dueDate: "2026-11-01" }, "2026-11-28")
    ).toBe(false);
  });

  it("menentukan status invoice dari total dan jumlah terbayar", () => {
    expect(computeInvoicePaymentStatus(1000000, 0)).toBe("unpaid");
    expect(computeInvoicePaymentStatus(1000000, 400000)).toBe("partial");
    expect(computeInvoicePaymentStatus(1000000, 1000000)).toBe("paid");
    expect(computeInvoicePaymentStatus(0, 0)).toBe("paid");
  });

  it("menolak pembatalan invoice yang sudah memiliki pembayaran (AB-4)", () => {
    expect(canPostInvoice({ status: "draft" }).ok).toBe(true);
    expect(canPostInvoice({ status: "unpaid" }).ok).toBe(false);

    expect(canCancelInvoice({ status: "unpaid", paidAmount: 0 }).ok).toBe(true);
    expect(canCancelInvoice({ status: "draft", paidAmount: 0 }).ok).toBe(false);
    const partialCancel = canCancelInvoice({ status: "partial", paidAmount: 500000 });
    expect(partialCancel.ok).toBe(false);
    const paidCancel = canCancelInvoice({ status: "paid", paidAmount: 1000000 });
    expect(paidCancel.ok).toBe(false);
  });

  it("menolak pembayaran melebihi sisa tagihan (AB-5) & watermark cetak", () => {
    expect(
      canRecordPayment({ status: "unpaid", total: 1000000, paidAmount: 0 }, 400000).ok
    ).toBe(true);
    expect(
      canRecordPayment({ status: "partial", total: 1000000, paidAmount: 400000 }, 600000).ok
    ).toBe(true);

    const overPay = canRecordPayment(
      { status: "partial", total: 1000000, paidAmount: 400000 },
      600001
    );
    expect(overPay.ok).toBe(false);
    if (!overPay.ok) {
      expect(overPay.reason).toContain("AB-5");
    }

    expect(getInvoicePrintWatermark("draft")).toBe("DRAFT");
    expect(getInvoicePrintWatermark("cancelled")).toBe("BATAL");
    expect(getInvoicePrintWatermark("unpaid")).toBeNull();
    expect(getInvoicePrintWatermark("paid")).toBeNull();
  });
});
