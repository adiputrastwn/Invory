import { NextResponse, type NextRequest } from "next/server";
import {
  ForbiddenError,
  requirePermission,
  UnauthorizedError,
} from "@/lib/auth-guard";
import { generateCsv } from "@/lib/csv";
import { formatDate, formatQty, getJakartaDateParts } from "@/lib/format";
import { PO_STATUS_LABELS, type PoStatus } from "@/lib/po-status";
import { queryPurchasingReport } from "@/lib/report-queries";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("report.purchasing");
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    throw err;
  }

  const sp = request.nextUrl.searchParams;
  const supplierId = sp.get("supplierId") ?? undefined;
  const from = sp.get("from") ?? undefined;
  const to = sp.get("to") ?? undefined;
  const status = sp.get("status") ?? undefined;
  const view = sp.get("view") ?? "po";

  const data = await queryPurchasingReport({ supplierId, from, to, status });

  let csv: string;
  if (view === "lines") {
    const headers = [
      "No. PO",
      "Tanggal PO",
      "Perkiraan Datang",
      "Pemasok",
      "Gudang Tujuan",
      "SKU",
      "Nama Barang",
      "Satuan Dasar",
      "Dipesan (Dasar)",
      "Diterima (Dasar)",
      "Sisa (Dasar)",
      "Terlambat",
    ];
    const rows = data.outstandingLineRows.map((r) => [
      r.poNumber ?? "-",
      formatDate(r.poDate),
      r.expectedDate ? formatDate(r.expectedDate) : "-",
      r.supplierName,
      r.warehouseName,
      r.sku,
      r.itemName,
      r.baseUnit,
      formatQty(r.orderedBaseQty),
      formatQty(r.receivedBaseQty),
      formatQty(r.remainingBaseQty),
      r.isLate ? "Ya" : "Tidak",
    ]);
    csv = generateCsv(headers, rows);
  } else {
    const headers = [
      "No. PO",
      "Tanggal",
      "Perkiraan Datang",
      "Kode Pemasok",
      "Pemasok",
      "Gudang Tujuan",
      "Status",
      "Qty Dipesan (Dasar)",
      "Qty Diterima (Dasar)",
      "Qty Sisa (Dasar)",
      "Terlambat",
      "Total PO",
    ];
    const rows = data.poRows.map((r) => [
      r.number ?? "(Draft)",
      formatDate(r.date),
      r.expectedDate ? formatDate(r.expectedDate) : "-",
      r.supplierCode,
      r.supplierName,
      r.warehouseName,
      PO_STATUS_LABELS[r.status as PoStatus] ?? r.status,
      formatQty(r.orderedBaseQty),
      formatQty(r.receivedBaseQty),
      formatQty(r.remainingBaseQty),
      r.isLate ? "Ya" : "Tidak",
      r.total,
    ]);
    csv = generateCsv(headers, rows);
  }

  const dateStr = getJakartaDateParts().isoDate;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="laporan-pembelian-${dateStr}.csv"`,
    },
  });
}
