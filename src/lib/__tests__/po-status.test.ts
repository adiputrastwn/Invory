import { describe, expect, it } from "vitest";
import {
  canApprovePo,
  canCancelPo,
  canClosePo,
  canReceivePo,
  computePoReceiptStatus,
  getPoPrintWatermark,
} from "@/lib/po-status";

describe("Purchase Order status transitions & guards (PRD §3.3, AB-11–AB-14)", () => {
  it("menghitung status penerimaan PO (open / partial / received)", () => {
    expect(
      computePoReceiptStatus([
        { baseQty: "144", receivedBaseQty: "0" },
        { baseQty: "24", receivedBaseQty: "0" },
      ])
    ).toBe("open");

    expect(
      computePoReceiptStatus([
        { baseQty: "144", receivedBaseQty: "144" },
        { baseQty: "24", receivedBaseQty: "0" },
      ])
    ).toBe("partial");

    expect(
      computePoReceiptStatus([
        { baseQty: "144", receivedBaseQty: "144" },
        { baseQty: "24", receivedBaseQty: "24" },
      ])
    ).toBe("received");
  });

  it("menolak pembuat PO menyetujui PO-nya sendiri (AB-14)", () => {
    const selfAttempt = canApprovePo(
      { status: "pending_approval", createdBy: "user-1" },
      "user-1"
    );
    expect(selfAttempt.ok).toBe(false);

    const validApprover = canApprovePo(
      { status: "pending_approval", createdBy: "user-1" },
      "user-2"
    );
    expect(validApprover.ok).toBe(true);

    const wrongStatus = canApprovePo(
      { status: "draft", createdBy: "user-1" },
      "user-2"
    );
    expect(wrongStatus.ok).toBe(false);
  });

  it("menolak pembatalan PO yang sudah memiliki penerimaan (AB-12)", () => {
    expect(
      canCancelPo({ status: "open" }, [{ receivedBaseQty: "0" }]).ok
    ).toBe(true);
    expect(
      canCancelPo({ status: "partial" }, [{ receivedBaseQty: "12" }]).ok
    ).toBe(false);
    expect(
      canCancelPo({ status: "open" }, [{ receivedBaseQty: "1" }]).ok
    ).toBe(false);
  });

  it("memvalidasi PO yang boleh ditutup manual, diterima barangnya, dan watermark cetak", () => {
    expect(canClosePo({ status: "open" })).toBe(true);
    expect(canClosePo({ status: "partial" })).toBe(true);
    expect(canClosePo({ status: "received" })).toBe(false);

    expect(canReceivePo({ status: "open" })).toBe(true);
    expect(canReceivePo({ status: "partial" })).toBe(true);
    expect(canReceivePo({ status: "pending_approval" })).toBe(false);
    expect(canReceivePo({ status: "closed" })).toBe(false);

    expect(getPoPrintWatermark("draft")).toBe("DRAFT");
    expect(getPoPrintWatermark("pending_approval")).toBe("DRAFT");
    expect(getPoPrintWatermark("cancelled")).toBe("BATAL");
    expect(getPoPrintWatermark("open")).toBeNull();
    expect(getPoPrintWatermark("received")).toBeNull();
  });
});
