import Link from "next/link";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lt,
  lte,
  or,
  type SQL,
} from "drizzle-orm";
import { Plus, Printer } from "lucide-react";
import { db } from "@/db";
import { customers, invoices } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate, formatRupiah, getJakartaDateParts } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
import { EmptyState } from "@/components/shared/empty-state";
import { InvoiceStatusBadge } from "@/components/shared/invoice-status-badge";
import { PageHeader } from "@/components/shared/page-header";
import { SearchFilterBar } from "@/components/shared/search-filter-bar";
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

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    customerId?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const { user, allowed } = await checkPagePermission("invoice.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const status = sp.status ?? "all";
  const customerId = sp.customerId?.trim() ?? "";
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : "";
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : "";
  const canWrite = hasPermission(user.roles, "invoice.write");
  const todayIso = getJakartaDateParts().isoDate;

  const customerList = await db.query.customers.findMany({
    columns: { id: true, code: true, name: true },
    orderBy: [asc(customers.code)],
  });

  const conditions: SQL[] = [];
  if (status === "overdue") {
    conditions.push(inArray(invoices.status, ["unpaid", "partial"]));
    conditions.push(lt(invoices.dueDate, todayIso));
  } else if (["draft", "unpaid", "partial", "paid", "cancelled"].includes(status)) {
    conditions.push(eq(invoices.status, status));
  }

  if (customerId && customerList.some((c) => c.id === customerId)) {
    conditions.push(eq(invoices.customerId, customerId));
  }
  if (from) {
    conditions.push(gte(invoices.date, from));
  }
  if (to) {
    conditions.push(lte(invoices.date, to));
  }

  if (q) {
    const matchingCustomers = await db
      .select({ id: customers.id })
      .from(customers)
      .where(or(ilike(customers.name, `%${q}%`), ilike(customers.code, `%${q}%`)));
    const custIds = matchingCustomers.map((c) => c.id);
    if (custIds.length > 0) {
      conditions.push(
        or(ilike(invoices.number, `%${q}%`), inArray(invoices.customerId, custIds))!
      );
    } else {
      conditions.push(ilike(invoices.number, `%${q}%`));
    }
  }

  const rows = await db.query.invoices.findMany({
    where: conditions.length > 0 ? and(...conditions) : undefined,
    with: {
      customer: { columns: { code: true, name: true } },
    },
    orderBy: [desc(invoices.date), desc(invoices.createdAt)],
  });

  function filterLink(nextStatus: string) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (customerId) p.set("customerId", customerId);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (nextStatus !== "all") p.set("status", nextStatus);
    const qs = p.toString();
    return qs ? `?${qs}` : "/penjualan/invoice";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoice Penjualan"
        description="Buat invoice dari satu atau beberapa Surat Jalan, hitung DPP/PPN presisi, pantau jatuh tempo, dan catat pembayaran (INV-1–INV-7)."
        actions={
          canWrite ? (
            <Button asChild>
              <Link href="/penjualan/invoice/baru">
                <Plus className="h-4 w-4" />
                Buat Invoice
              </Link>
            </Button>
          ) : undefined
        }
      />

      <SearchFilterBar
        placeholder="Cari nomor invoice atau nama pelanggan..."
        extraFilters={
          <div className="flex flex-wrap gap-1.5">
            {[
              { key: "all", label: "Semua" },
              { key: "draft", label: "Draft" },
              { key: "unpaid", label: "Belum Lunas" },
              { key: "partial", label: "Sebagian" },
              { key: "paid", label: "Lunas" },
              { key: "overdue", label: "Jatuh Tempo" },
              { key: "cancelled", label: "Batal" },
            ].map((tab) => (
              <Button
                key={tab.key}
                asChild
                size="sm"
                variant={status === tab.key ? "default" : "outline"}
              >
                <Link href={filterLink(tab.key)}>{tab.label}</Link>
              </Button>
            ))}
          </div>
        }
      />

      <form
        method="GET"
        className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-3"
      >
        {q ? <input type="hidden" name="q" value={q} /> : null}
        {status !== "all" ? (
          <input type="hidden" name="status" value={status} />
        ) : null}

        <div className="space-y-1 min-w-[200px] flex-1 max-w-xs">
          <label
            htmlFor="inv-filter-customer"
            className="text-xs font-medium text-muted-foreground"
          >
            Pelanggan
          </label>
          <select
            id="inv-filter-customer"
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
            htmlFor="inv-filter-from"
            className="text-xs font-medium text-muted-foreground"
          >
            Dari Tanggal
          </label>
          <Input
            id="inv-filter-from"
            name="from"
            type="date"
            defaultValue={from}
            className="h-9 w-40"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="inv-filter-to"
            className="text-xs font-medium text-muted-foreground"
          >
            Sampai Tanggal
          </label>
          <Input
            id="inv-filter-to"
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
          {q || customerId || from || to || status !== "all" ? (
            <Button asChild type="button" variant="ghost" size="sm">
              <Link href="/penjualan/invoice">Reset</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada Invoice"
          description="Buat Invoice baru dari Surat Jalan yang sudah dikirim atau tambahkan baris jasa non-stok."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No. Invoice</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Jatuh Tempo</TableHead>
                  <TableHead>Pelanggan</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Terbayar</TableHead>
                  <TableHead className="text-right">Sisa</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((inv) => {
                  const remaining = Math.max(0, inv.total - inv.paidAmount);
                  return (
                    <TableRow key={inv.id}>
                      <TableCell className="font-mono text-xs font-medium">
                        <Link
                          href={`/penjualan/invoice/${inv.id}`}
                          className="text-primary hover:underline"
                        >
                          {inv.number ?? "(Draft)"}
                        </Link>
                      </TableCell>
                      <TableCell className="tabular-nums text-xs">
                        {formatDate(inv.date)}
                      </TableCell>
                      <TableCell className="tabular-nums text-xs">
                        {formatDate(inv.dueDate)}
                      </TableCell>
                      <TableCell className="font-medium text-sm">
                        {inv.customer.name}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm">
                        {formatRupiah(inv.total)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                        {formatRupiah(inv.paidAmount)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-semibold text-sm">
                        {inv.status === "cancelled"
                          ? "-"
                          : formatRupiah(remaining)}
                      </TableCell>
                      <TableCell>
                        <InvoiceStatusBadge
                          status={inv.status}
                          dueDate={inv.dueDate}
                          todayIso={todayIso}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/penjualan/invoice/${inv.id}`}>Detail</Link>
                          </Button>
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            title="Cetak Invoice PDF"
                          >
                            <Link href={`/penjualan/invoice/${inv.id}/cetak`}>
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
