import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings, invoices } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatQty,
  formatRupiah,
} from "@/lib/format";
import { getInvoicePrintWatermark } from "@/lib/invoice-status";
import { terbilangRupiah } from "@/lib/terbilang";
import { AccessDenied } from "@/components/shared/access-denied";
import { PrintTriggerButton } from "@/components/shared/print-trigger-button";

export const dynamic = "force-dynamic";

export default async function PrintInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, allowed } = await checkPagePermission("invoice.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const { id } = await params;
  const [inv, settings] = await Promise.all([
    db.query.invoices.findFirst({
      where: eq(invoices.id, id),
      with: {
        customer: true,
        lines: {
          with: {
            doLine: {
              with: {
                deliveryOrder: {
                  columns: { id: true, number: true, date: true },
                },
              },
            },
          },
        },
      },
    }),
    db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
  ]);

  if (!inv) {
    notFound();
  }

  const watermark = getInvoicePrintWatermark(inv.status);
  const printedAt = formatDateTime(new Date());
  const remaining = Math.max(0, inv.total - inv.paidAmount);

  const uniqueDoRefsMap = new Map<string, { number: string; date: string }>();
  for (const line of inv.lines) {
    const doRef = line.doLine?.deliveryOrder;
    if (doRef?.number && !uniqueDoRefsMap.has(doRef.id)) {
      uniqueDoRefsMap.set(doRef.id, { number: doRef.number, date: doRef.date });
    }
  }
  const doRefs = Array.from(uniqueDoRefsMap.values());
  const bankAccounts = settings?.bankAccounts ?? [];

  return (
    <div>
      <PrintTriggerButton backHref={`/penjualan/invoice/${inv.id}`} />

      <article className="relative mx-auto w-full max-w-[210mm] min-h-[270mm] bg-white p-8 shadow-sm border border-slate-200 text-slate-900 print:shadow-none print:border-0 print:p-0 flex flex-col justify-between">
        {watermark ? (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden opacity-15 print:fixed"
          >
            <span className="-rotate-30 text-[110px] font-black tracking-widest text-slate-500 border-8 border-slate-500 px-10 py-2">
              {watermark}
            </span>
          </div>
        ) : null}

        <div className="space-y-5 relative z-10">
          {/* Kop Perusahaan & Judul INVOICE */}
          <header className="flex items-start justify-between gap-6 border-b-2 border-slate-900 pb-4">
            <div className="flex items-start gap-3.5">
              {settings?.logo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={settings.logo}
                  alt={settings.name}
                  className="h-14 w-14 object-contain"
                />
              ) : null}
              <div className="text-xs leading-relaxed">
                <div className="text-base font-bold uppercase tracking-tight">
                  {settings?.name ?? "PT Invory"}
                </div>
                {settings?.address ? (
                  <div className="whitespace-pre-line text-slate-700">
                    {settings.address}
                  </div>
                ) : null}
                <div className="text-slate-700">
                  {[settings?.phone, settings?.email].filter(Boolean).join(" · ")}
                </div>
                {inv.taxEnabled && settings?.npwp ? (
                  <div className="font-medium text-slate-800">
                    NPWP {settings.npwp}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="text-right shrink-0">
              <h1 className="text-2xl font-extrabold tracking-wide uppercase">
                INVOICE
              </h1>
              <table className="ml-auto mt-1 text-xs tabular-nums">
                <tbody>
                  <tr>
                    <td className="pr-2 text-slate-600 text-left">No</td>
                    <td className="font-mono font-bold text-left">
                      : {inv.number ?? "DRAFT (Belum Diposting)"}
                    </td>
                  </tr>
                  <tr>
                    <td className="pr-2 text-slate-600 text-left">Tgl</td>
                    <td className="font-medium text-left">: {formatDate(inv.date)}</td>
                  </tr>
                  <tr>
                    <td className="pr-2 text-slate-600 text-left">Jatuh tempo</td>
                    <td className="font-semibold text-left">
                      : {formatDate(inv.dueDate)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </header>

          {/* Ditagihkan kepada & Ref. Surat Jalan */}
          <section className="grid grid-cols-2 gap-6 rounded border border-slate-300 p-3.5 text-xs leading-relaxed">
            <div>
              <div className="font-bold text-slate-700 uppercase mb-1">
                Ditagihkan kepada:
              </div>
              <div className="font-semibold text-sm">{inv.customer.name}</div>
              {inv.customer.billAddress || inv.customer.shipAddress ? (
                <div className="whitespace-pre-line text-slate-700">
                  {inv.customer.billAddress || inv.customer.shipAddress}
                </div>
              ) : null}
              {inv.taxEnabled && inv.customer.npwp ? (
                <div className="mt-0.5 text-slate-800">
                  NPWP {inv.customer.npwp}
                </div>
              ) : null}
            </div>

            <div>
              <div className="font-bold text-slate-700 uppercase mb-1">
                Ref. Surat Jalan:
              </div>
              {doRefs.length === 0 ? (
                <div className="text-slate-600">- (Non-stok / Jasa)</div>
              ) : (
                <div className="space-y-0.5 font-mono text-xs tabular-nums">
                  {doRefs.map((r) => (
                    <div key={r.number}>
                      {r.number} ({formatDate(r.date)})
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-1.5 text-slate-700">
                Termin: <strong>{inv.customer.termDays} hari</strong>
              </div>
            </div>
          </section>

          {/* Tabel Baris Tagihan */}
          <section>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-y border-slate-900 bg-slate-100 text-slate-900">
                  <th className="py-2 px-2 text-center w-8">No</th>
                  <th className="py-2 px-2 text-left">Deskripsi</th>
                  <th className="py-2 px-2 text-right w-20">Qty</th>
                  <th className="py-2 px-2 text-left w-24">Satuan</th>
                  <th className="py-2 px-2 text-right w-28">Harga</th>
                  <th className="py-2 px-2 text-right w-16">Disc%</th>
                  <th className="py-2 px-2 text-right w-28">Jumlah</th>
                </tr>
              </thead>
              <tbody>
                {inv.lines.map((line, index) => (
                  <tr key={line.id} className="border-b border-slate-200">
                    <td className="py-1.5 px-2 text-center tabular-nums">
                      {index + 1}
                    </td>
                    <td className="py-1.5 px-2">{line.description}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">
                      {formatQty(line.qty)}
                    </td>
                    <td className="py-1.5 px-2">{line.unit}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">
                      {formatNumber(line.price)}
                    </td>
                    <td className="py-1.5 px-2 text-right tabular-nums">
                      {Number(line.discountPct)}
                    </td>
                    <td className="py-1.5 px-2 text-right tabular-nums font-medium">
                      {formatNumber(line.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Terbilang, Total, Pembayaran & Tanda Tangan */}
          <section className="break-inside-avoid space-y-5">
            <div className="grid grid-cols-12 gap-6 border-t border-slate-900 pt-3 text-xs">
              <div className="col-span-7 space-y-2">
                <div>
                  <div className="font-semibold text-slate-700">Terbilang:</div>
                  <div className="mt-0.5 italic text-slate-800">
                    {terbilangRupiah(inv.total)}
                  </div>
                </div>
                {inv.note ? (
                  <div>
                    <div className="font-semibold text-slate-700">Catatan:</div>
                    <div className="whitespace-pre-line text-slate-700">
                      {inv.note}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="col-span-5 space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-600">Subtotal</span>
                  <span>{formatNumber(inv.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Diskon</span>
                  <span>{formatNumber(inv.discount)}</span>
                </div>
                {inv.taxEnabled ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        DPP ({inv.dppNum}/{inv.dppDen})
                      </span>
                      <span>{formatNumber(inv.dpp)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        PPN {Number(inv.taxRate)}%
                      </span>
                      <span>{formatNumber(inv.tax)}</span>
                    </div>
                  </>
                ) : null}
                <div className="flex justify-between border-t border-slate-900 pt-1.5 text-sm font-bold">
                  <span>TOTAL</span>
                  <span>{formatRupiah(inv.total)}</span>
                </div>
                {inv.paidAmount > 0 ? (
                  <>
                    <div className="flex justify-between text-slate-700">
                      <span>Dibayar</span>
                      <span>{formatNumber(inv.paidAmount)}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-bold">
                      <span>SISA</span>
                      <span>{formatRupiah(remaining)}</span>
                    </div>
                  </>
                ) : null}
              </div>
            </div>

            <div className="border-t border-slate-300 pt-3 grid grid-cols-12 gap-6 text-xs">
              <div className="col-span-8 space-y-1">
                <div className="font-semibold text-slate-700">Pembayaran ke:</div>
                {bankAccounts.length > 0 ? (
                  <div className="space-y-0.5 text-slate-800">
                    {bankAccounts.map((acc, idx) => (
                      <div key={`${acc.bankName}-${acc.accountNumber}-${idx}`}>
                        <strong>{acc.bankName}</strong> {acc.accountNumber} a.n.{" "}
                        {acc.accountHolder}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-slate-600">
                    Lihat rekening bank resmi perusahaan.
                  </div>
                )}
                <p className="pt-1 text-slate-600">
                  Cantumkan nomor invoice pada berita transfer.
                </p>
              </div>

              <div className="col-span-4 text-center">
                <div>Hormat kami,</div>
                <div className="h-16" />
                <div className="font-semibold">
                  ( {settings?.signerName || "________________"} )
                </div>
                <div className="text-[11px] text-slate-600">Finance</div>
              </div>
            </div>
          </section>
        </div>

        <footer className="relative z-10 mt-8 border-t border-slate-200 pt-2 text-[10px] text-slate-500 flex justify-between">
          <span>
            Dicetak oleh {user.name} pada {printedAt} WIB
          </span>
          <span>{inv.number ?? "DRAFT"}</span>
        </footer>
      </article>
    </div>
  );
}
