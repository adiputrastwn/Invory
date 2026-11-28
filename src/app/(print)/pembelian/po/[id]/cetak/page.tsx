import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings, purchaseOrders } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatQty,
  formatRupiah,
} from "@/lib/format";
import { getPoPrintWatermark } from "@/lib/po-status";
import { calculateLineAmount } from "@/lib/tax";
import { AccessDenied } from "@/components/shared/access-denied";
import { PrintTriggerButton } from "@/components/shared/print-trigger-button";

export const dynamic = "force-dynamic";

export default async function PrintPoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, allowed } = await checkPagePermission("po.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const { id } = await params;
  const [po, settings] = await Promise.all([
    db.query.purchaseOrders.findFirst({
      where: eq(purchaseOrders.id, id),
      with: {
        supplier: true,
        warehouse: true,
        createdByUser: { columns: { name: true } },
        approvedByUser: { columns: { name: true } },
        lines: {
          with: {
            item: { columns: { sku: true, name: true } },
          },
        },
      },
    }),
    db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
  ]);

  if (!po) {
    notFound();
  }

  const watermark = getPoPrintWatermark(po.status);
  const printedAt = formatDateTime(new Date());

  return (
    <div>
      <PrintTriggerButton backHref={`/pembelian/po/${po.id}`} />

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
          {/* Header / Kop Perusahaan + Judul */}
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
                {po.taxEnabled && settings?.npwp ? (
                  <div className="font-medium text-slate-800">
                    NPWP {settings.npwp}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="text-right shrink-0">
              <h1 className="text-2xl font-extrabold tracking-wide uppercase">
                PURCHASE ORDER
              </h1>
              <table className="ml-auto mt-1 text-xs tabular-nums">
                <tbody>
                  <tr>
                    <td className="pr-2 text-slate-600 text-left">No</td>
                    <td className="font-mono font-bold">
                      : {po.number ?? "DRAFT (Belum Disetujui)"}
                    </td>
                  </tr>
                  <tr>
                    <td className="pr-2 text-slate-600 text-left">Tgl</td>
                    <td className="font-medium">: {formatDate(po.date)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </header>

          {/* Kepada & Kirim ke */}
          <section className="grid grid-cols-2 gap-6 rounded border border-slate-300 p-3.5 text-xs leading-relaxed">
            <div>
              <div className="font-bold text-slate-700 uppercase mb-1">
                Kepada (Pemasok):
              </div>
              <div className="font-semibold text-sm">{po.supplier.name}</div>
              {po.supplier.address ? (
                <div className="whitespace-pre-line text-slate-700">
                  {po.supplier.address}
                </div>
              ) : null}
              {po.supplier.contactName || po.supplier.contactPhone ? (
                <div className="text-slate-700 mt-0.5">
                  Up.{" "}
                  {[po.supplier.contactName, po.supplier.contactPhone]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              ) : null}
            </div>

            <div>
              <div className="font-bold text-slate-700 uppercase mb-1">
                Kirim ke:
              </div>
              <div className="font-semibold text-sm">{po.warehouse.name}</div>
              {po.warehouse.address ? (
                <div className="whitespace-pre-line text-slate-700">
                  {po.warehouse.address}
                </div>
              ) : null}
              <div className="mt-1 text-slate-700 tabular-nums">
                Perkiraan datang:{" "}
                <strong>
                  {po.expectedDate ? formatDate(po.expectedDate) : "-"}
                </strong>
              </div>
              <div className="text-slate-700">
                Termin: <strong>{po.supplier.termDays} hari</strong>
              </div>
            </div>
          </section>

          {/* Tabel Baris Barang */}
          <section>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-y border-slate-900 bg-slate-100 text-slate-900">
                  <th className="py-2 px-2 text-center w-8">No</th>
                  <th className="py-2 px-2 text-left">SKU</th>
                  <th className="py-2 px-2 text-left">Nama Barang</th>
                  <th className="py-2 px-2 text-right">Qty</th>
                  <th className="py-2 px-2 text-left">Satuan</th>
                  <th className="py-2 px-2 text-right">Harga</th>
                  <th className="py-2 px-2 text-right">Disc%</th>
                  <th className="py-2 px-2 text-right">Jumlah</th>
                </tr>
              </thead>
              <tbody>
                {po.lines.map((line, index) => {
                  const amt = calculateLineAmount(
                    line.qty,
                    line.price,
                    line.discountPct
                  );
                  return (
                    <tr key={line.id} className="border-b border-slate-200">
                      <td className="py-1.5 px-2 text-center tabular-nums">
                        {index + 1}
                      </td>
                      <td className="py-1.5 px-2 font-mono">{line.item.sku}</td>
                      <td className="py-1.5 px-2">{line.item.name}</td>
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
                        {formatNumber(amt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          {/* Catatan + Ringkasan Total + Syarat & Tanda Tangan */}
          <section className="break-inside-avoid space-y-5">
            <div className="grid grid-cols-12 gap-6 border-t border-slate-900 pt-3 text-xs">
              <div className="col-span-7">
                <div className="font-semibold text-slate-700">Catatan:</div>
                <div className="mt-1 whitespace-pre-line text-slate-700">
                  {po.note || "-"}
                </div>
              </div>

              <div className="col-span-5 space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-600">Subtotal</span>
                  <span>{formatNumber(po.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Diskon</span>
                  <span>{formatNumber(po.discount)}</span>
                </div>
                {po.taxEnabled ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        DPP ({po.dppNum}/{po.dppDen})
                      </span>
                      <span>{formatNumber(po.dpp)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        PPN {Number(po.taxRate)}%
                      </span>
                      <span>{formatNumber(po.tax)}</span>
                    </div>
                  </>
                ) : null}
                <div className="flex justify-between border-t border-slate-900 pt-1.5 text-sm font-bold">
                  <span>TOTAL</span>
                  <span>{formatRupiah(po.total)}</span>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-300 pt-3 text-xs">
              <p className="text-slate-700">
                <strong>Syarat:</strong> Barang dikirim sesuai PO. Cantumkan nomor PO di
                surat jalan dan invoice pemasok.
              </p>

              <div className="mt-6 grid grid-cols-2 gap-8 text-center">
                <div>
                  <div>Dibuat oleh,</div>
                  <div className="h-16" />
                  <div className="font-semibold">
                    ( {po.createdByUser?.name ?? "________________"} )
                  </div>
                </div>
                <div>
                  <div>Disetujui,</div>
                  {po.approvedAt ? (
                    <div className="mt-1 text-[11px] text-slate-600 tabular-nums">
                      {formatDateTime(po.approvedAt)} (sistem)
                    </div>
                  ) : (
                    <div className="mt-1 text-[11px] text-amber-700">
                      Menunggu persetujuan
                    </div>
                  )}
                  <div className="h-11" />
                  <div className="font-semibold">
                    ( {po.approvedByUser?.name ?? "________________"} )
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        <footer className="relative z-10 mt-8 border-t border-slate-200 pt-2 text-[10px] text-slate-500 flex justify-between">
          <span>
            Dicetak oleh {user.name} pada {printedAt} WIB
          </span>
          <span>{po.number ?? "DRAFT"}</span>
        </footer>
      </article>
    </div>
  );
}
