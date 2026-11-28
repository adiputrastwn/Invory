import Link from "next/link";
import { asc } from "drizzle-orm";
import { Download } from "lucide-react";
import { db } from "@/db";
import { suppliers } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate, formatNumber, formatQty, formatRupiah } from "@/lib/format";
import { queryPurchasingReport } from "@/lib/report-queries";
import { AccessDenied } from "@/components/shared/access-denied";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PoStatusBadge } from "@/components/shared/po-status-badge";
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

export default async function PurchasingReportPage({
  searchParams,
}: {
  searchParams: Promise<{
    supplierId?: string;
    from?: string;
    to?: string;
    status?: string;
    view?: string;
  }>;
}) {
  const { allowed } = await checkPagePermission("report.purchasing");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const supplierId = sp.supplierId?.trim() ?? "";
  const status = sp.status?.trim() || "outstanding";
  const activeView = sp.view === "lines" ? "lines" : "po";

  const [supplierList, data] = await Promise.all([
    db.query.suppliers.findMany({
      columns: { id: true, code: true, name: true },
      orderBy: [asc(suppliers.code)],
    }),
    queryPurchasingReport({
      supplierId,
      from: sp.from,
      to: sp.to,
      status,
    }),
  ]);

  function buildQs(overrideView?: string) {
    const p = new URLSearchParams();
    p.set("status", data.status);
    if (supplierId) p.set("supplierId", supplierId);
    if (data.from) p.set("from", data.from);
    if (data.to) p.set("to", data.to);
    p.set("view", overrideView ?? activeView);
    return p.toString();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Pembelian & PO Outstanding"
        description="Pantau nilai pembelian ke pemasok serta rincian PO yang masih menunggu penerimaan barang (R-6)."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={`/api/export/pembelian?${buildQs()}`}>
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
            <div className="space-y-1 lg:col-span-2">
              <label className="text-xs font-medium text-muted-foreground">
                Pemasok
              </label>
              <select
                name="supplierId"
                defaultValue={supplierId}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Semua Pemasok</option>
                {supplierList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Status PO
              </label>
              <select
                name="status"
                defaultValue={data.status}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="outstanding">Outstanding (Open & Sebagian)</option>
                <option value="all">Semua Status</option>
                <option value="open">Open</option>
                <option value="partial">Diterima Sebagian</option>
                <option value="received">Diterima Penuh</option>
                <option value="closed">Ditutup</option>
                <option value="pending_approval">Menunggu Persetujuan</option>
                <option value="draft">Draft</option>
                <option value="cancelled">Dibatalkan</option>
              </select>
            </div>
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
            <div className="flex items-end gap-2">
              <Button type="submit" variant="secondary">
                Tampilkan
              </Button>
              {supplierId || sp.from || sp.to || sp.status ? (
                <Button asChild type="button" variant="ghost" size="sm">
                  <Link href="/laporan/pembelian">Reset</Link>
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total PO Terfilter</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(data.totals.poCount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Sesuai filter aktif
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>PO Outstanding</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(data.totals.outstandingCount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Open & diterima sebagian
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>PO Terlambat Datang</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-amber-700">
              {formatNumber(data.totals.lateCount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Melewati estimasi datang
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Nilai PO</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-primary">
              {formatRupiah(data.totals.totalValue)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Tidak termasuk PO dibatalkan
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center gap-2">
        <Button
          asChild
          size="sm"
          variant={activeView === "po" ? "default" : "outline"}
        >
          <Link href={`/laporan/pembelian?${buildQs("po")}`}>
            Ringkasan PO ({data.poRows.length})
          </Link>
        </Button>
        <Button
          asChild
          size="sm"
          variant={activeView === "lines" ? "default" : "outline"}
        >
          <Link href={`/laporan/pembelian?${buildQs("lines")}`}>
            Rincian Baris Outstanding ({data.outstandingLineRows.length})
          </Link>
        </Button>
      </div>

      {activeView === "lines" ? (
        data.outstandingLineRows.length === 0 ? (
          <EmptyState
            title="Tidak ada baris PO outstanding"
            description="Semua PO terbuka sudah diterima penuh atau tidak cocok dengan filter."
          />
        ) : (
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>No. PO</TableHead>
                      <TableHead>Est. Datang</TableHead>
                      <TableHead>Pemasok</TableHead>
                      <TableHead>Gudang</TableHead>
                      <TableHead>SKU · Nama Barang</TableHead>
                      <TableHead className="text-right">Dipesan</TableHead>
                      <TableHead className="text-right">Diterima</TableHead>
                      <TableHead className="text-right">Sisa</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.outstandingLineRows.map((line) => (
                      <TableRow key={line.id}>
                        <TableCell className="font-mono text-xs font-medium">
                          <Link
                            href={`/pembelian/po/${line.poId}`}
                            className="text-primary hover:underline"
                          >
                            {line.poNumber ?? "-"}
                          </Link>
                        </TableCell>
                        <TableCell className="text-xs tabular-nums">
                          <div className="flex items-center gap-1.5">
                            <span>
                              {line.expectedDate
                                ? formatDate(line.expectedDate)
                                : "-"}
                            </span>
                            {line.isLate ? (
                              <Badge variant="warning">Terlambat</Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">{line.supplierName}</TableCell>
                        <TableCell className="text-xs">{line.warehouseName}</TableCell>
                        <TableCell>
                          <div className="font-medium text-sm">{line.itemName}</div>
                          <div className="font-mono text-xs text-muted-foreground">
                            {line.sku}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {formatQty(line.orderedBaseQty)} {line.baseUnit}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                          {formatQty(line.receivedBaseQty)} {line.baseUnit}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-bold text-amber-700">
                          {formatQty(line.remainingBaseQty)} {line.baseUnit}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )
      ) : data.poRows.length === 0 ? (
        <EmptyState
          title="Tidak ada Purchase Order"
          description="Belum ada Purchase Order yang sesuai dengan filter yang dipilih."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>No. PO</TableHead>
                    <TableHead>Tanggal</TableHead>
                    <TableHead>Est. Datang</TableHead>
                    <TableHead>Pemasok</TableHead>
                    <TableHead>Gudang</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Diterima / Dipesan</TableHead>
                    <TableHead className="text-right">Sisa</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.poRows.map((po) => (
                    <TableRow key={po.id}>
                      <TableCell className="font-mono text-xs font-medium">
                        <Link
                          href={`/pembelian/po/${po.id}`}
                          className="text-primary hover:underline"
                        >
                          {po.number ?? "(Draft)"}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {formatDate(po.date)}
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <span>
                            {po.expectedDate ? formatDate(po.expectedDate) : "-"}
                          </span>
                          {po.isLate ? (
                            <Badge variant="warning">Terlambat</Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-sm">{po.supplierName}</div>
                        <div className="text-xs text-muted-foreground">
                          {po.supplierCode}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">{po.warehouseName}</TableCell>
                      <TableCell>
                        <PoStatusBadge status={po.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatQty(po.receivedBaseQty)} /{" "}
                        {formatQty(po.orderedBaseQty)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs font-medium">
                        {formatQty(po.remainingBaseQty)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">
                        {formatRupiah(po.total)}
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
