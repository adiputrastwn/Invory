import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { customers, items } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { hasPermission } from "@/lib/rbac";
import { isCustomerUsed } from "@/lib/usage-checks";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { CustomerDetailClient } from "./customer-detail-client";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, allowed } = await checkPagePermission("master.customers.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const { id } = await params;
  const [customer, allItems] = await Promise.all([
    db.query.customers.findFirst({
      where: eq(customers.id, id),
      with: { specialPrices: true },
    }),
    db.query.items.findMany({
      where: eq(items.active, true),
      with: { units: true },
      orderBy: [asc(items.sku)],
    }),
  ]);

  if (!customer) {
    notFound();
  }

  const allItemsIncludingInactive = await db.query.items.findMany({
    with: { units: true },
  });
  const itemLookup = new Map(allItemsIncludingInactive.map((i) => [i.id, i]));

  const specialPrices = customer.specialPrices.map((sp) => {
    const item = itemLookup.get(sp.itemId);
    const unitRow = item?.units.find((u) => u.unit === sp.unit);
    return {
      itemId: sp.itemId,
      sku: item?.sku ?? "-",
      itemName: item?.name ?? "-",
      unit: sp.unit,
      defaultPrice: unitRow?.sellPrice ?? 0,
      specialPrice: sp.price,
    };
  });

  const used = await isCustomerUsed(customer.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${customer.code} — ${customer.name}`}
        description="Kelola profil pelanggan dan harga khusus penjualan."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/master/pelanggan">
              <ArrowLeft className="h-4 w-4" />
              Kembali ke Daftar
            </Link>
          </Button>
        }
      />
      <CustomerDetailClient
        customer={{
          id: customer.id,
          code: customer.code,
          name: customer.name,
          shipAddress: customer.shipAddress,
          billAddress: customer.billAddress,
          npwp: customer.npwp ?? "",
          termDays: customer.termDays,
          contactName: customer.contactName,
          contactPhone: customer.contactPhone,
          contactEmail: customer.contactEmail,
          active: customer.active,
          used,
        }}
        specialPrices={specialPrices}
        itemOptions={allItems.map((i) => ({
          id: i.id,
          sku: i.sku,
          name: i.name,
          units: [...i.units]
            .sort((a, b) => Number(a.factor) - Number(b.factor))
            .map((u) => ({ unit: u.unit, sellPrice: u.sellPrice })),
        }))}
        canWriteCustomer={hasPermission(user.roles, "master.customers.write")}
        canWritePrices={hasPermission(user.roles, "master.customer_prices.write")}
      />
    </div>
  );
}
