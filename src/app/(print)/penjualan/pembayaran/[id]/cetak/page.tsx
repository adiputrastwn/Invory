import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings, payments } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate, formatDateTime, formatRupiah } from "@/lib/format";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/invoice-status";
import { terbilangRupiah } from "@/lib/terbilang";
import { AccessDenied } from "@/components/shared/access-denied";
import { PrintTriggerButton } from "@/components/shared/print-trigger-button";

export const dynamic = "force-dynamic";

export default async function PrintPaymentReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, allowed } = await checkPagePermission("payment.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const { id } = await params;
  const [payment, settings] = await Promise.all([
    db.query.payments.findFirst({
      where: eq(payments.id, id),
      with: {
        createdByUser: { columns: { name: true } },
        invoice: {
          with: {
            customer: { columns: { name: true } },
          },
        },
      },
    }),
    db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
  ]);

  if (!payment) {
    notFound();
  }

  const siblingPayments = await db
    .select({ id: payments.id })
    .from(payments)
    .where(eq(payments.invoiceId, payment.invoiceId))
    .orderBy(asc(payments.date), asc(payments.createdAt));

  const installmentNo =
    siblingPayments.findIndex((p) => p.id === payment.id) + 1 || 1;
  const remaining = Math.max(
    0,
    payment.invoice.total - payment.invoice.paidAmount
  );

  const paymentLabel =
    siblingPayments.length === 1 && remaining === 0
      ? "pelunasan"
      : remaining === 0 && installmentNo === siblingPayments.length
        ? `cicilan ke-${installmentNo} · lunas`
        : `cicilan ke-${installmentNo}`;

  const methodText = [
    PAYMENT_METHOD_LABELS[payment.method as PaymentMethod] ?? payment.method,
    payment.reference ? `Ref ${payment.reference}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const printedAt = formatDateTime(new Date());
  const signerName =
    settings?.signerName || payment.createdByUser?.name || "Finance";

  return (
    <div>
      <style>{`
        @media print {
          @page {
            size: A5 landscape;
            margin: 10mm;
          }
        }
      `}</style>

      <PrintTriggerButton backHref={`/penjualan/invoice/${payment.invoiceId}`} />

      <article className="mx-auto w-full max-w-[210mm] min-h-[126mm] bg-white p-7 shadow-sm border border-slate-200 text-slate-900 print:shadow-none print:border-0 print:p-0 flex flex-col justify-between">
        <div className="space-y-4">
          {/* Kop Perusahaan & Judul Kuitansi */}
          <header className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
            <div className="flex items-start gap-3">
              {settings?.logo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={settings.logo}
                  alt={settings.name}
                  className="h-12 w-12 object-contain"
                />
              ) : null}
              <div className="text-xs leading-relaxed">
                <div className="text-base font-bold uppercase tracking-tight">
                  {settings?.name ?? "PT Invory"}
                </div>
                {settings?.address ? (
                  <div className="text-slate-700 whitespace-pre-line">
                    {settings.address}
                  </div>
                ) : null}
                <div className="text-slate-700">
                  {[settings?.phone, settings?.email].filter(Boolean).join(" · ")}
                </div>
              </div>
            </div>

            <div className="text-right shrink-0">
              <h1 className="text-2xl font-extrabold tracking-wide uppercase">
                KUITANSI
              </h1>
              <div className="mt-1 font-mono text-xs font-bold tabular-nums">
                No : {payment.number}
              </div>
            </div>
          </header>

          {/* Rincian Pembayaran */}
          <section className="space-y-2.5 text-xs">
            <div className="grid grid-cols-[140px_10px_1fr] items-baseline border-b border-slate-200 pb-1.5">
              <span className="text-slate-600">Telah terima dari</span>
              <span>:</span>
              <span className="font-semibold text-sm">
                {payment.invoice.customer.name}
              </span>
            </div>

            <div className="grid grid-cols-[140px_10px_1fr] items-baseline border-b border-slate-200 pb-1.5">
              <span className="text-slate-600">Uang sejumlah</span>
              <span>:</span>
              <span className="italic font-medium text-slate-800">
                {terbilangRupiah(payment.amount)}
              </span>
            </div>

            <div className="grid grid-cols-[140px_10px_1fr] items-baseline border-b border-slate-200 pb-1.5">
              <span className="text-slate-600">Untuk pembayaran</span>
              <span>:</span>
              <span>
                <strong className="font-mono">{payment.invoice.number}</strong>{" "}
                ({paymentLabel})
              </span>
            </div>

            <div className="grid grid-cols-[140px_10px_1fr] items-baseline border-b border-slate-200 pb-1.5">
              <span className="text-slate-600">Metode</span>
              <span>:</span>
              <span>{methodText}</span>
            </div>

            {payment.note ? (
              <div className="grid grid-cols-[140px_10px_1fr] items-baseline border-b border-slate-200 pb-1.5">
                <span className="text-slate-600">Catatan</span>
                <span>:</span>
                <span>{payment.note}</span>
              </div>
            ) : null}
          </section>

          {/* Nominal & Tanda Tangan */}
          <section className="pt-2 flex items-end justify-between gap-6">
            <div className="space-y-1.5">
              <div className="inline-block rounded border-2 border-slate-900 bg-slate-100 px-5 py-2 text-lg font-extrabold tabular-nums">
                {formatRupiah(payment.amount)}
              </div>
              <div className="text-xs text-slate-700 tabular-nums">
                {remaining === 0 ? (
                  <span className="font-semibold text-emerald-700">
                    Sisa tagihan: Rp 0 (LUNAS)
                  </span>
                ) : (
                  <span>Sisa tagihan: {formatRupiah(remaining)}</span>
                )}
              </div>
            </div>

            <div className="text-center text-xs min-w-[170px]">
              <div className="tabular-nums">
                Tanggal: {formatDate(payment.date)}
              </div>
              <div className="h-14" />
              <div className="font-semibold">( {signerName} )</div>
              <div className="text-[11px] text-slate-600">Finance</div>
            </div>
          </section>
        </div>

        <footer className="mt-6 border-t border-slate-200 pt-2 text-[10px] text-slate-500 flex justify-between">
          <span>
            Dicetak oleh {user.name} pada {printedAt} WIB
          </span>
          <span>{payment.number}</span>
        </footer>
      </article>
    </div>
  );
}
