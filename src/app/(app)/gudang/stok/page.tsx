import Link from "next/link";
import { asc } from "drizzle-orm";
import { History } from "lucide-react";
import { db } from "@/db";
import { warehouses } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatNumber, formatQty } from "@/lib/format";
import { queryCurrentStock } from "@/lib/stock-queries";
import { formatMultiUnitBreakdown } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { StockFiltersClient } from "./stock-filters-client";

export const dynamic = "force-dynamic";

export default async function CurrentStockPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    warehouseId?: string;
    category?: string;
    belowMin?: string;
    display?: string;
  }>;
}) {
  const { allowed } = await checkPagePermission("stock.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const warehouseId = sp.warehouseId?.trim() ?? "";
  const category = sp.category?.trim() ?? "";
  const belowMin = sp.belowMin === "1";
  const display = sp.display === "multi" ? "multi" : "base";

  const [stockData, warehouseList] = await Promise.all([
    queryCurrentStock({ q, warehouseId, category, belowMin }),
    db.query.warehouses.findMany({ orderBy: [asc(warehouses.code)] }),
  ]);

  const exportParams = new URLSearchParams();
  if (q) exportParams.set("q", q);
  if (warehouseId) exportParams.set("warehouseId", warehouseId);
  if (category) exportParams.set("category", category);
  if (belowMin) exportParams.set("belowMin", "1");
  const exportHref = `/api/export/stok${
    exportParams.toString() ? `?${exportParams.toString()}` : ""
  }`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stok Saat Ini"
        description="Saldo stok real-time per barang dan gudang beserta peringatan stok minimum (S-8, R-1)."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Baris Stok</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(stockData.totalRows)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Di Bawah Minimum</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-amber-700">
              {formatNumber(stockData.belowMinCount)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Stok Kosong (0)</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-red-700">
              {formatNumber(stockData.outOfStockCount)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <StockFiltersClient
        initialQ={q}
        initialWarehouseId={warehouseId}
        initialCategory={category}
        initialBelowMin={belowMin}
        initialDisplay={display}
        warehouses={warehouseList}
        categories={stockData.categories}
        exportHref={exportHref}
      />

      {stockData.rows.length === 0 ? (
        <EmptyState
          title="Tidak ada data stok"
          description="Belum ada saldo stok yang cocok dengan filter yang dipilih."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Nama Barang</TableHead>
                  <TableHead>Gudang</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead className="text-right">Stok Min.</TableHead>
                  <TableHead className="text-right">Dalam Pesanan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stockData.rows.map((row) => (
                  <TableRow key={row.key}>
                    <TableCell className="font-mono text-xs font-semibold">
                      <Link
                        href={`/master/barang/${row.itemId}`}
                        className="text-primary hover:underline"
                      >
                        {row.sku}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{row.itemName}</div>
                      {row.category ? (
                        <div className="text-xs text-muted-foreground">
                          {row.category}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {row.warehouseId ? (
                        <div>
                          <span className="font-medium">{row.warehouseName}</span>
                          <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                            ({row.warehouseCode})
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {row.warehouseName}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">
                      {display === "multi" ? (
                        <div>
                          <div>{formatMultiUnitBreakdown(row.qty, row.units)}</div>
                          <div className="text-xs font-normal text-muted-foreground">
                            ({formatQty(row.qty)} {row.baseUnit})
                          </div>
                        </div>
                      ) : (
                        <span>
                          {formatQty(row.qty)} {row.baseUnit}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {formatQty(row.minStock)} {row.baseUnit}
                    </TableCell>
                    <TableCell
                      className="text-right tabular-nums text-muted-foreground"
                      title="Qty dalam pesanan (sisa PO terbuka) akan aktif pada Fase 3"
                    >
                      {formatQty(row.inOrderQty)} {row.baseUnit}
                    </TableCell>
                    <TableCell>
                      {row.isBelowMin ? (
                        <Badge variant="warning">Di Bawah Min</Badge>
                      ) : row.isOutOfStock ? (
                        <Badge variant="destructive">Kosong</Badge>
                      ) : (
                        <Badge variant="success">Aman</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link
                          href={`/gudang/kartu-stok?itemId=${row.itemId}${
                            row.warehouseId ? `&warehouseId=${row.warehouseId}` : ""
                          }`}
                        >
                          <History className="h-3.5 w-3.5" />
                          Kartu Stok
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
