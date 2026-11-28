import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { companySettings, items, suppliers, warehouses } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { getJakartaDateParts } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { PoForm } from "../po-form";

export const dynamic = "force-dynamic";

export default async function NewPoPage() {
  const { user, allowed } = await checkPagePermission("po.write");
  if (!allowed) {
    return <AccessDenied />;
  }

  const [supplierList, warehouseList, itemList, settings] = await Promise.all([
    db.query.suppliers.findMany({
      where: eq(suppliers.active, true),
      orderBy: [asc(suppliers.code)],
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
    db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Buat Purchase Order Baru"
        description="Isi detail pemasok, gudang tujuan, dan barang yang dipesan."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/pembelian/po">
              <ArrowLeft className="h-4 w-4" />
              Kembali
            </Link>
          </Button>
        }
      />
      <PoForm
        doc={null}
        suppliers={supplierList}
        warehouses={warehouseList}
        items={itemList.map((i) => ({
          id: i.id,
          sku: i.sku,
          name: i.name,
          baseUnit: i.baseUnit,
          taxable: i.taxable,
          units: [...i.units]
            .sort((a, b) => Number(a.factor) - Number(b.factor))
            .map((u) => ({
              unit: u.unit,
              factor: fromScaledInt(toScaledInt(u.factor)),
              lastBuyPrice: u.lastBuyPrice,
            })),
        }))}
        taxSnapshotDefaults={{
          taxEnabled: settings?.taxEnabled ?? true,
          taxRate: settings?.taxRate ?? "12.00",
          dppNum: settings?.dppNum ?? 11,
          dppDen: settings?.dppDen ?? 12,
          priceIncludesTax: settings?.priceIncludesTax ?? false,
        }}
        defaultDate={getJakartaDateParts().isoDate}
        currentUserId={user.id}
        canWrite={true}
        canApprove={hasPermission(user.roles, "po.approve")}
        canReceiveStock={hasPermission(user.roles, "stock.write")}
      />
    </div>
  );
}
