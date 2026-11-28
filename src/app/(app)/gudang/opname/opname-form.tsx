"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Layers, Plus, Save, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
  deleteStockDocDraftAction,
  getWarehouseStockSnapshotAction,
  postOpnameAction,
  saveOpnameDraftAction,
} from "@/actions/stock";
import type { OpnameCountEntry } from "@/db/schema/stock";
import { formatDateTime, formatQty } from "@/lib/format";
import { computeOpnameLine } from "@/lib/stock-calc";
import { formatMultiUnitBreakdown, toScaledInt } from "@/lib/units";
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

export type OpnameInitialDoc = {
  id: string;
  number: string | null;
  date: string;
  warehouseId: string;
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
    systemBaseQty: string | null;
    physicalBaseQty: string | null;
    diffBaseQty: string;
    countBreakdown: OpnameCountEntry[] | null;
  }>;
};

type OpnameLineDraft = {
  itemId: string;
  countsByUnit: Record<string, string>;
  frozenSystemQty?: string;
};

const PRESET_REASONS = [
  "Stock opname berkala",
  "Barang rusak / kedaluwarsa",
  "Koreksi selisih fisik",
];

export function OpnameForm({
  doc,
  warehouses,
  items,
  initialBalances,
  defaultDate,
  canWrite,
}: {
  doc: OpnameInitialDoc | null;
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
  const [reason, setReason] = useState(doc?.reason ?? "Stock opname berkala");
  const [note, setNote] = useState(doc?.note ?? "");
  const [balanceByItem, setBalanceByItem] = useState<Record<string, string>>(
    initialBalances
  );

  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const [lines, setLines] = useState<OpnameLineDraft[]>(() => {
    if (doc && doc.lines.length > 0) {
      return doc.lines.map((l) => {
        const countsByUnit: Record<string, string> = {};
        for (const entry of l.countBreakdown ?? []) {
          countsByUnit[entry.unit] = entry.qty;
        }
        return {
          itemId: l.itemId,
          countsByUnit,
          frozenSystemQty: l.systemBaseQty ?? "0",
        };
      });
    }
    return [];
  });

  const [selectedAddItemId, setSelectedAddItemId] = useState<string>(
    items[0]?.id ?? ""
  );
  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!warehouseId || !isEditable) return;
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
  }, [warehouseId, isEditable]);

  const addedItemIds = useMemo(
    () => new Set(lines.map((l) => l.itemId)),
    [lines]
  );

  const availableToAdd = useMemo(
    () => items.filter((i) => !addedItemIds.has(i.id)),
    [items, addedItemIds]
  );

  function createEmptyCounts(item: StockFormItemOption): Record<string, string> {
    const counts: Record<string, string> = {};
    for (const u of item.units) {
      counts[u.unit] = "0";
    }
    return counts;
  }

  function handleAddSingleItem() {
    const targetId = availableToAdd.some((i) => i.id === selectedAddItemId)
      ? selectedAddItemId
      : availableToAdd[0]?.id;
    if (!targetId) return;
    const item = itemMap.get(targetId);
    if (!item) return;

    setLines((prev) => [
      ...prev,
      { itemId: item.id, countsByUnit: createEmptyCounts(item) },
    ]);
    const nextRemaining = availableToAdd.find((i) => i.id !== targetId);
    setSelectedAddItemId(nextRemaining?.id ?? "");
  }

  function handleLoadStockedItems() {
    const additions: OpnameLineDraft[] = [];
    for (const item of items) {
      if (addedItemIds.has(item.id)) continue;
      const bal = balanceByItem[item.id] ?? "0";
      if (toScaledInt(bal) > 0n) {
        additions.push({
          itemId: item.id,
          countsByUnit: createEmptyCounts(item),
        });
      }
    }
    if (additions.length === 0) {
      toast.info("Tidak ada barang berstok tambahan di gudang ini.");
      return;
    }
    setLines((prev) => [...prev, ...additions]);
    toast.success(`${additions.length} barang berstok ditambahkan.`);
  }

  function updateUnitCount(itemId: string, unit: string, value: string) {
    setLines((prev) =>
      prev.map((row) =>
        row.itemId === itemId
          ? {
              ...row,
              countsByUnit: { ...row.countsByUnit, [unit]: value },
            }
          : row
      )
    );
  }

  function removeLine(itemId: string) {
    setLines((prev) => prev.filter((l) => l.itemId !== itemId));
  }

  function buildPayload() {
    return {
      id: doc?.id,
      version: doc?.version,
      date,
      warehouseId,
      reason,
      note,
      lines: lines.map((l) => {
        const item = itemMap.get(l.itemId);
        const units = item?.units ?? [];
        return {
          itemId: l.itemId,
          counts: units.map((u) => ({
            unit: u.unit,
            qty: l.countsByUnit[u.unit]?.trim() ? l.countsByUnit[u.unit].trim() : "0",
          })),
        };
      }),
    };
  }

  async function handleSaveDraft(e: FormEvent) {
    e.preventDefault();
    if (!isEditable) return;
    setBusy(true);
    try {
      const res = await saveOpnameDraftAction(buildPayload());
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Draft opname disimpan.");
      if (!doc) {
        router.push(`/gudang/opname/${res.data.id}`);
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
      const saved = await saveOpnameDraftAction(buildPayload());
      if (!saved.ok) {
        toast.error(saved.error);
        return;
      }
      const posted = await postOpnameAction({
        id: saved.data.id,
        version: saved.data.version,
      });
      if (!posted.ok) {
        toast.error(posted.error);
        if (!doc) {
          router.push(`/gudang/opname/${saved.data.id}`);
        } else {
          router.refresh();
        }
        return;
      }
      toast.success(posted.message ?? "Stock opname diposting.");
      if (!doc) {
        router.push(`/gudang/opname/${saved.data.id}`);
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
    router.push("/gudang/opname");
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
          <CardTitle>Header Stock Opname / Penyesuaian</CardTitle>
          <CardDescription>
            Hitung stok fisik dalam berbagai satuan (karton, dus, pcs). Sistem otomatis
            menghitung selisih terhadap stok tercatat saat diposting (S-4).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="op-date">Tanggal Opname *</Label>
            <Input
              id="op-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={!isEditable}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label>Gudang *</Label>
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

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="op-reason">Alasan Penyesuaian / Opname *</Label>
            <Input
              id="op-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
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
                    onClick={() => setReason(preset)}
                  >
                    {preset}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="op-note">Catatan</Label>
            <Textarea
              id="op-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={!isEditable}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Hitungan Fisik Multi-Satuan</CardTitle>
              <CardDescription>
                Masukkan jumlah fisik per satuan untuk setiap barang yang diperiksa.
              </CardDescription>
            </div>
            {isEditable ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleLoadStockedItems}
              >
                <Layers className="h-4 w-4" />
                Muat Barang Berstok
              </Button>
            ) : null}
          </div>

          {isEditable && availableToAdd.length > 0 ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="flex-1 max-w-md">
                <Select
                  value={
                    availableToAdd.some((i) => i.id === selectedAddItemId)
                      ? selectedAddItemId
                      : availableToAdd[0]?.id ?? ""
                  }
                  onValueChange={setSelectedAddItemId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih barang untuk ditambahkan..." />
                  </SelectTrigger>
                  <SelectContent>
                    {availableToAdd.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.sku} — {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddSingleItem}
              >
                <Plus className="h-4 w-4" />
                Tambah Barang
              </Button>
            </div>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-4">
          {lines.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Belum ada barang ditambahkan. Klik &ldquo;Muat Barang Berstok&rdquo; atau
              pilih barang di atas.
            </div>
          ) : (
            lines.map((line) => {
              const item = itemMap.get(line.itemId);
              if (!item) return null;

              const systemQty =
                status === "draft"
                  ? balanceByItem[item.id] ?? "0"
                  : line.frozenSystemQty ?? "0";

              let physicalBaseQty = "0";
              let diffBaseQty = "0";
              let calcValid = true;
              try {
                const calc = computeOpnameLine(
                  item.units.map((u) => ({
                    unit: u.unit,
                    qty: line.countsByUnit[u.unit]?.trim()
                      ? line.countsByUnit[u.unit].trim()
                      : "0",
                    factor: u.factor,
                  })),
                  systemQty
                );
                physicalBaseQty = calc.physicalBaseQty;
                diffBaseQty = calc.diffBaseQty;
              } catch {
                calcValid = false;
              }

              const diffScaled = calcValid ? toScaledInt(diffBaseQty) : 0n;

              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-border p-4 space-y-3 bg-card"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-foreground">
                        <span className="font-mono text-xs text-primary mr-1.5">
                          {item.sku}
                        </span>
                        {item.name}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                        Stok sistem:{" "}
                        <strong>
                          {formatQty(systemQty)} {item.baseUnit}
                        </strong>{" "}
                        ({formatMultiUnitBreakdown(systemQty, item.units)})
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!calcValid ? (
                        <Badge variant="destructive">Input tidak valid</Badge>
                      ) : diffScaled > 0n ? (
                        <Badge variant="success" className="tabular-nums">
                          Selisih +{formatQty(diffBaseQty)} {item.baseUnit}
                        </Badge>
                      ) : diffScaled < 0n ? (
                        <Badge variant="destructive" className="tabular-nums">
                          Selisih {formatQty(diffBaseQty)} {item.baseUnit}
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="tabular-nums">
                          Sesuai (0)
                        </Badge>
                      )}

                      {isEditable ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeLine(item.id)}
                          aria-label="Hapus barang dari opname"
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4">
                    {item.units.map((u) => (
                      <div key={u.unit} className="space-y-1">
                        <Label className="text-xs">
                          {u.unit} (×{formatQty(u.factor)})
                        </Label>
                        <Input
                          inputMode="decimal"
                          value={line.countsByUnit[u.unit] ?? "0"}
                          onChange={(e) =>
                            updateUnitCount(item.id, u.unit, e.target.value)
                          }
                          disabled={!isEditable}
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs text-muted-foreground tabular-nums">
                    <span>
                      Total fisik terhitung:{" "}
                      <strong className="text-foreground">
                        {calcValid ? `${formatQty(physicalBaseQty)} ${item.baseUnit}` : "-"}
                      </strong>
                    </span>
                    {calcValid ? (
                      <span>{formatMultiUnitBreakdown(physicalBaseQty, item.units)}</span>
                    ) : null}
                  </div>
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
                Batalkan Opname
              </Button>
            ) : null}
          </div>

          {isEditable ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                variant="outline"
                disabled={busy || lines.length === 0}
              >
                <Save className="h-4 w-4" />
                {busy ? "Menyimpan..." : "Simpan Draft"}
              </Button>
              <Button
                type="button"
                onClick={handlePost}
                disabled={busy || lines.length === 0}
              >
                <CheckCircle2 className="h-4 w-4" />
                {busy ? "Memproses..." : "Posting Penyesuaian"}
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
            title="Hapus Draft Opname?"
            description="Draft stock opname ini akan dihapus permanen."
            confirmLabel="Ya, Hapus"
            onConfirm={handleDeleteDraft}
          />
          <CancelDocDialog
            open={cancelOpen}
            onOpenChange={setCancelOpen}
            docId={doc.id}
            docNumber={doc.number}
            docLabel="Stock Opname"
          />
        </>
      ) : null}
    </form>
  );
}
