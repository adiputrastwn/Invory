import { NextResponse, type NextRequest } from "next/server";
import {
  ForbiddenError,
  requireAnyPermission,
  UnauthorizedError,
} from "@/lib/auth-guard";
import { generateCsv } from "@/lib/csv";
import { DO_STATUS_LABELS, type DoStatus } from "@/lib/do-status";
import { formatDate } from "@/lib/format";
import { queryUnbilledDoReport } from "@/lib/report-queries";

export async function GET(request: NextRequest) {
  try {
    await requireAnyPermission(["report.sales", "report.ar"]);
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
  const from = sp.get("from") ?? undefined;
  const to = sp.get("to") ?? undefined;

  const data = await queryUnbilledDoReport({ customerId, from, to });

  const headers = [
    "No. Surat Jalan",
    "Tanggal",
    "Umur (Hari)",
    "Kode Pelanggan",
    "Pelanggan",
    "Gudang Asal",
    "Sopir",
    "Kendaraan",
    "Status SJ",
    "Baris Belum Ditagih",
    "Estimasi Nilai",
  ];

  const rows = data.rows.map((r) => [
    r.number ?? "-",
    formatDate(r.date),
    r.ageDays,
    r.customerCode,
    r.customerName,
    r.warehouseName,
    r.driver,
    r.vehicle,
    DO_STATUS_LABELS[r.status as DoStatus] ?? r.status,
    r.unbilledLineCount,
    r.estimatedAmount,
  ]);

  const csv = generateCsv(headers, rows);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sj-belum-ditagih-${data.todayIso}.csv"`,
    },
  });
}
