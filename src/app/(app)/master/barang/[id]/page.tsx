import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { items, stockBalances, stockDocLines, warehouses } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { hasPermission } from "@/lib/rbac";
import { isItemUsed } from "@/lib/usage-checks";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { ItemDetailClient } from "./item-detail-client";

export const dynamic = "force-dynamic";

export default async function ItemDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, allowed } = await checkPagePermission("master.items.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const { id } = await params;
  const item = await db.query.items.findFirst({
    where: eq(items.id, id),
    with: {
      units: true,
    },
  });

  if (!item) {
    notFound();
  }

  const [itemUsed, usedUnitRows, balances] = await Promise.all([
    isItemUsed(item.id),
    db
      .selectDistinct({ unit: stockDocLines.unit })
      .from(stockDocLines)
      .where(eq(stockDocLines.itemId, item.id)),
    db
      .select({
        warehouseId: stockBalances.warehouseId,
        warehouseCode: warehouses.code,
        warehouseName: warehouses.name,
        qty: stockBalances.qty,
      })
      .from(stockBalances)
      .innerJoin(warehouses, eq(stockBalances.warehouseId, warehouses.id))
      .where(eq(stockBalances.itemId, item.id))
      .orderBy(asc(warehouses.code)),
  ]);

  const usedUnitsSet = new Set(usedUnitRows.map((u) => u.unit));
  const sortedUnits = [...item.units]
    .sort((a, b) => Number(a.factor) - Number(b.factor))
    .map((u) => ({
      ...u,
      usedInTransactions: usedUnitsSet.has(u.unit),
    }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${item.sku} — ${item.name}`}
        description="Detail barang, pengaturan multi-satuan, dan ringkasan stok per gudang."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/master/barang">
              <ArrowLeft className="h-4 w-4" />
              Kembali ke Daftar
            </Link>
          </Button>
        }
      />
      <ItemDetailClient
        item={{
          id: item.id,
          sku: item.sku,
          name: item.name,
          category: item.category,
          baseUnit: item.baseUnit,
          minStock: item.minStock,
          taxable: item.taxable,
          active: item.active,
          usedInTransactions: itemUsed,
        }}
        units={sortedUnits}
        stockBalances={balances}
        canWrite={hasPermission(user.roles, "master.items.write")}
      />
    </div>
  );
}
