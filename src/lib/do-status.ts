export const DO_STATUSES = [
  "draft",
  "posted",
  "delivered",
  "cancelled",
] as const;

export type DoStatus = (typeof DO_STATUSES)[number];

export const DO_STATUS_LABELS: Record<DoStatus, string> = {
  draft: "Draft",
  posted: "Diposting",
  delivered: "Terkirim",
  cancelled: "Dibatalkan",
};

export const DO_STATUS_VARIANTS: Record<
  DoStatus,
  "secondary" | "default" | "success" | "destructive"
> = {
  draft: "secondary",
  posted: "default",
  delivered: "success",
  cancelled: "destructive",
};

export const DO_PRICE_SOURCES = ["CUSTOMER", "DEFAULT", "MANUAL"] as const;

export type DoPriceSource = (typeof DO_PRICE_SOURCES)[number];

export const DO_PRICE_SOURCE_LABELS: Record<DoPriceSource, string> = {
  CUSTOMER: "Harga Khusus",
  DEFAULT: "Harga Standar",
  MANUAL: "Manual",
};

export const DO_PRINT_COPIES = [
  { index: 1, label: "Lembar 1 – Pelanggan" },
  { index: 2, label: "Lembar 2 – Kembali ke Admin (bukti terima)" },
  { index: 3, label: "Lembar 3 – Gudang" },
] as const;

export function canPostDo(doc: {
  status: string;
}): { ok: true } | { ok: false; reason: string } {
  if (doc.status !== "draft") {
    return {
      ok: false,
      reason: "Hanya Surat Jalan berstatus Draft yang dapat diposting.",
    };
  }
  return { ok: true };
}

export function canDeliverDo(doc: {
  status: string;
}): { ok: true } | { ok: false; reason: string } {
  if (doc.status !== "posted") {
    return {
      ok: false,
      reason:
        "Hanya Surat Jalan berstatus Diposting yang dapat dikonfirmasi terkirim.",
    };
  }
  return { ok: true };
}

export function canCancelDo(
  doc: { status: string },
  hasActiveInvoice: boolean
): { ok: true } | { ok: false; reason: string } {
  if (doc.status !== "posted" && doc.status !== "delivered") {
    return {
      ok: false,
      reason:
        "Hanya Surat Jalan berstatus Diposting atau Terkirim yang dapat dibatalkan.",
    };
  }
  if (hasActiveInvoice) {
    return {
      ok: false,
      reason:
        "Surat Jalan sudah masuk ke invoice aktif dan tidak dapat dibatalkan (AB-3). Batalkan invoice terkait terlebih dahulu.",
    };
  }
  return { ok: true };
}

export function isDoUnbilled(
  doc: { status: string },
  hasActiveInvoice: boolean
): boolean {
  return (doc.status === "posted" || doc.status === "delivered") && !hasActiveInvoice;
}

export function getDoPrintWatermark(status: string): "DRAFT" | "BATAL" | null {
  if (status === "draft") return "DRAFT";
  if (status === "cancelled") return "BATAL";
  return null;
}

export function resolveDoPriceSource(
  inputPrice: number,
  resolvedDefault: { price: number; source: "CUSTOMER" | "DEFAULT" } | null
): DoPriceSource {
  if (!resolvedDefault) return "MANUAL";
  return inputPrice === resolvedDefault.price ? resolvedDefault.source : "MANUAL";
}
