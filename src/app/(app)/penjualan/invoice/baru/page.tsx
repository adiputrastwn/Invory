import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { getUnbilledDosForCustomerAction } from "@/actions/invoice";
import { db } from "@/db";
import { companySettings, customers } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { getJakartaDateParts } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { InvoiceForm } from "../invoice-form";

export const dynamic = "force-dynamic";

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string; doId?: string }>;
}) {
  const { user, allowed } = await checkPagePermission("invoice.write");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const [customerList, settings] = await Promise.all([
    db.query.customers.findMany({
      where: eq(customers.active, true),
      orderBy: [asc(customers.code)],
    }),
    db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
  ]);

  const requestedCustomer =
    sp.customerId && customerList.some((c) => c.id === sp.customerId)
      ? sp.customerId
      : customerList[0]?.id ?? "";

  const unbilledRes = requestedCustomer
    ? await getUnbilledDosForCustomerAction(requestedCustomer)
    : { ok: true as const, data: { customerTermDays: 30, deliveryOrders: [] } };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Buat Invoice Baru"
        description="Gabungkan satu atau lebih Surat Jalan belum ditagih serta tambahkan baris non-stok bila diperlukan."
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
        doc={null}
        customers={customerList.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          termDays: c.termDays,
        }))}
        initialCustomerId={requestedCustomer}
        initialSelectedDoId={sp.doId}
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
