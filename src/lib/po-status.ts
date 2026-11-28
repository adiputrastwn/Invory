import { toScaledInt } from "./units";

export const PO_STATUSES = [
  "draft",
  "pending_approval",
  "open",
  "partial",
  "received",
  "closed",
  "cancelled",
] as const;

export type PoStatus = (typeof PO_STATUSES)[number];

export const PO_STATUS_LABELS: Record<PoStatus, string> = {
  draft: "Draft",
  pending_approval: "Menunggu Persetujuan",
  open: "Disetujui (Open)",
  partial: "Diterima Sebagian",
  received: "Diterima Penuh",
  closed: "Ditutup",
  cancelled: "Dibatalkan",
};

export const PO_STATUS_VARIANTS: Record<
  PoStatus,
  "secondary" | "warning" | "default" | "success" | "destructive" | "outline"
> = {
  draft: "secondary",
  pending_approval: "warning",
  open: "default",
  partial: "warning",
  received: "success",
  closed: "outline",
  cancelled: "destructive",
};

export function computePoReceiptStatus(
  lines: readonly { baseQty: string | number; receivedBaseQty: string | number }[]
): "open" | "partial" | "received" {
  if (lines.length === 0) return "open";

  let totalReceived = 0n;
  let allFull = true;

  for (const line of lines) {
    const ordered = toScaledInt(line.baseQty);
    const received = toScaledInt(line.receivedBaseQty);
    totalReceived += received;
    if (received < ordered) {
      allFull = false;
    }
  }

  if (totalReceived === 0n) return "open";
  return allFull ? "received" : "partial";
}

export function canApprovePo(
  po: { status: string; createdBy: string | null },
  actorId: string
): { ok: true } | { ok: false; reason: string } {
  if (po.status !== "pending_approval") {
    return {
      ok: false,
      reason: "PO tidak dalam status menunggu persetujuan.",
    };
  }
  if (po.createdBy && po.createdBy === actorId) {
    return {
      ok: false,
      reason: "Pembuat PO tidak boleh menyetujui atau menolak PO-nya sendiri (AB-14).",
    };
  }
  return { ok: true };
}

export function canCancelPo(
  po: { status: string },
  lines: readonly { receivedBaseQty: string | number }[]
): { ok: true } | { ok: false; reason: string } {
  if (po.status !== "open") {
    return {
      ok: false,
      reason:
        "Hanya PO berstatus Disetujui (Open) yang belum memiliki penerimaan yang dapat dibatalkan.",
    };
  }
  const hasReceipts = lines.some((l) => toScaledInt(l.receivedBaseQty) > 0n);
  if (hasReceipts) {
    return {
      ok: false,
      reason:
        "PO yang sudah memiliki penerimaan barang tidak dapat dibatalkan, hanya dapat ditutup manual (AB-12).",
    };
  }
  return { ok: true };
}

export function canClosePo(po: { status: string }): boolean {
  return po.status === "open" || po.status === "partial";
}

export function canReceivePo(po: { status: string }): boolean {
  return po.status === "open" || po.status === "partial";
}

export function getPoPrintWatermark(status: string): "DRAFT" | "BATAL" | null {
  if (status === "cancelled") return "BATAL";
  if (status === "draft" || status === "pending_approval") return "DRAFT";
  return null;
}
