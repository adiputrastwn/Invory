import Link from "next/link";
import { and, asc, desc, eq, gte, ilike, inArray, lte, notInArray, or, type SQL } from "drizzle-orm";
import { Plus, Printer } from "lucide-react";
import { db } from "@/db";
import { customers, deliveryOrderLines, deliveryOrders, invoiceLines, invoices } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { isDoUnbilled } from "@/lib/do-status";
import { formatDate } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
import { DoStatusBadge } from "@/components/shared/do-status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SearchFilterBar } from "@/components/shared/search-filter-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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

export default async function DeliveryOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    customerId?: string;
    from?: string;
    to?: string;
    unbilled?: string;
  }>;
}) {
  const { user, allowed } = await checkPagePermission("do.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const status = sp.status ?? "all";
  const customerId = sp.customerId?.trim() ?? "";
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : "";
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : "";
  const unbilledOnly = sp.unbilled === "1";
  const canCreateDo = hasPermission(user.roles, "do.write");

  const [customerList, activeBilledRows] = await Promise.all([
    db.query.customers.findMany({
      columns: { id: true, code: true, name: true },
      orderBy: [asc(customers.code)],
    }),
    db
      .select({
        doId: deliveryOrderLines.doId,
        invoiceId: invoices.id,
        invoiceNumber: invoices.number,
      })
      .from(invoiceLines)
      .innerJoin(deliveryOrderLines, eq(invoiceLines.doLineId, deliveryOrderLines.id))
      .innerJoin(invoices, eq(invoiceLines.invoiceId, invoices.id))
      .where(eq(invoiceLines.isActive, true)),
  ]);

  const billedDoMap = new Map<string, { invoiceId: string; invoiceNumber: string | null }>();
  for (const r of activeBilledRows) {
    if (!billedDoMap.has(r.doId)) {
      billedDoMap.set(r.doId, {
        invoiceId: r.invoiceId,
        invoiceNumber: r.invoiceNumber,
      });
    }
  }

  const conditions: SQL[] = [];
  if (unbilledOnly) {
    conditions.push(inArray(deliveryOrders.status, ["posted", "delivered"]));
    if (billedDoMap.size > 0) {
      conditions.push(notInArray(deliveryOrders.id, Array.from(billedDoMap.keys())));
    }
  } else if (["draft", "posted", "delivered", "cancelled"].includes(status)) {
    conditions.push(eq(deliveryOrders.status, status));
  }

  if (customerId && customerList.some((c) => c.id === customerId)) {
    conditions.push(eq(deliveryOrders.customerId, customerId));
  }
  if (from) {
    conditions.push(gte(deliveryOrders.date, from));
  }
  if (to) {
    conditions.push(lte(deliveryOrders.date, to));
  }

  if (q) {
    const matchingCustomers = await db
      .select({ id: customers.id })
      .from(customers)
      .where(or(ilike(customers.name, `%${q}%`), ilike(customers.code, `%${q}%`)));
    const custIds = matchingCustomers.map((c) => c.id);

    const searchOrs: SQL[] = [
      ilike(deliveryOrders.number, `%${q}%`),
      ilike(deliveryOrders.driver, `%${q}%`),
      ilike(deliveryOrders.vehicle, `%${q}%`),
      ilike(deliveryOrders.customerPoRef, `%${q}%`),
    ];
    if (custIds.length > 0) {
      searchOrs.push(inArray(deliveryOrders.customerId, custIds));
    }
    conditions.push(or(...searchOrs)!);
  }

  const rows = await db.query.deliveryOrders.findMany({
    where: conditions.length > 0 ? and(...conditions) : undefined,
    with: {
      customer: { columns: { code: true, name: true } },
      warehouse: { columns: { name: true } },
      lines: { columns: { id: true } },
    },
    orderBy: [desc(deliveryOrders.date), desc(deliveryOrders.createdAt)],
  });

  function filterLink(opts: { status?: string; unbilled?: boolean }) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (customerId) p.set("customerId", customerId);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (opts.unbilled) {
      p.set("unbilled", "1");
    } else if (opts.status && opts.status !== "all") {
      p.set("status", opts.status);
    }
    const qs = p.toString();
    return qs ? `?${qs}` : "/penjualan/surat-jalan";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Surat Jalan (SJ)"
        description="Catat pengiriman barang ke pelanggan, kurangi stok atomik saat posting, konfirmasi penerimaan, dan cetak PDF 3 lembar (SJ-1–SJ-6)."
        actions={
          canCreateDo ? (
            <Button asChild>
              <Link href="/penjualan/surat-jalan/baru">
                <Plus className="h-4 w-4" />
                Buat Surat Jalan
              </Link>
            </Button>
          ) : undefined
        }
      />

      <SearchFilterBar
        placeholder="Cari nomor SJ, pelanggan, sopir, kendaraan, ref. PO..."
        extraFilters={
          <div className="flex flex-wrap gap-1.5">
            {[
              { key: "all", label: "Semua" },
              { key: "draft", label: "Draft" },
              { key: "posted", label: "Diposting" },
              { key: "delivered", label: "Terkirim" },
              { key: "cancelled", label: "Batal" },
            ].map((tab) => (
              <Button
                key={tab.key}
                asChild
                size="sm"
                variant={!unbilledOnly && status === tab.key ? "default" : "outline"}
              >
                <Link href={filterLink({ status: tab.key })}>{tab.label}</Link>
              </Button>
            ))}
            <Button
              asChild
              size="sm"
              variant={unbilledOnly ? "default" : "outline"}
            >
              <Link href={filterLink({ unbilled: true })}>Belum Ditagih</Link>
            </Button>
          </div>
        }
      />

      <form
        method="GET"
        className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-3"
      >
        {q ? <input type="hidden" name="q" value={q} /> : null}
        {unbilledOnly ? (
          <input type="hidden" name="unbilled" value="1" />
        ) : status !== "all" ? (
          <input type="hidden" name="status" value={status} />
        ) : null}

        <div className="space-y-1 min-w-[200px] flex-1 max-w-xs">
          <label
            htmlFor="filter-customer"
            className="text-xs font-medium text-muted-foreground"
          >
            Pelanggan
          </label>
          <select
            id="filter-customer"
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
          <label
            htmlFor="filter-from"
            className="text-xs font-medium text-muted-foreground"
          >
            Dari Tanggal
          </label>
          <Input
            id="filter-from"
            name="from"
            type="date"
            defaultValue={from}
            className="h-9 w-40"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="filter-to"
            className="text-xs font-medium text-muted-foreground"
          >
            Sampai Tanggal
          </label>
          <Input
            id="filter-to"
            name="to"
            type="date"
            defaultValue={to}
            className="h-9 w-40"
          />
        </div>

        <div className="flex items-center gap-2">
          <Button type="submit" variant="secondary" size="sm">
            Terapkan Filter
          </Button>
          {q || customerId || from || to || unbilledOnly || status !== "all" ? (
            <Button asChild type="button" variant="ghost" size="sm">
              <Link href="/penjualan/surat-jalan">Reset</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada Surat Jalan"
          description="Buat Surat Jalan baru untuk mencatat pengeluaran barang ke pelanggan."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No. SJ</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Pelanggan</TableHead>
                  <TableHead>Gudang Asal</TableHead>
                  <TableHead>Sopir / Kendaraan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const driverVehicle = [row.driver, row.vehicle]
                    .filter(Boolean)
                    .join(" · ");
                  const billedInfo = billedDoMap.get(row.id);
                  const unbilled = isDoUnbilled(row, Boolean(billedInfo));
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="font-mono text-xs font-medium">
                        <Link
                          href={`/penjualan/surat-jalan/${row.id}`}
                          className="text-primary hover:underline"
                        >
                          {row.number ?? "(Draft)"}
                        </Link>
                      </TableCell>
                      <TableCell className="tabular-nums text-xs">
                        {formatDate(row.date)}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-sm">{row.customer.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {row.lines.length} baris barang
                          {row.customerPoRef ? ` · PO Plg: ${row.customerPoRef}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{row.warehouse.name}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {driverVehicle || "-"}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <DoStatusBadge status={row.status} />
                          {unbilled ? (
                            <Badge variant="warning">Belum Ditagih</Badge>
                          ) : billedInfo ? (
                            <Link href={`/penjualan/invoice/${billedInfo.invoiceId}`}>
                              <Badge variant="outline" className="border-emerald-300 text-emerald-700 hover:bg-emerald-50">
                                {billedInfo.invoiceNumber ?? "Invoice Draft"}
                              </Badge>
                            </Link>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/penjualan/surat-jalan/${row.id}`}>
                              Detail
                            </Link>
                          </Button>
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            title="Cetak Surat Jalan"
                          >
                            <Link href={`/penjualan/surat-jalan/${row.id}/cetak`}>
                              <Printer className="h-4 w-4" />
                            </Link>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
