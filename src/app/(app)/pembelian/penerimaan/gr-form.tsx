"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Save, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
  cancelGrAction,
  deleteGrDraftAction,
  getReceivablePoLinesAction,
  postGrAction,
  saveGrDraftAction,
  type ReceivablePoDetails,
} from "@/actions/gr";
import { formatDateTime, formatQty } from "@/lib/format";
import { fromScaledInt, toBaseQty, toScaledInt } from "@/lib/units";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DocStatusBadge } from "@/components/shared/doc-status-badge";

export type ReceivablePoOption = {
  id: string;
  number: string | null;
  supplierName: string;
  warehouseName: string;
  status: string;
};

export type GrInitialDoc = {
  id: string;
  number: string | null;
  poId: string;
  poNumber: string | null;
  supplierName: string;
  warehouseName: string;
  date: string;
  status: string;
  note: string;
  version: number;
  postedByName: string | null;
  postedAt: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  lines: Array<{
    poLineId: string;
    itemId: string;
    sku: string;
    itemName: string;
    baseUnit: string;
    unit: string;
    qty: string;
    factor: string;
    baseQty: string;
    cost: number;
    orderedBaseQty: string;
    poReceivedBaseQty: string;
    units: Array<{ unit: string; factor: string }>;
  }>;
};

type GrLineDraft = {
  poLineId: string;
  itemId: string;
  sku: string;
  itemName: string;
  baseUnit: string;
  orderedBaseQty: string;
  alreadyReceivedBaseQty: string;
  remainingBaseQty: string;
  unit: string;
  qty: string;
  cost: string;
  include: boolean;
  units: Array<{ unit: string; factor: string }>;
};

export function GrForm({
  doc,
  receivablePos,
  initialPoDetails,
  defaultDate,
  canWrite,
}: {
  doc: GrInitialDoc | null;
  receivablePos: ReceivablePoOption[];
  initialPoDetails: ReceivablePoDetails | null;
  defaultDate: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const status = doc?.status ?? "draft";
  const isEditable = status === "draft" && canWrite;

  const [poId, setPoId] = useState(
    doc?.poId ?? initialPoDetails?.poId ?? receivablePos[0]?.id ?? ""
  );
  const [date, setDate] = useState(doc?.date ?? defaultDate);
  const [note, setNote] = useState(doc?.note ?? "");
  const [poDetails, setPoDetails] = useState<ReceivablePoDetails | null>(
    initialPoDetails
  );

  const [lines, setLines] = useState<GrLineDraft[]>(() => {
    if (doc) {
      return doc.lines.map((l) => {
        const remScaled =
          toScaledInt(l.orderedBaseQty) - toScaledInt(l.poReceivedBaseQty);
        return {
          poLineId: l.poLineId,
          itemId: l.itemId,
          sku: l.sku,
          itemName: l.itemName,
          baseUnit: l.baseUnit,
          orderedBaseQty: l.orderedBaseQty,
          alreadyReceivedBaseQty: l.poReceivedBaseQty,
          remainingBaseQty: fromScaledInt(remScaled > 0n ? remScaled : 0n),
          unit: l.unit,
          qty: l.qty,
          cost: String(l.cost),
          include: true,
          units: l.units,
        };
      });
    }
    if (initialPoDetails) {
      return initialPoDetails.lines.map((l) => ({
        poLineId: l.poLineId,
        itemId: l.itemId,
        sku: l.sku,
        itemName: l.itemName,
        baseUnit: l.baseUnit,
        orderedBaseQty: l.orderedBaseQty,
        alreadyReceivedBaseQty: l.receivedBaseQty,
        remainingBaseQty: l.remainingBaseQty,
        unit: l.baseUnit,
        qty: l.remainingBaseQty,
        cost: String(
          l.poFactor === "1" ? l.defaultCost : Math.round(l.defaultCost / Number(l.poFactor || 1))
        ),
        include: true,
        units: l.units,
      }));
    }
    return [];
  });

  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  // When user switches PO on a brand-new GR form
  useEffect(() => {
    if (doc || !poId) return;
    if (poDetails?.poId === poId) return;
    let cancelled = false;
    getReceivablePoLinesAction(poId).then((res) => {
      if (cancelled || !res.ok) return;
      setPoDetails(res.data);
      if (res.data) {
        setLines(
          res.data.lines.map((l) => ({
            poLineId: l.poLineId,
            itemId: l.itemId,
            sku: l.sku,
            itemName: l.itemName,
            baseUnit: l.baseUnit,
            orderedBaseQty: l.orderedBaseQty,
            alreadyReceivedBaseQty: l.receivedBaseQty,
            remainingBaseQty: l.remainingBaseQty,
            unit: l.baseUnit,
            qty: l.remainingBaseQty,
            cost: String(
              l.poFactor === "1"
                ? l.defaultCost
                : Math.round(l.defaultCost / Number(l.poFactor || 1))
            ),
            include: true,
            units: l.units,
          }))
        );
      } else {
        setLines([]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [poId, doc, poDetails?.poId]);

  function updateLine(
    poLineId: string,
    patch: Partial<Pick<GrLineDraft, "unit" | "qty" | "cost" | "include">>
  ) {
    setLines((prev) =>
      prev.map((row) => (row.poLineId === poLineId ? { ...row, ...patch } : row))
    );
  }

  const includedLines = useMemo(
    () => lines.filter((l) => l.include && toScaledInt(l.qty || "0") > 0n),
    [lines]
  );

  function buildPayload() {
    return {
      id: doc?.id,
      version: doc?.version,
      poId,
      date,
      note,
      lines: includedLines.map((l) => ({
        poLineId: l.poLineId,
        unit: l.unit,
        qty: l.qty,
        cost: Math.max(0, Math.trunc(Number(l.cost) || 0)),
      })),
    };
  }

  async function handleSaveDraft(e: FormEvent) {
    e.preventDefault();
    if (!isEditable) return;
    setBusy(true);
    try {
      const res = await saveGrDraftAction(buildPayload());
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Draft penerimaan disimpan.");
      if (!doc) router.push(`/pembelian/penerimaan/${res.data.id}`);
      else router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handlePost() {
    if (!isEditable) return;
    setBusy(true);
    try {
      const saved = await saveGrDraftAction(buildPayload());
      if (!saved.ok) {
        toast.error(saved.error);
        return;
      }
      const posted = await postGrAction({
        id: saved.data.id,
        version: saved.data.version,
      });
      if (!posted.ok) {
        toast.error(posted.error);
        if (!doc) router.push(`/pembelian/penerimaan/${saved.data.id}`);
        else router.refresh();
        return;
      }
      toast.success(posted.message ?? "Penerimaan diposting.");
      if (!doc) router.push(`/pembelian/penerimaan/${saved.data.id}`);
      else router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDraft() {
    if (!doc) return;
    const res = await deleteGrDraftAction(doc.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message ?? "Draft dihapus.");
    router.push("/pembelian/penerimaan");
    router.refresh();
  }

  async function handleCancel(e: FormEvent) {
    e.preventDefault();
    if (!doc) return;
    setBusy(true);
    try {
      const res = await cancelGrAction({ id: doc.id, reason: cancelReason });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Penerimaan dibatalkan.");
      setCancelOpen(false);
      setCancelReason("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSaveDraft} className="space-y-6">
      {!doc && receivablePos.length === 0 ? (
        <Alert variant="warning">
          <AlertDescription>
            Tidak ada Purchase Order berstatus Disetujui (Open) atau Sebagian yang
            menunggu penerimaan barang.
          </AlertDescription>
        </Alert>
      ) : null}

      {doc ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3">
          <div className="flex items-center gap-3">
            <DocStatusBadge status={doc.status} />
            <span className="font-mono text-sm font-semibold">
              {doc.number ?? "Belum bernomor (Draft)"}
            </span>
          </div>
          <div className="text-xs text-muted-foreground">
            {doc.status === "posted" && doc.postedAt
              ? `Diposting oleh ${doc.postedByName ?? "Sistem"} pada ${formatDateTime(doc.postedAt)}`
              : doc.status === "cancelled" && doc.cancelledAt
              ? `Dibatalkan oleh ${doc.cancelledByName ?? "Sistem"} pada ${formatDateTime(doc.cancelledAt)}`
              : `Versi draft: ${doc.version}`}
          </div>
        </div>
      ) : null}

      {doc?.status === "cancelled" && doc.cancelReason ? (
        <Alert variant="destructive">
          <AlertDescription>
            <strong>Alasan pembatalan:</strong> {doc.cancelReason}
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Header Penerimaan Barang (GR)</CardTitle>
          <CardDescription>
            Pilih PO yang sudah disetujui. Penerimaan boleh bertahap dan tidak boleh
            melebihi sisa qty PO (S-1, AB-11).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Purchase Order Acuan *</Label>
            {doc ? (
              <div className="flex h-9 items-center justify-between rounded-md border border-border bg-slate-50 px-3 text-sm">
                <Link
                  href={`/pembelian/po/${doc.poId}`}
                  className="font-mono font-semibold text-primary hover:underline"
                >
                  {doc.poNumber ?? doc.poId}
                </Link>
                <span className="text-xs text-muted-foreground">
                  {doc.supplierName}
                </span>
              </div>
            ) : (
              <Select
                value={poId}
                onValueChange={setPoId}
                disabled={!isEditable || receivablePos.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pilih PO yang disetujui..." />
                </SelectTrigger>
                <SelectContent>
                  {receivablePos.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.number} — {p.supplierName} ({p.warehouseName})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="gr-date">Tanggal Penerimaan *</Label>
            <Input
              id="gr-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={!isEditable}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label>Gudang Tujuan</Label>
            <Input
              value={doc?.warehouseName ?? poDetails?.warehouseName ?? "-"}
              disabled
            />
          </div>

          <div className="space-y-1.5">
            <Label>Pemasok</Label>
            <Input
              value={doc?.supplierName ?? poDetails?.supplierName ?? "-"}
              disabled
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="gr-note">Catatan Penerimaan</Label>
            <Textarea
              id="gr-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={!isEditable}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Barang Diterima</CardTitle>
          <CardDescription>
            Sesuaikan qty datang jika pengiriman datang sebagian.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Tidak ada baris barang yang tersisa pada PO ini.
            </p>
          ) : (
            lines.map((line) => {
              const unitObj = line.units.find((u) => u.unit === line.unit);
              let incomingBase = "0";
              let overLimit = false;
              let qtyValid = true;
              try {
                if (line.include && line.qty.trim()) {
                  incomingBase = toBaseQty(line.qty, unitObj?.factor ?? "1");
                  overLimit =
                    toScaledInt(incomingBase) >
                    toScaledInt(line.remainingBaseQty);
                }
              } catch {
                qtyValid = false;
              }

              return (
                <div
                  key={line.poLineId}
                  className="rounded-lg border border-border p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold">
                        <span className="font-mono text-xs text-primary mr-1.5">
                          {line.sku}
                        </span>
                        {line.itemName}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground tabular-nums">
                        <span>
                          Dipesan: {formatQty(line.orderedBaseQty)} {line.baseUnit}
                        </span>
                        <span>
                          Sudah diterima: {formatQty(line.alreadyReceivedBaseQty)}{" "}
                          {line.baseUnit}
                        </span>
                        <span className="font-semibold text-foreground">
                          Sisa PO: {formatQty(line.remainingBaseQty)} {line.baseUnit}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {overLimit ? (
                        <Badge variant="destructive">Melebihi sisa PO!</Badge>
                      ) : line.include ? (
                        <Badge variant="success" className="tabular-nums">
                          +{formatQty(incomingBase)} {line.baseUnit}
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Dilewati</Badge>
                      )}
                      {isEditable && lines.length > 1 ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            updateLine(line.poLineId, { include: !line.include })
                          }
                        >
                          {line.include ? "Lewati" : "Sertakan"}
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {line.include ? (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label className="text-xs">Satuan Terima</Label>
                        <Select
                          value={line.unit}
                          onValueChange={(val) =>
                            updateLine(line.poLineId, { unit: val })
                          }
                          disabled={!isEditable}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {line.units.map((u) => (
                              <SelectItem key={u.unit} value={u.unit}>
                                {u.unit} (×{formatQty(u.factor)})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs">Qty Datang *</Label>
                        <Input
                          inputMode="decimal"
                          value={line.qty}
                          onChange={(e) =>
                            updateLine(line.poLineId, { qty: e.target.value })
                          }
                          disabled={!isEditable}
                        />
                        {!qtyValid ? (
                          <span className="text-[11px] text-red-600">
                            Format angka tidak valid
                          </span>
                        ) : null}
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs">Harga Beli / Satuan (Rp)</Label>
                        <Input
                          type="number"
                          min={0}
                          value={line.cost}
                          onChange={(e) =>
                            updateLine(line.poLineId, { cost: e.target.value })
                          }
                          disabled={!isEditable}
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </CardContent>

        <CardFooter className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
          <div className="flex gap-2">
            {doc && isEditable ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setDeleteOpen(true)}
                disabled={busy}
              >
                <Trash2 className="h-4 w-4" />
                Hapus Draft
              </Button>
            ) : null}
            {doc && doc.status === "posted" && canWrite ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setCancelOpen(true)}
                disabled={busy}
              >
                <XCircle className="h-4 w-4" />
                Batalkan Penerimaan
              </Button>
            ) : null}
          </div>

          {isEditable ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                variant="outline"
                disabled={busy || includedLines.length === 0}
              >
                <Save className="h-4 w-4" />
                {busy ? "Menyimpan..." : "Simpan Draft"}
              </Button>
              <Button
                type="button"
                onClick={handlePost}
                disabled={busy || includedLines.length === 0}
              >
                <CheckCircle2 className="h-4 w-4" />
                {busy ? "Memproses..." : "Posting Penerimaan"}
              </Button>
            </div>
          ) : null}
        </CardFooter>
      </Card>

      {doc ? (
        <>
          <ConfirmDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title="Hapus Draft Penerimaan?"
            description="Draft penerimaan barang ini akan dihapus permanen."
            confirmLabel="Ya, Hapus"
            onConfirm={handleDeleteDraft}
          />

          <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>
                  Batalkan Penerimaan {doc.number ?? ""}?
                </DialogTitle>
                <DialogDescription>
                  Stok di gudang akan dikurangi kembali dan sisa qty PO diperbarui.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCancel} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="gr-cancel-reason">Alasan Pembatalan *</Label>
                  <Textarea
                    id="gr-cancel-reason"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    required
                  />
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCancelOpen(false)}
                    disabled={busy}
                  >
                    Tutup
                  </Button>
                  <Button type="submit" variant="destructive" disabled={busy}>
                    {busy ? "Membatalkan..." : "Konfirmasi Batalkan"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
    </form>
  );
}
