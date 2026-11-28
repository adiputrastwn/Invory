import Link from "next/link";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { items, warehouses } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate, formatQty, getJakartaDateParts } from "@/lib/format";
import { queryStockCard } from "@/lib/stock-queries";
import { formatMultiUnitBreakdown } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StockCardFilters } from "./stock-card-filters";

export const dynamic = "force-dynamic";

export default async function StockCardPage({
  searchParams,
}: {
  searchParams: Promise<{
    itemId?: string;
    warehouseId?: string;
    from?: string;
    to?: string;
    display?: string;
  }>;
}) {
  const { allowed } = await checkPagePermission("stock.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const itemId = sp.itemId?.trim() ?? "";
  const warehouseId = sp.warehouseId?.trim() ?? "";
  const today = getJakartaDateParts();
  const defaultFrom = `${today.year}-${String(today.month).padStart(2, "0")}-01`;
  const from =
    sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : defaultFrom;
  const to =
    sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today.isoDate;
  const display = sp.display === "multi" ? "multi" : "base";

  const [allItems, allWarehouses, card] = await Promise.all([
    db
      .select({ id: items.id, sku: items.sku, name: items.name })
      .from(items)
      .orderBy(asc(items.sku)),
    db
      .select({ id: warehouses.id, code: warehouses.code, name: warehouses.name })
      .from(warehouses)
      .orderBy(asc(warehouses.code)),
    itemId ? queryStockCard({ itemId, warehouseId, from, to }) : Promise.resolve(null),
  ]);

  const exportParams = new URLSearchParams();
  if (card) {
    exportParams.set("itemId", card.item.id);
    if (warehouseId) exportParams.set("warehouseId", warehouseId);
    exportParams.set("from", card.from);
    exportParams.set("to", card.to);
  }
  const exportHref = card ? `/api/export/kartu-stok?${exportParams.toString()}` : null;

  function renderQty(val: string) {
    if (!card) return val;
    if (display === "multi") {
      return (
        <div>
          <div>{formatMultiUnitBreakdown(val, card.item.units)}</div>
          <div className="text-xs font-normal text-muted-foreground">
            ({formatQty(val)} {card.item.baseUnit})
          </div>
        </div>
      );
    }
    return `${formatQty(val)} ${card.item.baseUnit}`;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kartu Stok"
        description="Riwayat kronologis saldo awal, mutasi masuk/keluar, dan saldo akhir per barang dan gudang (S-7, R-2)."
      />

      <StockCardFilters
        items={allItems}
        warehouses={allWarehouses}
        initialItemId={itemId}
        initialWarehouseId={warehouseId}
        initialFrom={from}
        initialTo={to}
        initialDisplay={display}
        exportHref={exportHref}
      />

      {!itemId ? (
        <EmptyState
          title="Pilih barang terlebih dahulu"
          description="Pilih barang pada filter di atas untuk menampilkan kartu stok dan mutasi historisnya."
        />
      ) : !card ? (
        <EmptyState
          title="Barang tidak ditemukan"
          description="Barang yang dipilih tidak tersedia di sistem."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Saldo Awal ({formatDate(card.from)})</CardDescription>
                <CardTitle className="text-xl tabular-nums">
                  {formatQty(card.openingBaseQty)} {card.item.baseUnit}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Masuk</CardDescription>
                <CardTitle className="text-xl tabular-nums text-emerald-700">
                  +{formatQty(card.totalIn)} {card.item.baseUnit}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Keluar</CardDescription>
                <CardTitle className="text-xl tabular-nums text-red-700">
                  -{formatQty(card.totalOut)} {card.item.baseUnit}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Saldo Akhir ({formatDate(card.to)})</CardDescription>
                <CardTitle className="text-xl tabular-nums text-primary">
                  {formatQty(card.closingBalance)} {card.item.baseUnit}
                </CardTitle>
              </CardHeader>
              {display === "multi" ? (
                <CardContent className="text-xs text-muted-foreground">
                  {formatMultiUnitBreakdown(card.closingBalance, card.item.units)}
                </CardContent>
              ) : null}
            </Card>
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tanggal</TableHead>
                    <TableHead>Jenis</TableHead>
                    <TableHead>No. Dokumen</TableHead>
                    <TableHead>Gudang</TableHead>
                    <TableHead className="text-right">Masuk</TableHead>
                    <TableHead className="text-right">Keluar</TableHead>
                    <TableHead className="text-right">Saldo</TableHead>
                    <TableHead>Keterangan / Petugas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow className="bg-slate-50/70 font-medium">
                    <TableCell className="tabular-nums">{formatDate(card.from)}</TableCell>
                    <TableCell>
                      <Badge variant="outline">Saldo Awal</Badge>
                    </TableCell>
                    <TableCell>-</TableCell>
                    <TableCell>-</TableCell>
                    <TableCell className="text-right">-</TableCell>
                    <TableCell className="text-right">-</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {renderQty(card.openingBaseQty)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      Saldo sebelum {formatDate(card.from)}
                    </TableCell>
                  </TableRow>

                  {card.rows.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={8}
                        className="py-8 text-center text-sm text-muted-foreground"
                      >
                        Tidak ada mutasi stok pada rentang tanggal ini.
                      </TableCell>
                    </TableRow>
                  ) : (
                    card.rows.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="whitespace-nowrap tabular-nums">
                          {formatDate(r.movementDate)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">{r.sourceLabel}</Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {r.docHref ? (
                            <Link
                              href={r.docHref}
                              className="text-primary font-semibold hover:underline"
                            >
                              {r.docNumber ?? "Lihat Dokumen"}
                            </Link>
                          ) : (
                            r.docNumber ?? "-"
                          )}
                        </TableCell>
                        <TableCell>{r.warehouseName}</TableCell>
                        <TableCell className="text-right tabular-nums text-emerald-700 font-medium">
                          {r.inQty ? `+${renderQty(r.inQty)}` : "-"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-red-700 font-medium">
                          {r.outQty ? `-${renderQty(r.outQty)}` : "-"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-semibold">
                          {renderQty(r.runningBalance)}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          <div>{r.reason || "-"}</div>
                          <div>Oleh {r.userName}</div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}

                  <TableRow className="bg-slate-50 font-semibold">
                    <TableCell colSpan={4}>Saldo Akhir Periode</TableCell>
                    <TableCell className="text-right tabular-nums text-emerald-700">
                      +{formatQty(card.totalIn)} {card.item.baseUnit}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-red-700">
                      -{formatQty(card.totalOut)} {card.item.baseUnit}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-primary">
                      {renderQty(card.closingBalance)}
                    </TableCell>
                    <TableCell />
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
