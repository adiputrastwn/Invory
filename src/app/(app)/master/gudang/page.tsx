import { asc, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { warehouses } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { hasPermission } from "@/lib/rbac";
import { isWarehouseUsed } from "@/lib/usage-checks";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { SearchFilterBar } from "@/components/shared/search-filter-bar";
import { WarehousesClient } from "./warehouses-client";

export const dynamic = "force-dynamic";

export default async function WarehousesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { user, allowed } = await checkPagePermission("master.warehouses.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";

  const rows = await db.query.warehouses.findMany({
    where: q
      ? or(ilike(warehouses.code, `%${q}%`), ilike(warehouses.name, `%${q}%`))
      : undefined,
    orderBy: [asc(warehouses.code)],
  });

  const enriched = await Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      address: r.address,
      active: r.active,
      used: await isWarehouseUsed(r.id),
    }))
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Master Gudang"
        description="Kelola lokasi gudang penyimpanan stok barang."
      />
      <SearchFilterBar placeholder="Cari kode atau nama gudang..." />
      <WarehousesClient
        rows={enriched}
        canWrite={hasPermission(user.roles, "master.warehouses.write")}
      />
    </div>
  );
}
