import { NextResponse, type NextRequest } from "next/server";
import {
  ForbiddenError,
  requirePermission,
  UnauthorizedError,
} from "@/lib/auth-guard";
import { generateCsv } from "@/lib/csv";
import { formatDate } from "@/lib/format";
import { queryTaxRecapReport } from "@/lib/report-queries";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("report.tax");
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
  const month = sp.get("month") ?? undefined;
  const onlyPpn = sp.get("onlyPpn") !== "0";

  const data = await queryTaxRecapReport({ month, onlyPpn });

  const headers = [
    "No. Invoice",
    "Tanggal",
    "Kode Pelanggan",
    "Pelanggan",
    "NPWP Pelanggan",
    "PPN Aktif",
    "Tarif PPN (%)",
    "Faktor DPP",
    "Mode Harga",
    "Subtotal",
    "Diskon",
    "DPP",
    "PPN",
    "Total",
  ];

  const rows = data.rows.map((r) => [
    r.number ?? "-",
    formatDate(r.date),
    r.customerCode,
    r.customerName,
    r.customerNpwp ?? "-",
    r.taxEnabled ? "Ya" : "Tidak",
    Number(r.taxRate),
    `${r.dppNum}/${r.dppDen}`,
    r.priceIncludesTax ? "Termasuk PPN" : "Belum Termasuk PPN",
    r.subtotal,
    r.discount,
    r.dpp,
    r.tax,
    r.total,
  ]);

  const csv = generateCsv(headers, rows);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rekap-ppn-${data.month}.csv"`,
    },
  });
}
