import { NextResponse, type NextRequest } from "next/server";
import {
  ForbiddenError,
  requirePermission,
  UnauthorizedError,
} from "@/lib/auth-guard";
import { generateCsv } from "@/lib/csv";
import { formatQty, getJakartaDateParts } from "@/lib/format";
import { queryCurrentStock } from "@/lib/stock-queries";
import { formatMultiUnitBreakdown } from "@/lib/units";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("stock.read");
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
  const warehouseId = sp.get("warehouseId") ?? undefined;
  const category = sp.get("category") ?? undefined;
  const belowMin = sp.get("belowMin") === "1";

  const { rows } = await queryCurrentStock({ q, warehouseId, category, belowMin });

  const headers = [
    "SKU",
    "Nama Barang",
    "Kategori",
    "Kode Gudang",
    "Nama Gudang",
    "Saldo (Satuan Dasar)",
    "Satuan Dasar",
    "Rincian Multi-Satuan",
    "Stok Minimum",
    "Dalam Pesanan (PO)",
    "Di Bawah Minimum",
  ];

  const csvRows = rows.map((r) => [
    r.sku,
    r.itemName,
    r.category,
    r.warehouseCode,
    r.warehouseName,
    formatQty(r.qty),
    r.baseUnit,
    formatMultiUnitBreakdown(r.qty, r.units),
    formatQty(r.minStock),
    formatQty(r.inOrderQty),
    r.isBelowMin ? "Ya" : "Tidak",
  ]);

  const csv = generateCsv(headers, csvRows);
  const dateStr = getJakartaDateParts().isoDate;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="stok-saat-ini-${dateStr}.csv"`,
    },
  });
}
