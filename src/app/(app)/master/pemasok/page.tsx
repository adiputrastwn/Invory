import Link from "next/link";
import { and, asc, eq, ilike, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { companySettings, suppliers } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { hasPermission } from "@/lib/rbac";
import { isSupplierUsed } from "@/lib/usage-checks";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { SearchFilterBar } from "@/components/shared/search-filter-bar";
import { Button } from "@/components/ui/button";
import { SuppliersClient } from "./suppliers-client";

export const dynamic = "force-dynamic";

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const { user, allowed } = await checkPagePermission("master.suppliers.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const status = sp.status ?? "all";

  const conditions: SQL[] = [];
  if (q) {
    conditions.push(
      or(
        ilike(suppliers.code, `%${q}%`),
        ilike(suppliers.name, `%${q}%`),
        ilike(suppliers.npwp, `%${q}%`)
      )!
    );
  }
  if (status === "active") conditions.push(eq(suppliers.active, true));
  if (status === "inactive") conditions.push(eq(suppliers.active, false));

  const [rows, settings] = await Promise.all([
    db.query.suppliers.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      orderBy: [asc(suppliers.code)],
    }),
    db.query.companySettings.findFirst({
      where: eq(companySettings.id, 1),
      columns: { defaultTermDays: true },
    }),
  ]);

  const enriched = await Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      address: r.address,
      npwp: r.npwp ?? "",
      termDays: r.termDays,
      contactName: r.contactName,
      contactPhone: r.contactPhone,
      contactEmail: r.contactEmail,
      active: r.active,
      used: await isSupplierUsed(r.id),
    }))
  );

  function filterLink(nextStatus: string) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (nextStatus !== "all") p.set("status", nextStatus);
    const qs = p.toString();
    return qs ? `?${qs}` : "/master/pemasok";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Master Pemasok"
        description="Kelola data pemasok barang, NPWP, termin, dan kontak."
      />

      <SearchFilterBar
        placeholder="Cari kode, nama, atau NPWP pemasok..."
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

      <SuppliersClient
        rows={enriched}
        defaultTermDays={settings?.defaultTermDays ?? 30}
        canWrite={hasPermission(user.roles, "master.suppliers.write")}
      />
    </div>
  );
}
