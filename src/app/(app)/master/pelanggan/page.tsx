import Link from "next/link";
import { and, asc, eq, ilike, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { companySettings, customers } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SearchFilterBar } from "@/components/shared/search-filter-bar";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CreateCustomerDialog } from "./create-customer-dialog";

export const dynamic = "force-dynamic";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const { user, allowed } = await checkPagePermission("master.customers.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const status = sp.status ?? "all";
  const canWrite = hasPermission(user.roles, "master.customers.write");

  const conditions: SQL[] = [];
  if (q) {
    conditions.push(
      or(
        ilike(customers.code, `%${q}%`),
        ilike(customers.name, `%${q}%`),
        ilike(customers.npwp, `%${q}%`)
      )!
    );
  }
  if (status === "active") conditions.push(eq(customers.active, true));
  if (status === "inactive") conditions.push(eq(customers.active, false));

  const [rows, settings] = await Promise.all([
    db.query.customers.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      with: { specialPrices: true },
      orderBy: [asc(customers.code)],
    }),
    db.query.companySettings.findFirst({
      where: eq(companySettings.id, 1),
      columns: { defaultTermDays: true },
    }),
  ]);

  function filterLink(nextStatus: string) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (nextStatus !== "all") p.set("status", nextStatus);
    const qs = p.toString();
    return qs ? `?${qs}` : "/master/pelanggan";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Master Pelanggan & Harga Khusus"
        description="Kelola profil pelanggan, termin piutang, dan daftar harga khusus per barang & satuan."
        actions={
          canWrite ? (
            <CreateCustomerDialog defaultTermDays={settings?.defaultTermDays ?? 30} />
          ) : undefined
        }
      />

      <SearchFilterBar
        placeholder="Cari kode, nama, atau NPWP pelanggan..."
        extraFilters={
          <div className="flex gap-1.5">
            {[
              { key: "all", label: "Semua" },
              { key: "active", label: "Aktif" },
              { key: "inactive", label: "Nonaktif" },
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

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada data pelanggan"
          description="Tambahkan pelanggan untuk mencatat alamat kirim, termin, dan harga khusus."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kode</TableHead>
                  <TableHead>Nama Pelanggan</TableHead>
                  <TableHead>Kontak</TableHead>
                  <TableHead>NPWP</TableHead>
                  <TableHead className="text-right">Termin</TableHead>
                  <TableHead>Harga Khusus</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-mono text-xs font-semibold">
                      <Link
                        href={`/master/pelanggan/${c.id}`}
                        className="text-primary hover:underline"
                      >
                        {c.code}
                      </Link>
                    </TableCell>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {c.contactName || "-"}
                      {c.contactPhone ? ` · ${c.contactPhone}` : ""}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {c.npwp || "-"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {c.termDays} hari
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {c.specialPrices.length} harga
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <StatusBadge active={c.active} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/master/pelanggan/${c.id}`}>Buka</Link>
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
