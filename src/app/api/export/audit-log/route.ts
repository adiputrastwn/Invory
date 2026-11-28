import { NextResponse, type NextRequest } from "next/server";
import {
  ForbiddenError,
  requirePermission,
  UnauthorizedError,
} from "@/lib/auth-guard";
import { generateCsv } from "@/lib/csv";
import { formatDateTime, getJakartaDateParts } from "@/lib/format";
import { queryAuditLogs } from "@/lib/report-queries";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("settings.audit.read");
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
  const q = sp.get("q") ?? undefined;
  const entity = sp.get("entity") ?? undefined;
  const action = sp.get("action") ?? undefined;
  const from = sp.get("from") ?? undefined;
  const to = sp.get("to") ?? undefined;

  const { rows } = await queryAuditLogs({
    q,
    entity,
    action,
    from,
    to,
    limit: 5000,
    offset: 0,
  });

  const headers = [
    "Waktu (WIB)",
    "Pengguna",
    "Email",
    "Aksi",
    "Entitas",
    "ID Entitas",
    "Detail JSON",
  ];

  const csvRows = rows.map((r) => [
    formatDateTime(r.createdAt),
    r.userName ?? "Sistem",
    r.userEmail ?? "-",
    r.action,
    r.entity,
    r.entityId,
    r.data ? JSON.stringify(r.data) : "",
  ]);

  const csv = generateCsv(headers, csvRows);
  const dateStr = getJakartaDateParts().isoDate;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="audit-log-${dateStr}.csv"`,
    },
  });
}
