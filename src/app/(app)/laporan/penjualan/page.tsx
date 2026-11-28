import Link from "next/link";
import { asc } from "drizzle-orm";
import { Download } from "lucide-react";
import { db } from "@/db";
import { customers, items } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate, formatNumber, formatQty, formatRupiah } from "@/lib/format";
import { querySalesReport } from "@/lib/report-queries";
import { AccessDenied } from "@/components/shared/access-denied";
import { EmptyState } from "@/components/shared/empty-state";
import { InvoiceStatusBadge } from "@/components/shared/invoice-status-badge";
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
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const dynamic = "force-dynamic";

export default async function SalesReportPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    customerId?: string;
    itemId?: string;
    view?: string;
  }>;
}) {
  const { allowed } = await checkPagePermission("report.sales");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const customerId = sp.customerId?.trim() ?? "";
  const itemId = sp.itemId?.trim() ?? "";
  const activeView = sp.view === "lines" || Boolean(itemId) ? "lines" : "invoices";

  const [customerList, itemList, data] = await Promise.all([
    db.query.customers.findMany({
      columns: { id: true, code: true, name: true },
      orderBy: [asc(customers.code)],
    }),
    db.query.items.findMany({
      columns: { id: true, sku: true, name: true },
      orderBy: [asc(items.sku)],
    }),
    querySalesReport({
      from: sp.from,
      to: sp.to,
      customerId,
      itemId,
    }),
  ]);

  function buildQs(overrideView?: string) {
    const p = new URLSearchParams();
    p.set("from", data.from);
    p.set("to", data.to);
    if (customerId) p.set("customerId", customerId);
    if (itemId) p.set("itemId", itemId);
    p.set("view", overrideView ?? activeView);
    return p.toString();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Penjualan"
        description="Rekap omzet invoice penjualan aktif berdasarkan tanggal, pelanggan, atau barang (R-3)."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={`/api/export/penjualan?${buildQs()}`}>
              <Download className="h-4 w-4" />
              Ekspor CSV
            </a>
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-5">
          <form method="GET" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <input type="hidden" name="view" value={activeView} />
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Dari Tanggal
              </label>
              <Input name="from" type="date" defaultValue={data.from} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Sampai Tanggal
              </label>
              <Input name="to" type="date" defaultValue={data.to} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Pelanggan
              </label>
              <select
                name="customerId"
                defaultValue={customerId}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Semua Pelanggan</option>
                {customerList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 lg:col-span-2">
              <label className="text-xs font-medium text-muted-foreground">
                Filter Barang (Opsional)
              </label>
              <select
                name="itemId"
                defaultValue={itemId}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Semua Barang</option>
                {itemList.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.sku} · {it.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit" variant="secondary">
                Tampilkan
              </Button>
              {customerId || itemId || sp.from || sp.to ? (
                <Button asChild type="button" variant="ghost" size="sm">
                  <Link href="/laporan/penjualan">Reset</Link>
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>
              {itemId ? "Jumlah Baris Item" : "Jumlah Invoice"}
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(
                itemId ? data.lineTotals.lineCount : data.totals.invoiceCount
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Periode {formatDate(data.from)} – {formatDate(data.to)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>
              {itemId ? "Total Qty Item" : "Subtotal Setelah Diskon"}
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {itemId
                ? formatQty(data.lineTotals.totalQtySum)
                : formatRupiah(data.totals.subtotal - data.totals.discount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {itemId ? "Total unit baris terjual" : "DPP belum termasuk PPN"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total PPN</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatRupiah(data.totals.tax)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Akumulasi PPN invoice terkait
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>
              {itemId ? "Total Nilai Item" : "Total Penjualan"}
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums text-primary">
              {formatRupiah(
                itemId ? data.lineTotals.totalLineAmount : data.totals.total
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Status unpaid, partial & paid
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center gap-2">
        <Button
          asChild
          size="sm"
          variant={activeView === "invoices" ? "default" : "outline"}
        >
          <Link href={`/laporan/penjualan?${buildQs("invoices")}`}>
            Ringkasan per Invoice
          </Link>
        </Button>
        <Button
          asChild
          size="sm"
          variant={activeView === "lines" ? "default" : "outline"}
        >
          <Link href={`/laporan/penjualan?${buildQs("lines")}`}>
            Rincian per Baris Barang
          </Link>
        </Button>
      </div>

      {activeView === "lines" ? (
        data.lineRows.length === 0 ? (
          <EmptyState
            title="Tidak ada rincian penjualan"
            description="Belum ada transaksi invoice pada rentang tanggal atau filter yang dipilih."
          />
        ) : (
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>No. Invoice</TableHead>
                    <TableHead>Tanggal</TableHead>
                    <TableHead>Pelanggan</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Deskripsi</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead>Satuan</TableHead>
                    <TableHead className="text-right">Harga</TableHead>
                    <TableHead className="text-right">Disc%</TableHead>
                    <TableHead className="text-right">Jumlah</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.lineRows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-mono text-xs">
                        <Link
                          href={`/penjualan/invoice/${row.invoiceId}`}
                          className="text-primary hover:underline"
                        >
                          {row.invoiceNumber ?? "-"}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {formatDate(row.date)}
                      </TableCell>
                      <TableCell className="text-sm">{row.customerName}</TableCell>
                      <TableCell className="font-mono text-xs">{row.sku}</TableCell>
                      <TableCell className="text-sm font-medium">
                        {row.description}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatQty(row.qty)}
                      </TableCell>
                      <TableCell className="text-xs">{row.unit}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatNumber(row.price)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {Number(row.discountPct)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        {formatRupiah(row.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )
      ) : data.invoiceRows.length === 0 ? (
        <EmptyState
          title="Tidak ada penjualan"
          description="Belum ada invoice aktif pada periode dan filter yang dipilih."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No. Invoice</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Pelanggan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Subtotal</TableHead>
                  <TableHead className="text-right">Diskon</TableHead>
                  <TableHead className="text-right">PPN</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.invoiceRows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs font-medium">
                      <Link
                        href={`/penjualan/invoice/${row.id}`}
                        className="text-primary hover:underline"
                      >
                        {row.number ?? "-"}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {formatDate(row.date)}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-sm">{row.customerName}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.customerCode}
                      </div>
                    </TableCell>
                    <TableCell>
                      <InvoiceStatusBadge status={row.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs">
                      {formatNumber(row.subtotal)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs">
                      {formatNumber(row.discount)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs">
                      {row.tax > 0 ? formatNumber(row.tax) : <Badge variant="outline">Non-PPN</Badge>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">
                      {formatRupiah(row.total)}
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
