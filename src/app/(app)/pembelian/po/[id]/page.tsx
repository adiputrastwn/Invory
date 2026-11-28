import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import {
  companySettings,
  items,
  purchaseOrders,
  stockDocs,
  suppliers,
  warehouses,
} from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { getJakartaDateParts } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { PoForm } from "../po-form";

export const dynamic = "force-dynamic";

export default async function PoDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, allowed } = await checkPagePermission("po.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const { id } = await params;
  const po = await db.query.purchaseOrders.findFirst({
    where: eq(purchaseOrders.id, id),
    with: {
      lines: true,
      createdByUser: { columns: { name: true } },
      approvedByUser: { columns: { name: true } },
      receipts: {
        orderBy: [desc(stockDocs.date), desc(stockDocs.createdAt)],
        columns: { id: true, number: true, date: true, status: true },
      },
    },
  });

  if (!po) {
    notFound();
  }

  const [supplierList, warehouseList, itemList, settings] = await Promise.all([
    db.query.suppliers.findMany({ orderBy: [asc(suppliers.code)] }),
    db.query.warehouses.findMany({ orderBy: [asc(warehouses.code)] }),
    db.query.items.findMany({
      with: { units: true },
      orderBy: [asc(items.sku)],
    }),
    db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Purchase Order ${po.number ?? "(Draft / Menunggu Persetujuan)"}`}
        description="Detail dokumen PO, status persetujuan, dan progres penerimaan barang."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/pembelian/po">
              <ArrowLeft className="h-4 w-4" />
              Kembali ke Daftar
            </Link>
          </Button>
        }
      />
      <PoForm
        doc={{
          id: po.id,
          number: po.number,
          date: po.date,
          expectedDate: po.expectedDate,
          supplierId: po.supplierId,
          warehouseId: po.warehouseId,
          status: po.status,
          version: po.version,
          createdBy: po.createdBy,
          createdByName: po.createdByUser?.name ?? null,
          submittedAt: po.submittedAt ? po.submittedAt.toISOString() : null,
          approvedByName: po.approvedByUser?.name ?? null,
          approvedAt: po.approvedAt ? po.approvedAt.toISOString() : null,
          rejectReason: po.rejectReason,
          closeReason: po.closeReason,
          cancelReason: po.cancelReason,
          taxEnabled: po.taxEnabled,
          taxRate: po.taxRate,
          dppNum: po.dppNum,
          dppDen: po.dppDen,
          priceIncludesTax: po.priceIncludesTax,
          discount: po.discount,
          note: po.note,
          lines: po.lines,
          receipts: po.receipts,
        }}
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
        canWrite={hasPermission(user.roles, "po.write")}
        canApprove={hasPermission(user.roles, "po.approve")}
        canReceiveStock={hasPermission(user.roles, "stock.write")}
      />
    </div>
  );
}
