import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { items, stockBalances, stockDocs, warehouses } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { getJakartaDateParts } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { OpnameForm } from "../opname-form";

export const dynamic = "force-dynamic";

export default async function OpnameDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, allowed } = await checkPagePermission("stock.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const { id } = await params;
  const doc = await db.query.stockDocs.findFirst({
    where: and(eq(stockDocs.id, id), eq(stockDocs.type, "ADJUST")),
    with: {
      lines: true,
      postedByUser: { columns: { name: true } },
      cancelledByUser: { columns: { name: true } },
    },
  });

  if (!doc) {
    notFound();
  }

  const [warehouseList, itemList, balRows] = await Promise.all([
    db.query.warehouses.findMany({ orderBy: [asc(warehouses.code)] }),
    db.query.items.findMany({
      with: { units: true },
      orderBy: [asc(items.sku)],
    }),
    db
      .select()
      .from(stockBalances)
      .where(eq(stockBalances.warehouseId, doc.warehouseId)),
  ]);

  const initialBalances = Object.fromEntries(
    balRows.map((b) => [b.itemId, fromScaledInt(toScaledInt(b.qty))])
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Stock Opname ${doc.number ?? "(Draft)"}`}
        description="Detail dokumen penyesuaian / stock opname."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/gudang/opname">
              <ArrowLeft className="h-4 w-4" />
              Kembali ke Daftar
            </Link>
          </Button>
        }
      />
      <OpnameForm
        doc={{
          id: doc.id,
          number: doc.number,
          date: doc.date,
          warehouseId: doc.warehouseId,
          status: doc.status,
          reason: doc.reason,
          note: doc.note,
          version: doc.version,
          postedByName: doc.postedByUser?.name ?? null,
          postedAt: doc.postedAt ? doc.postedAt.toISOString() : null,
          cancelledByName: doc.cancelledByUser?.name ?? null,
          cancelledAt: doc.cancelledAt ? doc.cancelledAt.toISOString() : null,
          cancelReason: doc.cancelReason ?? null,
          lines: doc.lines.map((l) => ({
            itemId: l.itemId,
            systemBaseQty: l.systemBaseQty,
            physicalBaseQty: l.physicalBaseQty,
            diffBaseQty: fromScaledInt(toScaledInt(l.baseQty)),
            countBreakdown: l.countBreakdown,
          })),
        }}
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
        canWrite={hasPermission(user.roles, "stock.write")}
      />
    </div>
  );
}
