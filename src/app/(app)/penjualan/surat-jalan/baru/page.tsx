import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { customers, items, stockBalances, warehouses } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { getJakartaDateParts } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { DoForm } from "../do-form";

export const dynamic = "force-dynamic";

export default async function NewDeliveryOrderPage() {
  const { user, allowed } = await checkPagePermission("do.write");
  if (!allowed) {
    return <AccessDenied />;
  }

  const [customerList, warehouseList, itemList, balanceList] = await Promise.all([
    db.query.customers.findMany({
      where: eq(customers.active, true),
      orderBy: [asc(customers.code)],
    }),
    db.query.warehouses.findMany({
      where: eq(warehouses.active, true),
      orderBy: [asc(warehouses.code)],
    }),
    db.query.items.findMany({
      where: eq(items.active, true),
      with: { units: true },
      orderBy: [asc(items.sku)],
    }),
    db.select().from(stockBalances),
  ]);

  const stockBalancesMap: Record<string, string> = {};
  for (const b of balanceList) {
    stockBalancesMap[`${b.itemId}::${b.warehouseId}`] = fromScaledInt(
      toScaledInt(b.qty)
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Buat Surat Jalan Baru"
        description="Siapkan pengiriman barang ke pelanggan berdasarkan stok gudang dan harga jual default."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/penjualan/surat-jalan">
              <ArrowLeft className="h-4 w-4" />
              Kembali ke Daftar
            </Link>
          </Button>
        }
      />

      <DoForm
        doc={null}
        customers={customerList.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          shipAddress: c.shipAddress,
          contactName: c.contactName,
          contactPhone: c.contactPhone,
        }))}
        warehouses={warehouseList.map((w) => ({
          id: w.id,
          code: w.code,
          name: w.name,
        }))}
        items={itemList.map((i) => ({
          id: i.id,
          sku: i.sku,
          name: i.name,
          baseUnit: i.baseUnit,
          units: [...i.units]
            .sort((a, b) => Number(a.factor) - Number(b.factor))
            .map((u) => ({
              unit: u.unit,
              factor: fromScaledInt(toScaledInt(u.factor)),
              sellPrice: u.sellPrice,
            })),
        }))}
        stockBalancesMap={stockBalancesMap}
        defaultDate={getJakartaDateParts().isoDate}
        canWrite={hasPermission(user.roles, "do.write")}
        canDeliver={hasPermission(user.roles, "do.deliver")}
      />
    </div>
  );
}
