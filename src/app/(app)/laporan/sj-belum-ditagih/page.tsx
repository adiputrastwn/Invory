import Link from "next/link";
import { asc } from "drizzle-orm";
import { Download, Receipt } from "lucide-react";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { checkPageAnyPermission } from "@/lib/auth-guard";
import { formatDate, formatNumber, formatRupiah } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { queryUnbilledDoReport } from "@/lib/report-queries";
import { AccessDenied } from "@/components/shared/access-denied";
import { DoStatusBadge } from "@/components/shared/do-status-badge";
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

export default async function UnbilledDoReportPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string; from?: string; to?: string }>;
}) {
  const { user, allowed } = await checkPageAnyPermission([
    "report.sales",
    "report.ar",
  ]);
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const customerId = sp.customerId?.trim() ?? "";
  const from = sp.from?.trim() ?? "";
  const to = sp.to?.trim() ?? "";
  const canCreateInvoice = hasPermission(user.roles, "invoice.write");

  const [customerList, data] = await Promise.all([
    db.query.customers.findMany({
      columns: { id: true, code: true, name: true },
      orderBy: [asc(customers.code)],
    }),
    queryUnbilledDoReport({ customerId, from, to }),
  ]);

  const exportParams = new URLSearchParams();
  if (customerId) exportParams.set("customerId", customerId);
  if (from) exportParams.set("from", from);
  if (to) exportParams.set("to", to);
  const exportQs = exportParams.toString();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Surat Jalan Belum Ditagih"
        description="Pastikan 100% barang terkirim segera dibuatkan invoice agar tidak ada pengiriman terlewat (BO-2, R-5)."
        actions={
          <Button asChild variant="outline" size="sm">
            <a
              href={
                exportQs
                  ? `/api/export/sj-belum-ditagih?${exportQs}`
                  : "/api/export/sj-belum-ditagih"
              }
            >
              <Download className="h-4 w-4" />
              Ekspor CSV
            </a>
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-5">
          <form method="GET" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
                Dari Tanggal
              </label>
              <Input name="from" type="date" defaultValue={from} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Sampai Tanggal
              </label>
              <Input name="to" type="date" defaultValue={to} />
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit" variant="secondary">
                Tampilkan
              </Button>
              {customerId || from || to ? (
                <Button asChild type="button" variant="ghost" size="sm">
                  <Link href="/laporan/sj-belum-ditagih">Reset</Link>
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>SJ Belum Ditagih</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(data.totals.count)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Status Diposting & Terkirim tanpa invoice aktif
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Baris Barang</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(data.totals.totalLines)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Siap ditarik ke invoice
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Estimasi Nilai Tagihan (DPP)</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-primary">
              {formatRupiah(data.totals.totalEstimatedAmount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Berdasarkan harga di baris Surat Jalan
          </CardContent>
        </Card>
      </div>

      {data.rows.length === 0 ? (
        <EmptyState
          title="Semua Surat Jalan sudah ditagih"
          description="Tidak ada Surat Jalan berstatus Diposting/Terkirim yang belum masuk ke invoice."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>No. SJ</TableHead>
                    <TableHead>Tanggal</TableHead>
                    <TableHead className="text-right">Umur</TableHead>
                    <TableHead>Pelanggan</TableHead>
                    <TableHead>Gudang Asal</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Baris</TableHead>
                    <TableHead className="text-right">Estimasi Nilai</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs font-medium">
                        <Link
                          href={`/penjualan/surat-jalan/${r.id}`}
                          className="text-primary hover:underline"
                        >
                          {r.number ?? "-"}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {formatDate(r.date)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant={r.ageDays > 2 ? "warning" : "outline"}>
                          {r.ageDays} hr
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-sm">{r.customerName}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.customerCode}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{r.warehouseName}</TableCell>
                      <TableCell>
                        <DoStatusBadge status={r.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {r.unbilledLineCount}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        {formatRupiah(r.estimatedAmount)}
                      </TableCell>
                      <TableCell className="text-right">
                        {canCreateInvoice ? (
                          <Button asChild size="sm" variant="secondary">
                            <Link
                              href={`/penjualan/invoice/baru?customerId=${r.customerId}&doId=${r.id}`}
                            >
                              <Receipt className="h-3.5 w-3.5" />
                              Buat Invoice
                            </Link>
                          </Button>
                        ) : (
                          <Button asChild size="sm" variant="ghost">
                            <Link href={`/penjualan/surat-jalan/${r.id}`}>
                              Detail
                            </Link>
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
