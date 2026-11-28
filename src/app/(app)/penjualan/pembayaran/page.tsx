import Link from "next/link";
import { and, desc, eq, gte, ilike, inArray, lte, or, type SQL } from "drizzle-orm";
import { Printer } from "lucide-react";
import { db } from "@/db";
import { customers, invoices, payments } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate, formatRupiah, getJakartaDateParts } from "@/lib/format";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "@/lib/invoice-status";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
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
import {
  DeletePaymentButton,
  RecordPaymentButton,
} from "./payment-actions-client";

export const dynamic = "force-dynamic";

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    method?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const { user, allowed } = await checkPagePermission("payment.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const method = sp.method ?? "all";
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : "";
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : "";
  const canWrite = hasPermission(user.roles, "payment.write");

  const conditions: SQL[] = [];
  if (["transfer", "tunai", "giro"].includes(method)) {
    conditions.push(eq(payments.method, method));
  }
  if (from) {
    conditions.push(gte(payments.date, from));
  }
  if (to) {
    conditions.push(lte(payments.date, to));
  }

  if (q) {
    const matchingCustomers = await db
      .select({ id: customers.id })
      .from(customers)
      .where(or(ilike(customers.name, `%${q}%`), ilike(customers.code, `%${q}%`)));
    const custIds = matchingCustomers.map((c) => c.id);

    const matchingInvoices = await db
      .select({ id: invoices.id })
      .from(invoices)
      .where(
        custIds.length > 0
          ? or(ilike(invoices.number, `%${q}%`), inArray(invoices.customerId, custIds))
          : ilike(invoices.number, `%${q}%`)
      );
    const invIds = matchingInvoices.map((i) => i.id);

    const searchOrs: SQL[] = [
      ilike(payments.number, `%${q}%`),
      ilike(payments.reference, `%${q}%`),
    ];
    if (invIds.length > 0) {
      searchOrs.push(inArray(payments.invoiceId, invIds));
    }
    conditions.push(or(...searchOrs)!);
  }

  const [rows, openInvoices] = await Promise.all([
    db.query.payments.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      with: {
        invoice: {
          columns: { id: true, number: true },
          with: { customer: { columns: { name: true } } },
        },
        createdByUser: { columns: { name: true } },
      },
      orderBy: [desc(payments.date), desc(payments.createdAt)],
    }),
    canWrite
      ? db.query.invoices.findMany({
          where: inArray(invoices.status, ["unpaid", "partial"]),
          with: { customer: { columns: { name: true } } },
          orderBy: [desc(invoices.date), desc(invoices.createdAt)],
        })
      : Promise.resolve([]),
  ]);

  function filterLink(nextMethod: string) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (nextMethod !== "all") p.set("method", nextMethod);
    const qs = p.toString();
    return qs ? `?${qs}` : "/penjualan/pembayaran";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pembayaran & Kuitansi"
        description="Catat penerimaan pembayaran piutang (penuh atau cicilan), cetak kuitansi resmi A5, dan pantau metode bayar (PAY-1–PAY-5)."
        actions={
          canWrite ? (
            <RecordPaymentButton
              openInvoices={openInvoices.map((inv) => ({
                id: inv.id,
                number: inv.number ?? "-",
                customerName: inv.customer.name,
                total: inv.total,
                paidAmount: inv.paidAmount,
              }))}
              defaultDate={getJakartaDateParts().isoDate}
            />
          ) : undefined
        }
      />

      <SearchFilterBar
        placeholder="Cari no. kuitansi, no. invoice, pelanggan, atau referensi..."
        extraFilters={
          <div className="flex flex-wrap gap-1.5">
            <Button
              asChild
              size="sm"
              variant={method === "all" ? "default" : "outline"}
            >
              <Link href={filterLink("all")}>Semua Metode</Link>
            </Button>
            {PAYMENT_METHODS.map((m) => (
              <Button
                key={m}
                asChild
                size="sm"
                variant={method === m ? "default" : "outline"}
              >
                <Link href={filterLink(m)}>{PAYMENT_METHOD_LABELS[m]}</Link>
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
        {method !== "all" ? (
          <input type="hidden" name="method" value={method} />
        ) : null}

        <div className="space-y-1">
          <label
            htmlFor="pay-filter-from"
            className="text-xs font-medium text-muted-foreground"
          >
            Dari Tanggal
          </label>
          <Input
            id="pay-filter-from"
            name="from"
            type="date"
            defaultValue={from}
            className="h-9 w-40"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="pay-filter-to"
            className="text-xs font-medium text-muted-foreground"
          >
            Sampai Tanggal
          </label>
          <Input
            id="pay-filter-to"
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
          {q || from || to || method !== "all" ? (
            <Button asChild type="button" variant="ghost" size="sm">
              <Link href="/penjualan/pembayaran">Reset</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada Pembayaran tercatat"
          description="Catat pembayaran dari invoice yang sudah terbit untuk menerbitkan kuitansi pembayaran."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No. Kuitansi</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>No. Invoice</TableHead>
                  <TableHead>Pelanggan</TableHead>
                  <TableHead>Metode</TableHead>
                  <TableHead>Referensi</TableHead>
                  <TableHead className="text-right">Nominal</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs font-semibold">
                      {p.number}
                    </TableCell>
                    <TableCell className="tabular-nums text-xs">
                      {formatDate(p.date)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      <Link
                        href={`/penjualan/invoice/${p.invoice.id}`}
                        className="text-primary hover:underline"
                      >
                        {p.invoice.number}
                      </Link>
                    </TableCell>
                    <TableCell className="font-medium text-sm">
                      {p.invoice.customer.name}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {PAYMENT_METHOD_LABELS[p.method as PaymentMethod] ?? p.method}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {p.reference || "-"}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatRupiah(p.amount)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          asChild
                          variant="ghost"
                          size="sm"
                          title="Cetak Kuitansi A5"
                        >
                          <Link href={`/penjualan/pembayaran/${p.id}/cetak`}>
                            <Printer className="h-4 w-4" />
                          </Link>
                        </Button>
                        {canWrite ? (
                          <DeletePaymentButton id={p.id} number={p.number} />
                        ) : null}
                      </div>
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
