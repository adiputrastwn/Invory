import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings, deliveryOrders } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { DO_PRINT_COPIES, getDoPrintWatermark } from "@/lib/do-status";
import { formatDate, formatDateTime, formatQty } from "@/lib/format";
import { AccessDenied } from "@/components/shared/access-denied";
import { DoPrintClient } from "./do-print-client";

export const dynamic = "force-dynamic";

export default async function PrintDeliveryOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, allowed } = await checkPagePermission("do.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const { id } = await params;
  const [doc, settings] = await Promise.all([
    db.query.deliveryOrders.findFirst({
      where: eq(deliveryOrders.id, id),
      with: {
        customer: true,
        warehouse: true,
        createdByUser: { columns: { name: true } },
        lines: {
          with: {
            item: { columns: { sku: true, name: true } },
          },
        },
      },
    }),
    db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
  ]);

  if (!doc) {
    notFound();
  }

  const watermark = getDoPrintWatermark(doc.status);
  const printedAt = formatDateTime(new Date());
  const totalCopies = DO_PRINT_COPIES.length;
  const contactLine = [doc.customer.contactName, doc.customer.contactPhone]
    .filter(Boolean)
    .join(" · ");
  const adminName = settings?.signerName || doc.createdByUser?.name || "Admin";

  const copies = DO_PRINT_COPIES.map((copy) => (
    <article
      key={copy.index}
      className="relative mx-auto w-full max-w-[210mm] min-h-[268mm] overflow-hidden bg-white p-8 shadow-sm border border-slate-200 text-slate-900 print:shadow-none print:border-0 print:p-0 flex flex-col justify-between print:break-after-page print:last:break-after-auto"
    >
      {watermark ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15"
        >
          <span className="-rotate-30 text-[105px] font-black tracking-widest text-slate-500 border-8 border-slate-500 px-10 py-2">
            {watermark}
          </span>
        </div>
      ) : null}

      <div className="space-y-4 relative z-10">
        {/* Kop Perusahaan & Judul */}
        <header className="flex items-start justify-between gap-6 border-b-2 border-slate-900 pb-3">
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
              {settings?.taxEnabled && settings?.npwp ? (
                <div className="font-medium text-slate-800">
                  NPWP {settings.npwp}
                </div>
              ) : null}
            </div>
          </div>

          <div className="text-right shrink-0">
            <h1 className="text-2xl font-extrabold tracking-wide uppercase">
              SURAT JALAN
            </h1>
            <table className="ml-auto mt-1 text-xs tabular-nums">
              <tbody>
                <tr>
                  <td className="pr-2 text-slate-600 text-left">No</td>
                  <td className="font-mono font-bold text-left">
                    : {doc.number ?? "DRAFT (Belum Diposting)"}
                  </td>
                </tr>
                <tr>
                  <td className="pr-2 text-slate-600 text-left">Tgl</td>
                  <td className="font-medium text-left">: {formatDate(doc.date)}</td>
                </tr>
              </tbody>
            </table>
            <div className="mt-1.5 inline-block rounded border border-slate-400 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
              {copy.label}
            </div>
          </div>
        </header>

        {/* Kepada & Detail Pengiriman */}
        <section className="grid grid-cols-2 gap-6 rounded border border-slate-300 p-3 text-xs leading-relaxed">
          <div>
            <div className="font-bold text-slate-700 uppercase mb-1">
              Kepada:
            </div>
            <div className="font-semibold text-sm">{doc.customer.name}</div>
            {doc.shipAddress ? (
              <div className="whitespace-pre-line text-slate-700">
                {doc.shipAddress}
              </div>
            ) : null}
            {contactLine ? (
              <div className="text-slate-700 mt-0.5">Up. {contactLine}</div>
            ) : null}
          </div>

          <div className="space-y-0.5">
            <div className="grid grid-cols-[95px_1fr] gap-1">
              <span className="text-slate-600">Dari gudang</span>
              <span className="font-medium">: {doc.warehouse.name}</span>
            </div>
            <div className="grid grid-cols-[95px_1fr] gap-1">
              <span className="text-slate-600">Sopir</span>
              <span>: {doc.driver || "-"}</span>
            </div>
            <div className="grid grid-cols-[95px_1fr] gap-1">
              <span className="text-slate-600">Kendaraan</span>
              <span>: {doc.vehicle || "-"}</span>
            </div>
            {doc.customerPoRef ? (
              <div className="grid grid-cols-[95px_1fr] gap-1">
                <span className="text-slate-600">Ref. PO Plg.</span>
                <span>: {doc.customerPoRef}</span>
              </div>
            ) : null}
          </div>
        </section>

        {/* Tabel Barang (TANPA HARGA sesuai FORMAT-DOKUMEN.md §3) */}
        <section>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-y border-slate-900 bg-slate-100 text-slate-900">
                <th className="py-2 px-2 text-center w-10">No</th>
                <th className="py-2 px-2 text-left w-32">SKU</th>
                <th className="py-2 px-2 text-left">Nama Barang</th>
                <th className="py-2 px-2 text-right w-24">Qty</th>
                <th className="py-2 px-2 text-left w-28">Satuan</th>
              </tr>
            </thead>
            <tbody>
              {doc.lines.map((line, index) => (
                <tr key={line.id} className="border-b border-slate-200">
                  <td className="py-1.5 px-2 text-center tabular-nums">
                    {index + 1}
                  </td>
                  <td className="py-1.5 px-2 font-mono">{line.item.sku}</td>
                  <td className="py-1.5 px-2">{line.item.name}</td>
                  <td className="py-1.5 px-2 text-right tabular-nums font-medium">
                    {formatQty(line.qty)}
                  </td>
                  <td className="py-1.5 px-2">{line.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Ringkasan Baris, Catatan & Tanda Tangan 3 Kolom */}
        <section className="break-inside-avoid space-y-4">
          <div className="border-t border-slate-900 pt-2.5 text-xs space-y-1">
            <div className="font-semibold">
              Total: {doc.lines.length} baris barang
            </div>
            {doc.note ? (
              <div className="text-slate-700 whitespace-pre-line">
                <strong>Catatan dokumen:</strong> {doc.note}
              </div>
            ) : null}
            <div className="text-slate-700">
              <strong>Catatan:</strong> Barang yang sudah diterima dalam kondisi baik.
              Keluhan maksimal 1×24 jam setelah barang diterima.
            </div>
          </div>

          <div className="pt-2 grid grid-cols-3 gap-6 text-center text-xs">
            <div>
              <div>Hormat kami,</div>
              <div className="h-14" />
              <div className="font-semibold">( {adminName} )</div>
              <div className="text-[11px] text-slate-600">Admin</div>
            </div>

            <div>
              <div>Pengirim / Sopir,</div>
              <div className="h-14" />
              <div className="font-semibold">( {doc.driver || "__________"} )</div>
              <div className="text-[11px] text-slate-600">Nama jelas</div>
            </div>

            <div>
              <div>Diterima oleh,</div>
              <div className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                Tgl: {doc.deliveredAt ? formatDate(doc.deliveredAt) : "___/___/______"}
              </div>
              <div className="h-10" />
              <div className="font-semibold">
                ( {doc.receivedBy || "__________"} )
              </div>
              <div className="text-[11px] text-slate-600">Nama jelas & stempel</div>
            </div>
          </div>
        </section>
      </div>

      <footer className="relative z-10 mt-6 border-t border-slate-200 pt-2 text-[10px] text-slate-500 flex justify-between">
        <span>
          Dicetak oleh {user.name} pada {printedAt} WIB
        </span>
        <span>
          {doc.number ?? "DRAFT"} · Lembar {copy.index} dari {totalCopies}
        </span>
      </footer>
    </article>
  ));

  return (
    <DoPrintClient
      backHref={`/penjualan/surat-jalan/${doc.id}`}
      copies={copies}
    />
  );
}
