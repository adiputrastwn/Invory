import { NextResponse, type NextRequest } from "next/server";
import {
  ForbiddenError,
  requirePermission,
  UnauthorizedError,
} from "@/lib/auth-guard";
import { generateCsv } from "@/lib/csv";
import { formatDate } from "@/lib/format";
import { INVOICE_STATUS_LABELS, type InvoiceStatus } from "@/lib/invoice-status";
import { queryArAgingReport } from "@/lib/report-queries";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("report.ar");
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
  const customerId = sp.get("customerId") ?? undefined;
  const asOf = sp.get("asOf") ?? undefined;

  const data = await queryArAgingReport({ customerId, asOf });

  const headers = [
    "No. Invoice",
    "Tanggal Invoice",
    "Jatuh Tempo",
    "Kode Pelanggan",
    "Nama Pelanggan",
    "Status",
    "Total Tagihan",
    "Terbayar",
    "Sisa Piutang",
    "Lewat Jatuh Tempo (Hari)",
    "Kategori Umur Piutang",
  ];

  const rows = data.invoiceRows.map((r) => [
    r.number ?? "-",
    formatDate(r.date),
    formatDate(r.dueDate),
    r.customerCode,
    r.customerName,
    INVOICE_STATUS_LABELS[r.status as InvoiceStatus] ?? r.status,
    r.total,
    r.paidAmount,
    r.remaining,
    Math.max(0, r.daysOverdue),
    r.bucketLabel,
  ]);

  const csv = generateCsv(headers, rows);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="laporan-piutang-${data.asOf}.csv"`,
    },
  });
}
