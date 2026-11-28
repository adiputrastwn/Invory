"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Plus, Save, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
  deleteStockDocDraftAction,
  getWarehouseStockSnapshotAction,
  postTransferAction,
  saveTransferDraftAction,
} from "@/actions/stock";
import { formatDateTime, formatQty } from "@/lib/format";
import { formatMultiUnitBreakdown, toBaseQty } from "@/lib/units";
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
import type { StockFormItemOption } from "../barang-masuk/stock-in-form";

export type TransferInitialDoc = {
  id: string;
  number: string | null;
  date: string;
  warehouseId: string;
  toWarehouseId: string;
  status: string;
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
  }>;
};

type TransferLineDraft = {
  itemId: string;
  unit: string;
  qty: string;
};

export function TransferForm({
  doc,
  warehouses,
  items,
  initialBalances,
  defaultDate,
  canWrite,
}: {
  doc: TransferInitialDoc | null;
  warehouses: Array<{ id: string; code: string; name: string }>;
  items: StockFormItemOption[];
  initialBalances: Record<string, string>;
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
  const [toWarehouseId, setToWarehouseId] = useState(
    doc?.toWarehouseId ??
      warehouses.find((w) => w.id !== (doc?.warehouseId ?? warehouses[0]?.id))?.id ??
      ""
  );
  const [note, setNote] = useState(doc?.note ?? "");
  const [balanceByItem, setBalanceByItem] = useState<Record<string, string>>(
    initialBalances
  );
  const [lines, setLines] = useState<TransferLineDraft[]>(() => {
    if (doc && doc.lines.length > 0) {
      return doc.lines;
    }
    const firstItem = items[0];
    return firstItem
      ? [{ itemId: firstItem.id, unit: firstItem.baseUnit, qty: "1" }]
      : [];
  });

  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  useEffect(() => {
    let cancelled = false;
    if (!warehouseId) return;
    getWarehouseStockSnapshotAction(warehouseId).then((res) => {
      if (cancelled || !res.ok) return;
      const next: Record<string, string> = {};
      for (const row of res.data) {
        next[row.itemId] = row.qty;
      }
      setBalanceByItem(next);
    });
    return () => {
      cancelled = true;
    };
  }, [warehouseId]);

  function handleOriginChange(nextOrigin: string) {
    setWarehouseId(nextOrigin);
    if (nextOrigin === toWarehouseId) {
      const alt = warehouses.find((w) => w.id !== nextOrigin);
      setToWarehouseId(alt?.id ?? "");
    }
  }

  function addLine() {
    const firstItem = items[0];
    if (!firstItem) return;
    setLines((prev) => [
      ...prev,
      { itemId: firstItem.id, unit: firstItem.baseUnit, qty: "1" },
    ]);
  }

  function updateLineItem(idx: number, nextItemId: string) {
    const item = itemMap.get(nextItemId);
    setLines((prev) =>
      prev.map((row, i) =>
        i === idx
          ? { itemId: nextItemId, unit: item?.baseUnit ?? "", qty: row.qty }
          : row
      )
    );
  }

  function updateLineField(idx: number, field: "unit" | "qty", value: string) {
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
      toWarehouseId,
      note,
      lines,
    };
  }

  async function handleSaveDraft(e: FormEvent) {
    e.preventDefault();
    if (!isEditable) return;
    setBusy(true);
    try {
      const res = await saveTransferDraftAction(buildPayload());
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Draft disimpan.");
      if (!doc) {
        router.push(`/gudang/transfer/${res.data.id}`);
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
      const saved = await saveTransferDraftAction(buildPayload());
      if (!saved.ok) {
        toast.error(saved.error);
        return;
      }
      const posted = await postTransferAction({
        id: saved.data.id,
        version: saved.data.version,
      });
      if (!posted.ok) {
        toast.error(posted.error);
        if (!doc) {
          router.push(`/gudang/transfer/${saved.data.id}`);
        } else {
          router.refresh();
        }
        return;
      }
      toast.success(posted.message ?? "Transfer diposting.");
      if (!doc) {
        router.push(`/gudang/transfer/${saved.data.id}`);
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
    router.push("/gudang/transfer");
    router.refresh();
  }

  return (
    <form onSubmit={handleSaveDraft} className="space-y-6">
      {warehouses.length < 2 ? (
        <Alert variant="warning">
          <AlertDescription>
            Transfer membutuhkan minimal 2 gudang aktif. Tambahkan gudang baru di menu
            Master Gudang terlebih dahulu.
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
          <CardTitle>Header Transfer Antar Gudang</CardTitle>
          <CardDescription>
            Memindahkan stok dari gudang asal ke gudang tujuan dalam satu transaksi
            atomik (S-3).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="tr-date">Tanggal *</Label>
            <Input
              id="tr-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={!isEditable}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label>Gudang Asal *</Label>
            <Select
              value={warehouseId}
              onValueChange={handleOriginChange}
              disabled={!isEditable}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pilih gudang asal" />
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
            <Label>Gudang Tujuan *</Label>
            <Select
              value={toWarehouseId}
              onValueChange={setToWarehouseId}
              disabled={!isEditable}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pilih gudang tujuan" />
              </SelectTrigger>
              <SelectContent>
                {warehouses
                  .filter((w) => w.id !== warehouseId)
                  .map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="tr-note">Catatan</Label>
            <Textarea
              id="tr-note"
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
            <CardTitle>Barang yang Ditransfer</CardTitle>
            <CardDescription>
              Saldo gudang asal ditampilkan untuk membantu pengecekan sebelum posting.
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
            const availQty = balanceByItem[line.itemId] ?? "0";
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
                <div className="space-y-1 sm:col-span-5">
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
                  {item ? (
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      Stok asal: <strong>{formatQty(availQty)} {item.baseUnit}</strong>{" "}
                      ({formatMultiUnitBreakdown(availQty, item.units)})
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1 sm:col-span-3">
                  <Label className="text-xs">Satuan *</Label>
                  <Select
                    value={line.unit}
                    onValueChange={(val) => updateLineField(idx, "unit", val)}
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

                <div className="space-y-1 sm:col-span-3">
                  <Label className="text-xs">Qty Transfer *</Label>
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
                Batalkan Transfer
              </Button>
            ) : null}
          </div>

          {isEditable ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                variant="outline"
                disabled={busy || warehouses.length < 2}
              >
                <Save className="h-4 w-4" />
                {busy ? "Menyimpan..." : "Simpan Draft"}
              </Button>
              <Button
                type="button"
                onClick={handlePost}
                disabled={busy || warehouses.length < 2}
              >
                <CheckCircle2 className="h-4 w-4" />
                {busy ? "Memproses..." : "Posting Transfer"}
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
            title="Hapus Draft Transfer?"
            description="Draft transfer ini akan dihapus permanen."
            confirmLabel="Ya, Hapus"
            onConfirm={handleDeleteDraft}
          />
          <CancelDocDialog
            open={cancelOpen}
            onOpenChange={setCancelOpen}
            docId={doc.id}
            docNumber={doc.number}
            docLabel="Transfer"
          />
        </>
      ) : null}
    </form>
  );
}
