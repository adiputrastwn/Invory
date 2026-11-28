import Link from "next/link";
import { Download } from "lucide-react";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate, formatNumber, formatRupiah } from "@/lib/format";
import { queryTaxRecapReport } from "@/lib/report-queries";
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

export default async function TaxRecapReportPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; onlyPpn?: string }>;
}) {
  const { allowed } = await checkPagePermission("report.tax");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const onlyPpn = sp.onlyPpn !== "0";
  const data = await queryTaxRecapReport({ month: sp.month, onlyPpn });

  const exportUrl = `/api/export/rekap-ppn?month=${encodeURIComponent(data.month)}&onlyPpn=${onlyPpn ? "1" : "0"}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rekap PPN Keluaran Bulanan"
        description="Ringkasan DPP dan PPN dari invoice penjualan terbit untuk rekonsiliasi pajak bulanan (R-7)."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={exportUrl}>
              <Download className="h-4 w-4" />
              Ekspor CSV
            </a>
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-5">
          <form method="GET" className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Bulan Pajak
              </label>
              <Input
                name="month"
                type="month"
                defaultValue={data.month}
                className="w-44"
              />
            </div>

            <div className="space-y-1 min-w-[240px]">
              <label className="text-xs font-medium text-muted-foreground">
                Cakupan Invoice
              </label>
              <select
                name="onlyPpn"
                defaultValue={onlyPpn ? "1" : "0"}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="1">Hanya Invoice Kena PPN</option>
                <option value="0">Semua Invoice (PPN + Non-PPN)</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <Button type="submit" variant="secondary">
                Tampilkan
              </Button>
              {sp.month || sp.onlyPpn ? (
                <Button asChild type="button" variant="ghost" size="sm">
                  <Link href="/laporan/rekap-ppn">Reset</Link>
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Invoice Kena PPN</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(data.summary.ppnInvoiceCount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Periode {formatDate(data.from)} – {formatDate(data.to)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total DPP Bulan Ini</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatRupiah(data.summary.totalDpp)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Dasar Pengenaan Pajak terhitung
          </CardContent>
        </Card>

        <Card className="border-primary/30">
          <CardHeader className="pb-2">
            <CardDescription>Total PPN Keluaran</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-primary">
              {formatRupiah(data.summary.totalTax)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Total tagihan PPN: {formatRupiah(data.summary.ppnGrandTotal)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Invoice Non-PPN</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(data.summary.nonPpnInvoiceCount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Nilai: {formatRupiah(data.summary.nonPpnTotal)}
          </CardContent>
        </Card>
      </div>

      {data.rows.length === 0 ? (
        <EmptyState
          title="Belum ada data rekap PPN"
          description="Tidak ada invoice aktif pada bulan yang dipilih."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>No. Invoice</TableHead>
                    <TableHead>Tanggal</TableHead>
                    <TableHead>Pelanggan & NPWP</TableHead>
                    <TableHead>Skema Pajak</TableHead>
                    <TableHead className="text-right">Subtotal</TableHead>
                    <TableHead className="text-right">Diskon</TableHead>
                    <TableHead className="text-right">DPP</TableHead>
                    <TableHead className="text-right">PPN</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs font-medium">
                        <Link
                          href={`/penjualan/invoice/${r.id}`}
                          className="text-primary hover:underline"
                        >
                          {r.number ?? "-"}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {formatDate(r.date)}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-sm">{r.customerName}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          NPWP: {r.customerNpwp || "-"}
                        </div>
                      </TableCell>
                      <TableCell>
                        {r.taxEnabled ? (
                          <div className="space-y-0.5 text-xs">
                            <Badge variant="success">
                              PPN {Number(r.taxRate)}% ({r.dppNum}/{r.dppDen})
                            </Badge>
                            <div className="text-[11px] text-muted-foreground">
                              {r.priceIncludesTax ? "Termasuk PPN" : "Belum Termasuk PPN"}
                            </div>
                          </div>
                        ) : (
                          <Badge variant="secondary">Non-PPN</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatNumber(r.subtotal)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatNumber(r.discount)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatNumber(r.dpp)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        {formatNumber(r.tax)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">
                        {formatRupiah(r.total)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <tfoot className="border-t border-border bg-slate-50/80 font-medium [&>tr]:last:border-b-0">
                  <TableRow>
                    <TableCell colSpan={4} className="font-bold">
                      TOTAL ({data.rows.length} invoice ditampilkan)
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-bold">
                      {formatNumber(
                        data.rows.reduce((s, r) => s + r.subtotal, 0)
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-bold">
                      {formatNumber(
                        data.rows.reduce((s, r) => s + r.discount, 0)
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-bold">
                      {formatNumber(data.rows.reduce((s, r) => s + r.dpp, 0))}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-bold text-primary">
                      {formatNumber(data.rows.reduce((s, r) => s + r.tax, 0))}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-bold">
                      {formatRupiah(
                        data.rows.reduce((s, r) => s + r.total, 0)
                      )}
                    </TableCell>
                  </TableRow>
                </tfoot>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
