import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { items, stockBalances, warehouses } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { getJakartaDateParts } from "@/lib/format";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { TransferForm } from "../transfer-form";

export const dynamic = "force-dynamic";

export default async function NewTransferPage() {
  const { allowed } = await checkPagePermission("stock.write");
  if (!allowed) {
    return <AccessDenied />;
  }

  const [warehouseList, itemList] = await Promise.all([
    db.query.warehouses.findMany({
      where: eq(warehouses.active, true),
      orderBy: [asc(warehouses.code)],
    }),
    db.query.items.findMany({
      where: eq(items.active, true),
      with: { units: true },
      orderBy: [asc(items.sku)],
    }),
  ]);

  const firstWhId = warehouseList[0]?.id;
  const balRows = firstWhId
    ? await db
        .select()
        .from(stockBalances)
        .where(eq(stockBalances.warehouseId, firstWhId))
    : [];
  const initialBalances = Object.fromEntries(
    balRows.map((b) => [b.itemId, fromScaledInt(toScaledInt(b.qty))])
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Buat Transfer Antar Gudang"
        description="Catat perpindahan stok dari gudang asal ke gudang tujuan."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/gudang/transfer">
              <ArrowLeft className="h-4 w-4" />
              Kembali
            </Link>
          </Button>
        }
      />
      <TransferForm
        doc={null}
        warehouses={warehouseList}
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
        initialBalances={initialBalances}
        defaultDate={getJakartaDateParts().isoDate}
        canWrite={true}
      />
    </div>
  );
}
