import Link from "next/link";
import { Download } from "lucide-react";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDateTime } from "@/lib/format";
import { queryAuditLogs } from "@/lib/report-queries";
import { AccessDenied } from "@/components/shared/access-denied";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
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

const PAGE_SIZE = 25;

const ENTITY_OPTIONS = [
  { value: "items", label: "items (Barang)" },
  { value: "item_units", label: "item_units (Satuan)" },
  { value: "warehouses", label: "warehouses (Gudang)" },
  { value: "customers", label: "customers (Pelanggan)" },
  { value: "customer_prices", label: "customer_prices (Harga Khusus)" },
  { value: "suppliers", label: "suppliers (Pemasok)" },
  { value: "purchase_orders", label: "purchase_orders (PO)" },
  { value: "stock_docs", label: "stock_docs (Dokumen Stok)" },
  { value: "delivery_orders", label: "delivery_orders (Surat Jalan)" },
  { value: "invoices", label: "invoices (Invoice)" },
  { value: "payments", label: "payments (Pembayaran)" },
  { value: "company_settings", label: "company_settings (Pengaturan)" },
  { value: "users", label: "users (Pengguna)" },
];

function getEntityHref(entity: string, entityId: string): string | null {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entityId)) {
    return null;
  }
  switch (entity) {
    case "purchase_orders":
      return `/pembelian/po/${entityId}`;
    case "delivery_orders":
      return `/penjualan/surat-jalan/${entityId}`;
    case "invoices":
      return `/penjualan/invoice/${entityId}`;
    case "items":
      return `/master/barang/${entityId}`;
    case "customers":
      return `/master/pelanggan/${entityId}`;
    default:
      return null;
  }
}

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    entity?: string;
    action?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}) {
  const { allowed } = await checkPagePermission("settings.audit.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const entity = sp.entity?.trim() ?? "";
  const action = sp.action?.trim() ?? "";
  const from = sp.from?.trim() ?? "";
  const to = sp.to?.trim() ?? "";
  const page = Math.max(1, Number(sp.page ?? "1") || 1);

  const { total, rows: logs } = await queryAuditLogs({
    q,
    entity,
    action,
    from,
    to,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function buildParams(extraPage?: number) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (entity) params.set("entity", entity);
    if (action) params.set("action", action);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (extraPage) params.set("page", String(extraPage));
    return params.toString();
  }

  const exportQs = buildParams();
  const exportHref = exportQs
    ? `/api/export/audit-log?${exportQs}`
    : "/api/export/audit-log";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        description="Catatan aktivitas perubahan data master, pengguna, pengaturan pajak, transaksi stok, pembelian, dan penjualan (SYS-4)."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={exportHref}>
              <Download className="h-4 w-4" />
              Ekspor CSV
            </a>
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-5">
          <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <Input
              name="q"
              defaultValue={q}
              placeholder="Cari aksi / entitas / ID..."
              className="lg:col-span-2"
            />
            <select
              name="entity"
              defaultValue={entity}
              aria-label="Filter entitas"
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="">Semua Entitas</option>
              {ENTITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <Input
              name="action"
              defaultValue={action}
              placeholder="Filter aksi (mis. post_invoice)"
            />
            <Input name="from" type="date" defaultValue={from} aria-label="Dari tanggal" />
            <div className="flex gap-2">
              <Input name="to" type="date" defaultValue={to} aria-label="Sampai tanggal" />
              <Button type="submit" variant="secondary">
                Filter
              </Button>
              {q || entity || action || from || to ? (
                <Button asChild type="button" variant="ghost" size="sm">
                  <Link href="/pengaturan/audit-log">Reset</Link>
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      {logs.length === 0 ? (
        <EmptyState
          title="Tidak ada catatan audit"
          description="Belum ada aktivitas yang sesuai dengan filter yang dipilih."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Waktu (WIB)</TableHead>
                  <TableHead>Pengguna</TableHead>
                  <TableHead>Aksi</TableHead>
                  <TableHead>Entitas</TableHead>
                  <TableHead>ID Entitas</TableHead>
                  <TableHead>Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((row) => {
                  const href = getEntityHref(row.entity, row.entityId);
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap text-xs tabular-nums">
                        {formatDateTime(row.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm font-medium">{row.userName ?? "Sistem"}</div>
                        {row.userEmail ? (
                          <div className="text-xs text-muted-foreground">{row.userEmail}</div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{row.action}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{row.entity}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground max-w-[160px] truncate">
                        {href ? (
                          <Link href={href} className="text-primary hover:underline">
                            {row.entityId}
                          </Link>
                        ) : (
                          row.entityId
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs">
                        {row.data ? (
                          <details className="text-xs">
                            <summary className="cursor-pointer font-medium text-primary hover:underline">
                              Lihat JSON
                            </summary>
                            <pre className="mt-1.5 max-h-48 overflow-auto rounded bg-slate-900 p-2 text-[11px] text-slate-100">
                              {JSON.stringify(row.data, null, 2)}
                            </pre>
                          </details>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            Halaman {page} dari {totalPages} ({total} catatan)
          </span>
          <div className="flex gap-2">
            {page > 1 ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`?${buildParams(page - 1)}`}>Sebelumnya</Link>
              </Button>
            ) : null}
            {page < totalPages ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`?${buildParams(page + 1)}`}>Berikutnya</Link>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
