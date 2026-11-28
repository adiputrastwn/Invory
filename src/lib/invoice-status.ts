export const INVOICE_STATUSES = [
  "draft",
  "unpaid",
  "partial",
  "paid",
  "cancelled",
] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: "Draft",
  unpaid: "Belum Lunas",
  partial: "Dibayar Sebagian",
  paid: "Lunas",
  cancelled: "Dibatalkan",
};

export const INVOICE_STATUS_VARIANTS: Record<
  InvoiceStatus,
  "secondary" | "warning" | "default" | "success" | "destructive"
> = {
  draft: "secondary",
  unpaid: "warning",
  partial: "default",
  paid: "success",
  cancelled: "destructive",
};

export const PAYMENT_METHODS = ["transfer", "tunai", "giro"] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  transfer: "Transfer Bank",
  tunai: "Tunai",
  giro: "Giro / Cek",
};

export function computeDueDate(invoiceDateIso: string, termDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDateIso.trim())) {
    throw new Error(`Tanggal invoice tidak valid: ${invoiceDateIso}`);
  }
  const [y, m, d] = invoiceDateIso.trim().split("-").map(Number);
  const days = Math.max(0, Math.trunc(termDays));
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isInvoiceOverdue(
  inv: { status: string; dueDate: string },
  todayIso: string
): boolean {
  return (
    (inv.status === "unpaid" || inv.status === "partial") &&
    inv.dueDate < todayIso
  );
}

export function computeInvoicePaymentStatus(
  total: number,
  paidAmount: number
): "unpaid" | "partial" | "paid" {
  if (total <= 0 || paidAmount >= total) return "paid";
  if (paidAmount > 0) return "partial";
  return "unpaid";
}

export function canPostInvoice(inv: {
  status: string;
}): { ok: true } | { ok: false; reason: string } {
  if (inv.status !== "draft") {
    return {
      ok: false,
      reason: "Hanya Invoice berstatus Draft yang dapat diposting.",
    };
  }
  return { ok: true };
}

export function canCancelInvoice(inv: {
  status: string;
  paidAmount: number;
}): { ok: true } | { ok: false; reason: string } {
  if (inv.paidAmount > 0 || inv.status === "partial" || inv.status === "paid") {
    return {
      ok: false,
      reason:
        "Invoice yang sudah memiliki pembayaran tidak dapat dibatalkan (AB-4).",
    };
  }
  if (inv.status !== "unpaid") {
    return {
      ok: false,
      reason:
        "Hanya Invoice berstatus Belum Lunas dan belum dibayar yang dapat dibatalkan.",
    };
  }
  return { ok: true };
}

export function canRecordPayment(
  inv: { status: string; total: number; paidAmount: number },
  amount: number
): { ok: true } | { ok: false; reason: string } {
  if (inv.status !== "unpaid" && inv.status !== "partial") {
    return {
      ok: false,
      reason:
        "Pembayaran hanya dapat dicatat untuk Invoice berstatus Belum Lunas atau Dibayar Sebagian.",
    };
  }
  if (!Number.isInteger(amount) || amount <= 0) {
    return { ok: false, reason: "Nominal pembayaran harus lebih dari 0 rupiah." };
  }
  const remaining = inv.total - inv.paidAmount;
  if (amount > remaining) {
    return {
      ok: false,
      reason: `Nominal pembayaran melebihi sisa tagihan (AB-5: sisa Rp ${new Intl.NumberFormat("id-ID").format(Math.max(0, remaining))}).`,
    };
  }
  return { ok: true };
}

export function getInvoicePrintWatermark(
  status: string
): "DRAFT" | "BATAL" | null {
  if (status === "draft") return "DRAFT";
  if (status === "cancelled") return "BATAL";
  return null;
}
