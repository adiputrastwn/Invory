"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Plus, Save, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
  deleteStockDocDraftAction,
  postStockInAction,
  saveStockInDraftAction,
} from "@/actions/stock";
import { formatDateTime, formatQty } from "@/lib/format";
import { toBaseQty } from "@/lib/units";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { CancelDocDialog } from "@/components/shared/cancel-doc-dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DocStatusBadge } from "@/components/shared/doc-status-badge";

export type StockFormItemOption = {
  id: string;
  sku: string;
  name: string;
  baseUnit: string;
  units: Array<{ unit: string; factor: string; lastBuyPrice: number }>;
};

export type StockInInitialDoc = {
  id: string;
  number: string | null;
  date: string;
  warehouseId: string;
  supplierId: string | null;
  status: string;
  reason: string;
  note: string;
  version: number;
  postedByName: string | null;
  postedAt: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  lines: Array<{
    itemId: string;
    unit: string;
    qty: string;
    cost: number;
  }>;
};

type LineDraft = {
  itemId: string;
  unit: string;
  qty: string;
  cost: string;
};

const PRESET_REASONS = ["Saldo awal", "Retur penjualan", "Hibah / bonus", "Lainnya"];

export function StockInForm({
  doc,
  warehouses,
  suppliers,
  items,
  defaultDate,
  canWrite,
}: {
  doc: StockInInitialDoc | null;
  warehouses: Array<{ id: string; code: string; name: string }>;
  suppliers: Array<{ id: string; code: string; name: string }>;
  items: StockFormItemOption[];
  defaultDate: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const status = doc?.status ?? "draft";
  const isEditable = status === "draft" && canWrite;

  const [date, setDate] = useState(doc?.date ?? defaultDate);
  const [warehouseId, setWarehouseId] = useState(
    doc?.warehouseId ?? warehouses[0]?.id ?? ""
  );
  const [supplierId, setSupplierId] = useState(doc?.supplierId ?? "__NONE__");
  const [reason, setReason] = useState(doc?.reason ?? "Saldo awal");
  const [note, setNote] = useState(doc?.note ?? "");
  const [lines, setLines] = useState<LineDraft[]>(() => {
    if (doc && doc.lines.length > 0) {
      return doc.lines.map((l) => ({
        itemId: l.itemId,
        unit: l.unit,
        qty: l.qty,
        cost: String(l.cost),
      }));
    }
    const firstItem = items[0];
    const firstUnit = firstItem?.units[0];
    return firstItem
      ? [
          {
            itemId: firstItem.id,
            unit: firstUnit?.unit ?? firstItem.baseUnit,
            qty: "1",
            cost: String(firstUnit?.lastBuyPrice ?? 0),
          },
        ]
      : [];
  });

  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  function addLine() {
    const firstItem = items[0];
    if (!firstItem) return;
    const firstUnit = firstItem.units[0];
    setLines((prev) => [
      ...prev,
      {
        itemId: firstItem.id,
        unit: firstUnit?.unit ?? firstItem.baseUnit,
        qty: "1",
        cost: String(firstUnit?.lastBuyPrice ?? 0),
      },
    ]);
  }

  function updateLineItem(idx: number, nextItemId: string) {
    const item = itemMap.get(nextItemId);
    const firstUnit = item?.units[0];
    setLines((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              itemId: nextItemId,
              unit: firstUnit?.unit ?? item?.baseUnit ?? "",
              qty: row.qty,
              cost: String(firstUnit?.lastBuyPrice ?? 0),
            }
          : row
      )
    );
  }

  function updateLineUnit(idx: number, nextUnit: string) {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const item = itemMap.get(row.itemId);
        const unitObj = item?.units.find((u) => u.unit === nextUnit);
        return {
          ...row,
          unit: nextUnit,
          cost: String(unitObj?.lastBuyPrice ?? row.cost),
        };
      })
    );
  }

  function updateLineField(idx: number, field: "qty" | "cost", value: string) {
    setLines((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  }

  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  function buildPayload() {
    return {
      id: doc?.id,
      version: doc?.version,
      date,
      warehouseId,
      supplierId: supplierId === "__NONE__" ? null : supplierId,
      reason,
      note,
      lines: lines.map((l) => ({
        itemId: l.itemId,
        unit: l.unit,
        qty: l.qty,
        cost: Number(l.cost || 0),
      })),
    };
  }

  async function handleSaveDraft(e: FormEvent) {
    e.preventDefault();
    if (!isEditable) return;
    setBusy(true);
    try {
      const res = await saveStockInDraftAction(buildPayload());
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Draft disimpan.");
      if (!doc) {
        router.push(`/gudang/barang-masuk/${res.data.id}`);
      } else {
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handlePost() {
    if (!isEditable) return;
    setBusy(true);
    try {
      const saved = await saveStockInDraftAction(buildPayload());
      if (!saved.ok) {
        toast.error(saved.error);
        return;
      }
      const posted = await postStockInAction({
        id: saved.data.id,
        version: saved.data.version,
      });
      if (!posted.ok) {
        toast.error(posted.error);
        if (!doc) {
          router.push(`/gudang/barang-masuk/${saved.data.id}`);
        } else {
          router.refresh();
        }
        return;
      }
      toast.success(posted.message ?? "Dokumen diposting.");
      if (!doc) {
        router.push(`/gudang/barang-masuk/${saved.data.id}`);
      } else {
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDraft() {
    if (!doc) return;
    const res = await deleteStockDocDraftAction(doc.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message ?? "Draft dihapus.");
    router.push("/gudang/barang-masuk");
    router.refresh();
  }

  return (
    <form onSubmit={handleSaveDraft} className="space-y-6">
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
          <CardTitle>Header Barang Masuk</CardTitle>
          <CardDescription>
            Barang masuk tanpa PO (saldo awal, retur, hibah). Nomor BM terbit saat
            posting.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="in-date">Tanggal Dokumen *</Label>
            <Input
              id="in-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={!isEditable}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label>Gudang Tujuan *</Label>
            <Select
              value={warehouseId}
              onValueChange={setWarehouseId}
              disabled={!isEditable}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pilih gudang" />
              </SelectTrigger>
              <SelectContent>
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Pemasok (Opsional)</Label>
            <Select
              value={supplierId}
              onValueChange={setSupplierId}
              disabled={!isEditable}
            >
              <SelectTrigger>
                <SelectValue placeholder="Tanpa pemasok" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__NONE__">-- Tanpa Pemasok --</SelectItem>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="in-reason">Alasan Barang Masuk *</Label>
            <Input
              id="in-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Saldo awal / Retur / Hibah"
              disabled={!isEditable}
              required
            />
            {isEditable ? (
              <div className="flex flex-wrap gap-1 pt-1">
                {PRESET_REASONS.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-xs"
                    onClick={() => setReason(preset === "Lainnya" ? "" : preset)}
                  >
                    {preset}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="in-note">Catatan</Label>
            <Textarea
              id="in-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={!isEditable}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Daftar Barang</CardTitle>
            <CardDescription>
              Stok bertambah ke gudang sebesar Qty × Faktor konversi saat diposting.
            </CardDescription>
          </div>
          {isEditable ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addLine}
              disabled={items.length === 0}
            >
              <Plus className="h-4 w-4" />
              Tambah Baris
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {lines.map((line, idx) => {
            const item = itemMap.get(line.itemId);
            const unitObj = item?.units.find((u) => u.unit === line.unit);
            let baseQtyDisplay = "-";
            try {
              if (unitObj && line.qty.trim()) {
                baseQtyDisplay = `${formatQty(toBaseQty(line.qty, unitObj.factor))} ${item?.baseUnit}`;
              }
            } catch {
              baseQtyDisplay = "-";
            }

            return (
              <div
                key={idx}
                className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-12 sm:items-end"
              >
                <div className="space-y-1 sm:col-span-4">
                  <Label className="text-xs">Barang *</Label>
                  <Select
                    value={line.itemId}
                    onValueChange={(val) => updateLineItem(idx, val)}
                    disabled={!isEditable}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Pilih barang" />
                    </SelectTrigger>
                    <SelectContent>
                      {items.map((it) => (
                        <SelectItem key={it.id} value={it.id}>
                          {it.sku} — {it.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Satuan *</Label>
                  <Select
                    value={line.unit}
                    onValueChange={(val) => updateLineUnit(idx, val)}
                    disabled={!isEditable}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Satuan" />
                    </SelectTrigger>
                    <SelectContent>
                      {(item?.units ?? []).map((u) => (
                        <SelectItem key={u.unit} value={u.unit}>
                          {u.unit} (×{formatQty(u.factor)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Qty *</Label>
                  <Input
                    value={line.qty}
                    onChange={(e) => updateLineField(idx, "qty", e.target.value)}
                    disabled={!isEditable}
                    required
                  />
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    = {baseQtyDisplay}
                  </div>
                </div>

                <div className="space-y-1 sm:col-span-3">
                  <Label className="text-xs">HPP / Satuan (Rp)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={line.cost}
                    onChange={(e) => updateLineField(idx, "cost", e.target.value)}
                    disabled={!isEditable}
                  />
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  {isEditable && lines.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeLine(idx)}
                      aria-label="Hapus baris"
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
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
                Batalkan Dokumen
              </Button>
            ) : null}
          </div>

          {isEditable ? (
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="outline" disabled={busy}>
                <Save className="h-4 w-4" />
                {busy ? "Menyimpan..." : "Simpan Draft"}
              </Button>
              <Button type="button" onClick={handlePost} disabled={busy}>
                <CheckCircle2 className="h-4 w-4" />
                {busy ? "Memproses..." : "Posting Dokumen"}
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
            title="Hapus Draft Barang Masuk?"
            description="Draft ini akan dihapus permanen."
            confirmLabel="Ya, Hapus"
            onConfirm={handleDeleteDraft}
          />
          <CancelDocDialog
            open={cancelOpen}
            onOpenChange={setCancelOpen}
            docId={doc.id}
            docNumber={doc.number}
            docLabel="Barang Masuk"
          />
        </>
      ) : null}
    </form>
  );
}
