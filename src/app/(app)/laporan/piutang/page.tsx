import Link from "next/link";
import { asc } from "drizzle-orm";
import { Download } from "lucide-react";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate, formatNumber, formatRupiah } from "@/lib/format";
import { queryArAgingReport } from "@/lib/report-queries";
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

export default async function ArAgingReportPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string; asOf?: string }>;
}) {
  const { allowed } = await checkPagePermission("report.ar");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const customerId = sp.customerId?.trim() ?? "";

  const [customerList, data] = await Promise.all([
    db.query.customers.findMany({
      columns: { id: true, code: true, name: true },
      orderBy: [asc(customers.code)],
    }),
    queryArAgingReport({ customerId, asOf: sp.asOf }),
  ]);

  const exportParams = new URLSearchParams();
  exportParams.set("asOf", data.asOf);
  if (customerId) exportParams.set("customerId", customerId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Piutang & Umur Piutang"
        description="Pantau sisa tagihan pelanggan per kategori umur jatuh tempo secara real-time atau per tanggal historis (R-4)."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={`/api/export/piutang?${exportParams.toString()}`}>
              <Download className="h-4 w-4" />
              Ekspor CSV
            </a>
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-5">
          <form method="GET" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1 lg:col-span-2">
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
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Per Tanggal (Cut-Off)
              </label>
              <Input name="asOf" type="date" defaultValue={data.asOf} />
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit" variant="secondary">
                Tampilkan
              </Button>
              {customerId || sp.asOf ? (
                <Button asChild type="button" variant="ghost" size="sm">
                  <Link href="/laporan/piutang">Reset</Link>
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <Card className="lg:col-span-2 border-primary/30">
          <CardHeader className="pb-2">
            <CardDescription>Total Piutang Aktif</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-primary">
              {formatRupiah(data.totals.totalReceivable)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {formatNumber(data.totals.invoiceCount)} invoice terbuka per {formatDate(data.asOf)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Belum Jatuh Tempo</CardDescription>
            <CardTitle className="text-lg tabular-nums">
              {formatRupiah(data.totals.current)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">0 hari</CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>1–30 Hari</CardDescription>
            <CardTitle className="text-lg tabular-nums">
              {formatRupiah(data.totals.d1_30)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">Telat ≤ 1 bln</CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>31–90 Hari</CardDescription>
            <CardTitle className="text-lg tabular-nums text-amber-700">
              {formatRupiah(data.totals.d31_60 + data.totals.d61_90)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            31–60 & 61–90 hr
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>&gt; 90 Hari</CardDescription>
            <CardTitle className="text-lg tabular-nums text-red-600">
              {formatRupiah(data.totals.d90_plus)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">Prioritas tagih</CardContent>
        </Card>
      </div>

      {data.invoiceRows.length === 0 ? (
        <EmptyState
          title="Tidak ada piutang terbuka"
          description="Seluruh invoice pelanggan sampai tanggal cut-off sudah lunas atau belum ada tagihan."
        />
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Rekap Umur Piutang per Pelanggan</CardTitle>
              <CardDescription>
                Pengelompokan sisa piutang berdasarkan keterlambatan dari tanggal jatuh tempo.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Pelanggan</TableHead>
                      <TableHead className="text-right">Inv</TableHead>
                      <TableHead className="text-right">Belum Tempo</TableHead>
                      <TableHead className="text-right">1–30 Hr</TableHead>
                      <TableHead className="text-right">31–60 Hr</TableHead>
                      <TableHead className="text-right">61–90 Hr</TableHead>
                      <TableHead className="text-right">&gt; 90 Hr</TableHead>
                      <TableHead className="text-right">Total Piutang</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.customerRows.map((c) => (
                      <TableRow key={c.customerId}>
                        <TableCell>
                          <div className="font-medium">{c.customerName}</div>
                          <div className="text-xs text-muted-foreground">{c.customerCode}</div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {c.invoiceCount}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {formatNumber(c.current)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {formatNumber(c.d1_30)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {formatNumber(c.d31_60)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {formatNumber(c.d61_90)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs text-red-600 font-medium">
                          {formatNumber(c.d90_plus)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-bold">
                          {formatRupiah(c.totalReceivable)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <tfoot className="border-t border-border bg-slate-50/80 font-medium [&>tr]:last:border-b-0">
                    <TableRow>
                      <TableCell className="font-bold">TOTAL</TableCell>
                      <TableCell className="text-right tabular-nums font-bold">
                        {data.totals.invoiceCount}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-bold">
                        {formatNumber(data.totals.current)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-bold">
                        {formatNumber(data.totals.d1_30)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-bold">
                        {formatNumber(data.totals.d31_60)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-bold">
                        {formatNumber(data.totals.d61_90)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-bold text-red-600">
                        {formatNumber(data.totals.d90_plus)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-bold text-primary">
                        {formatRupiah(data.totals.totalReceivable)}
                      </TableCell>
                    </TableRow>
                  </tfoot>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Rincian Invoice Piutang</CardTitle>
              <CardDescription>
                Diurutkan dari tagihan paling lama melewati jatuh tempo.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>No. Invoice</TableHead>
                      <TableHead>Tanggal</TableHead>
                      <TableHead>Jatuh Tempo</TableHead>
                      <TableHead>Pelanggan</TableHead>
                      <TableHead>Kategori Umur</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Terbayar</TableHead>
                      <TableHead className="text-right">Sisa Piutang</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.invoiceRows.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell className="font-mono text-xs font-medium">
                          <Link
                            href={`/penjualan/invoice/${inv.id}`}
                            className="text-primary hover:underline"
                          >
                            {inv.number ?? "-"}
                          </Link>
                        </TableCell>
                        <TableCell className="text-xs tabular-nums">
                          {formatDate(inv.date)}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums">
                          {formatDate(inv.dueDate)}
                        </TableCell>
                        <TableCell className="font-medium text-sm">
                          {inv.customerName}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <InvoiceStatusBadge
                              status={inv.status}
                              dueDate={inv.dueDate}
                              todayIso={data.asOf}
                            />
                            <Badge
                              variant={
                                inv.bucket === "d90_plus"
                                  ? "destructive"
                                  : inv.daysOverdue > 0
                                    ? "warning"
                                    : "secondary"
                              }
                            >
                              {inv.daysOverdue > 0
                                ? `${inv.bucketLabel} (${inv.daysOverdue} hr)`
                                : inv.bucketLabel}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {formatNumber(inv.total)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                          {formatNumber(inv.paidAmount)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-bold">
                          {formatRupiah(inv.remaining)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
