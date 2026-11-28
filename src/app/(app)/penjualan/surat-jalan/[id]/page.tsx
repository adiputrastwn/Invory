import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import {
  customers,
  deliveryOrderLines,
  deliveryOrders,
  invoiceLines,
  invoices,
  items,
  stockBalances,
  warehouses,
} from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import type { DoPriceSource } from "@/lib/do-status";
import { getJakartaDateParts } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { DoForm } from "../do-form";

export const dynamic = "force-dynamic";

export default async function DeliveryOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, allowed } = await checkPagePermission("do.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const { id } = await params;
  const doc = await db.query.deliveryOrders.findFirst({
    where: eq(deliveryOrders.id, id),
    with: {
      lines: true,
      createdByUser: { columns: { name: true } },
      postedByUser: { columns: { name: true } },
      deliveredByUser: { columns: { name: true } },
      cancelledByUser: { columns: { name: true } },
    },
  });

  if (!doc) {
    notFound();
  }

  const [customerList, warehouseList, itemList, balanceList, linkedInvRows] = await Promise.all([
    db.query.customers.findMany({ orderBy: [asc(customers.code)] }),
    db.query.warehouses.findMany({ orderBy: [asc(warehouses.code)] }),
    db.query.items.findMany({
      with: { units: true },
      orderBy: [asc(items.sku)],
    }),
    doc.status === "draft" ? db.select().from(stockBalances) : Promise.resolve([]),
    db
      .select({ id: invoices.id, number: invoices.number })
      .from(invoiceLines)
      .innerJoin(deliveryOrderLines, eq(invoiceLines.doLineId, deliveryOrderLines.id))
      .innerJoin(invoices, eq(invoiceLines.invoiceId, invoices.id))
      .where(and(eq(deliveryOrderLines.doId, doc.id), eq(invoiceLines.isActive, true)))
      .limit(1),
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
        title={`Surat Jalan ${doc.number ?? "(Draft)"}`}
        description="Detail dokumen pengiriman, pengurangan stok gudang, dan status terima pelanggan."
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
        doc={{
          id: doc.id,
          number: doc.number,
          date: doc.date,
          customerId: doc.customerId,
          warehouseId: doc.warehouseId,
          shipAddress: doc.shipAddress,
          driver: doc.driver,
          vehicle: doc.vehicle,
          customerPoRef: doc.customerPoRef,
          status: doc.status,
          version: doc.version,
          note: doc.note,
          createdByName: doc.createdByUser?.name ?? null,
          postedByName: doc.postedByUser?.name ?? null,
          postedAt: doc.postedAt ? doc.postedAt.toISOString() : null,
          deliveredByName: doc.deliveredByUser?.name ?? null,
          deliveredAt: doc.deliveredAt ? doc.deliveredAt.toISOString() : null,
          receivedBy: doc.receivedBy,
          cancelledByName: doc.cancelledByUser?.name ?? null,
          cancelledAt: doc.cancelledAt ? doc.cancelledAt.toISOString() : null,
          cancelReason: doc.cancelReason,
          lines: doc.lines.map((l) => ({
            id: l.id,
            itemId: l.itemId,
            unit: l.unit,
            qty: fromScaledInt(toScaledInt(l.qty)),
            factor: fromScaledInt(toScaledInt(l.factor)),
            baseQty: fromScaledInt(toScaledInt(l.baseQty)),
            price: l.price,
            priceSource: l.priceSource as DoPriceSource,
          })),
        }}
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
        linkedInvoice={linkedInvRows[0] ?? null}
        canCreateInvoice={hasPermission(user.roles, "invoice.write")}
      />
    </div>
  );
}
