import { NextResponse, type NextRequest } from "next/server";
import {
  ForbiddenError,
  requirePermission,
  UnauthorizedError,
} from "@/lib/auth-guard";
import { generateCsv } from "@/lib/csv";
import { formatDate, formatQty } from "@/lib/format";
import { queryStockCard } from "@/lib/stock-queries";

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
  const itemId = sp.get("itemId")?.trim() ?? "";
  if (!itemId) {
    return NextResponse.json(
      { error: "Parameter itemId wajib diisi." },
      { status: 400 }
    );
  }

  const warehouseId = sp.get("warehouseId") ?? undefined;
  const from = sp.get("from") ?? undefined;
  const to = sp.get("to") ?? undefined;

  const card = await queryStockCard({ itemId, warehouseId, from, to });
  if (!card) {
    return NextResponse.json(
      { error: "Barang tidak ditemukan." },
      { status: 404 }
    );
  }

  const headers = [
    "Tanggal",
    "Jenis Transaksi",
    "No Dokumen",
    "Gudang",
    "Masuk",
    "Keluar",
    "Saldo Berjalan",
    "Satuan Dasar",
    "Keterangan / Alasan",
    "Petugas",
  ];

  const csvRows = [
    [
      formatDate(card.from),
      "Saldo Awal",
      "-",
      "-",
      "",
      "",
      formatQty(card.openingBaseQty),
      card.item.baseUnit,
      "Saldo awal periode",
      "-",
    ],
    ...card.rows.map((r) => [
      formatDate(r.movementDate),
      r.sourceLabel,
      r.docNumber ?? "-",
      r.warehouseName,
      r.inQty ? formatQty(r.inQty) : "",
      r.outQty ? formatQty(r.outQty) : "",
      formatQty(r.runningBalance),
      card.item.baseUnit,
      r.reason,
      r.userName,
    ]),
  ];

  const csv = generateCsv(headers, csvRows);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="kartu-stok-${card.item.sku}-${card.from}-sd-${card.to}.csv"`,
    },
  });
}
