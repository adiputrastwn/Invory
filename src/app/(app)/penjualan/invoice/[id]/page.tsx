import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { getUnbilledDosForCustomerAction } from "@/actions/invoice";
import { db } from "@/db";
import { companySettings, customers, invoices, payments } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { getJakartaDateParts } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { InvoiceForm } from "../invoice-form";

export const dynamic = "force-dynamic";

export default async function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, allowed } = await checkPagePermission("invoice.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const { id } = await params;
  const inv = await db.query.invoices.findFirst({
    where: eq(invoices.id, id),
    with: {
      createdByUser: { columns: { name: true } },
      postedByUser: { columns: { name: true } },
      cancelledByUser: { columns: { name: true } },
      lines: {
        with: {
          doLine: {
            columns: { id: true, doId: true },
            with: {
              deliveryOrder: { columns: { id: true, number: true } },
            },
          },
        },
      },
      payments: {
        orderBy: [asc(payments.date), asc(payments.createdAt)],
        with: {
          createdByUser: { columns: { name: true } },
        },
      },
    },
  });

  if (!inv) {
    notFound();
  }

  const [customerList, settings, unbilledRes] = await Promise.all([
    db.query.customers.findMany({ orderBy: [asc(customers.code)] }),
    db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
    inv.status === "draft"
      ? getUnbilledDosForCustomerAction(inv.customerId, inv.id)
      : Promise.resolve({
          ok: true as const,
          data: { customerTermDays: 30, deliveryOrders: [] },
        }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Invoice ${inv.number ?? "(Draft)"}`}
        description="Detail tagihan penjualan, perhitungan pajak PPN, dan riwayat pembayaran piutang."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/penjualan/invoice">
              <ArrowLeft className="h-4 w-4" />
              Kembali ke Daftar
            </Link>
          </Button>
        }
      />

      <InvoiceForm
        doc={{
          id: inv.id,
          number: inv.number,
          date: inv.date,
          dueDate: inv.dueDate,
          customerId: inv.customerId,
          status: inv.status,
          version: inv.version,
          taxEnabled: inv.taxEnabled,
          taxRate: inv.taxRate,
          dppNum: inv.dppNum,
          dppDen: inv.dppDen,
          priceIncludesTax: inv.priceIncludesTax,
          discount: inv.discount,
          total: inv.total,
          paidAmount: inv.paidAmount,
          note: inv.note,
          createdByName: inv.createdByUser?.name ?? null,
          postedByName: inv.postedByUser?.name ?? null,
          postedAt: inv.postedAt ? inv.postedAt.toISOString() : null,
          cancelledByName: inv.cancelledByUser?.name ?? null,
          cancelledAt: inv.cancelledAt ? inv.cancelledAt.toISOString() : null,
          cancelReason: inv.cancelReason,
          lines: inv.lines.map((l) => ({
            id: l.id,
            doLineId: l.doLineId,
            doId: l.doLine?.deliveryOrder.id ?? null,
            doNumber: l.doLine?.deliveryOrder.number ?? null,
            itemId: l.itemId,
            unit: l.unit,
            description: l.description,
            qty: fromScaledInt(toScaledInt(l.qty)),
            price: l.price,
            discountPct: l.discountPct,
            taxable: l.taxable,
          })),
          payments: inv.payments.map((p) => ({
            id: p.id,
            number: p.number,
            date: p.date,
            amount: p.amount,
            method: p.method,
            reference: p.reference,
            createdByName: p.createdByUser?.name ?? null,
          })),
        }}
        customers={customerList.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          termDays: c.termDays,
        }))}
        initialUnbilledDos={unbilledRes.ok ? unbilledRes.data.deliveryOrders : []}
        taxSnapshotDefaults={{
          taxEnabled: settings?.taxEnabled ?? true,
          taxRate: settings?.taxRate ?? "12.00",
          dppNum: settings?.dppNum ?? 11,
          dppDen: settings?.dppDen ?? 12,
          priceIncludesTax: settings?.priceIncludesTax ?? false,
        }}
        defaultDate={getJakartaDateParts().isoDate}
        canWrite={hasPermission(user.roles, "invoice.write")}
        canCancel={hasPermission(user.roles, "invoice.cancel")}
        canWritePayment={hasPermission(user.roles, "payment.write")}
      />
    </div>
  );
}
