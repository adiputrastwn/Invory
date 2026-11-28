import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { items, suppliers, warehouses } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { getJakartaDateParts } from "@/lib/format";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { StockInForm } from "../stock-in-form";

export const dynamic = "force-dynamic";

export default async function NewStockInPage() {
  const { allowed } = await checkPagePermission("stock.write");
  if (!allowed) {
    return <AccessDenied />;
  }

  const [warehouseList, supplierList, itemList] = await Promise.all([
    db.query.warehouses.findMany({
      where: eq(warehouses.active, true),
      orderBy: [asc(warehouses.code)],
    }),
    db.query.suppliers.findMany({
      where: eq(suppliers.active, true),
      orderBy: [asc(suppliers.code)],
    }),
    db.query.items.findMany({
      where: eq(items.active, true),
      with: { units: true },
      orderBy: [asc(items.sku)],
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Buat Barang Masuk"
        description="Catat penambahan stok tanpa PO ke gudang."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/gudang/barang-masuk">
              <ArrowLeft className="h-4 w-4" />
              Kembali
            </Link>
          </Button>
        }
      />
      <StockInForm
        doc={null}
        warehouses={warehouseList}
        suppliers={supplierList}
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
              lastBuyPrice: u.lastBuyPrice,
            })),
        }))}
        defaultDate={getJakartaDateParts().isoDate}
        canWrite={true}
      />
    </div>
  );
}
