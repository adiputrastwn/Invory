import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { stockDocs } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { getJakartaDateParts } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { GrForm } from "../gr-form";

export const dynamic = "force-dynamic";

export default async function GrDetailPage({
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
    where: and(eq(stockDocs.id, id), eq(stockDocs.type, "GR")),
    with: {
      po: { columns: { id: true, number: true } },
      supplier: { columns: { name: true } },
      warehouse: { columns: { name: true } },
      postedByUser: { columns: { name: true } },
      cancelledByUser: { columns: { name: true } },
      lines: {
        with: {
          item: {
            with: { units: true },
          },
          poLine: {
            columns: { baseQty: true, receivedBaseQty: true },
          },
        },
      },
    },
  });

  if (!doc) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Penerimaan Barang ${doc.number ?? "(Draft)"}`}
        description="Detail dokumen penerimaan barang dari Purchase Order."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/pembelian/penerimaan">
              <ArrowLeft className="h-4 w-4" />
              Kembali ke Daftar
            </Link>
          </Button>
        }
      />
      <GrForm
        doc={{
          id: doc.id,
          number: doc.number,
          poId: doc.poId ?? "",
          poNumber: doc.po?.number ?? null,
          supplierName: doc.supplier?.name ?? "-",
          warehouseName: doc.warehouse?.name ?? "-",
          date: doc.date,
          status: doc.status,
          note: doc.note,
          version: doc.version,
          postedByName: doc.postedByUser?.name ?? null,
          postedAt: doc.postedAt ? doc.postedAt.toISOString() : null,
          cancelledByName: doc.cancelledByUser?.name ?? null,
          cancelledAt: doc.cancelledAt ? doc.cancelledAt.toISOString() : null,
          cancelReason: doc.cancelReason ?? null,
          lines: doc.lines.map((l) => ({
            poLineId: l.poLineId ?? "",
            itemId: l.itemId,
            sku: l.item.sku,
            itemName: l.item.name,
            baseUnit: l.item.baseUnit,
            unit: l.unit,
            qty: fromScaledInt(toScaledInt(l.qty)),
            factor: fromScaledInt(toScaledInt(l.factor)),
            baseQty: fromScaledInt(toScaledInt(l.baseQty)),
            cost: l.cost,
            orderedBaseQty: fromScaledInt(toScaledInt(l.poLine?.baseQty ?? l.baseQty)),
            poReceivedBaseQty: fromScaledInt(
              toScaledInt(l.poLine?.receivedBaseQty ?? "0")
            ),
            units: [...l.item.units]
              .sort((a, b) => Number(a.factor) - Number(b.factor))
              .map((u) => ({
                unit: u.unit,
                factor: fromScaledInt(toScaledInt(u.factor)),
              })),
          })),
        }}
        receivablePos={[]}
        initialPoDetails={null}
        defaultDate={getJakartaDateParts().isoDate}
        canWrite={hasPermission(user.roles, "stock.write")}
      />
    </div>
  );
}
