import { NextResponse, type NextRequest } from "next/server";
import {
  ForbiddenError,
  requirePermission,
  UnauthorizedError,
} from "@/lib/auth-guard";
import { generateCsv } from "@/lib/csv";
import { formatDate, formatQty } from "@/lib/format";
import { INVOICE_STATUS_LABELS, type InvoiceStatus } from "@/lib/invoice-status";
import { querySalesReport } from "@/lib/report-queries";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("report.sales");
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
  const from = sp.get("from") ?? undefined;
  const to = sp.get("to") ?? undefined;
  const customerId = sp.get("customerId") ?? undefined;
  const itemId = sp.get("itemId") ?? undefined;
  const view = sp.get("view") ?? (itemId ? "lines" : "invoices");

  const data = await querySalesReport({ from, to, customerId, itemId });

  let csv: string;
  if (view === "lines" || Boolean(itemId)) {
    const headers = [
      "No. Invoice",
      "Tanggal",
      "Pelanggan",
      "SKU",
      "Deskripsi",
      "Qty",
      "Satuan",
      "Harga",
      "Diskon %",
      "Jumlah",
      "Kena PPN",
    ];
    const rows = data.lineRows.map((r) => [
      r.invoiceNumber ?? "-",
      formatDate(r.date),
      r.customerName,
      r.sku,
      r.description,
      formatQty(r.qty),
      r.unit,
      r.price,
      Number(r.discountPct),
      r.amount,
      r.taxable ? "Ya" : "Tidak",
    ]);
    csv = generateCsv(headers, rows);
  } else {
    const headers = [
      "No. Invoice",
      "Tanggal",
      "Jatuh Tempo",
      "Kode Pelanggan",
      "Pelanggan",
      "Status",
      "Subtotal",
      "Diskon",
      "DPP",
      "PPN",
      "Total",
      "Terbayar",
    ];
    const rows = data.invoiceRows.map((r) => [
      r.number ?? "-",
      formatDate(r.date),
      formatDate(r.dueDate),
      r.customerCode,
      r.customerName,
      INVOICE_STATUS_LABELS[r.status as InvoiceStatus] ?? r.status,
      r.subtotal,
      r.discount,
      r.dpp,
      r.tax,
      r.total,
      r.paidAmount,
    ]);
    csv = generateCsv(headers, rows);
  }

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="laporan-penjualan-${data.from}-${data.to}.csv"`,
    },
  });
}
