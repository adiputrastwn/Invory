"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  PackageCheck,
  Plus,
  Printer,
  Save,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  approvePoAction,
  cancelPoAction,
  closePoAction,
  deletePoDraftAction,
  getDefaultBuyPriceAction,
  rejectPoAction,
  savePoDraftAction,
  submitPoAction,
} from "@/actions/po";
import { formatDate, formatDateTime, formatQty, formatRupiah } from "@/lib/format";
import { calculateLineAmount, calculateTax } from "@/lib/tax";
import { fromScaledInt, toBaseQty, toScaledInt } from "@/lib/units";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DocStatusBadge } from "@/components/shared/doc-status-badge";
import { PoStatusBadge } from "@/components/shared/po-status-badge";

export type PoFormItemOption = {
  id: string;
  sku: string;
  name: string;
  baseUnit: string;
  taxable: boolean;
  units: Array<{ unit: string; factor: string; lastBuyPrice: number }>;
};

export type PoInitialDoc = {
  id: string;
  number: string | null;
  date: string;
  expectedDate: string | null;
  supplierId: string;
  warehouseId: string;
  status: string;
  version: number;
  createdBy: string | null;
  createdByName: string | null;
  submittedAt: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  rejectReason: string | null;
  closeReason: string | null;
  cancelReason: string | null;
  taxEnabled: boolean;
  taxRate: string;
  dppNum: number;
  dppDen: number;
  priceIncludesTax: boolean;
  discount: number;
  note: string;
  lines: Array<{
    id: string;
    itemId: string;
    unit: string;
    qty: string;
    factor: string;
    baseQty: string;
    price: number;
    discountPct: string;
    taxable: boolean;
    receivedBaseQty: string;
  }>;
  receipts: Array<{
    id: string;
    number: string | null;
    date: string;
    status: string;
  }>;
};

type PoLineDraft = {
  itemId: string;
  unit: string;
  qty: string;
  price: string;
  discountPct: string;
  priceHint?: string;
};

export function PoForm({
  doc,
  suppliers,
  warehouses,
  items,
  taxSnapshotDefaults,
  defaultDate,
  currentUserId,
  canWrite,
  canApprove,
  canReceiveStock,
}: {
  doc: PoInitialDoc | null;
  suppliers: Array<{ id: string; code: string; name: string; termDays: number }>;
  warehouses: Array<{ id: string; code: string; name: string }>;
  items: PoFormItemOption[];
  taxSnapshotDefaults: {
    taxEnabled: boolean;
    taxRate: string;
    dppNum: number;
    dppDen: number;
    priceIncludesTax: boolean;
  };
  defaultDate: string;
  currentUserId: string;
  canWrite: boolean;
  canApprove: boolean;
  canReceiveStock: boolean;
}) {
  const router = useRouter();
  const status = doc?.status ?? "draft";
  const isEditable = status === "draft" && canWrite;

  const [date, setDate] = useState(doc?.date ?? defaultDate);
  const [expectedDate, setExpectedDate] = useState(doc?.expectedDate ?? "");
  const [supplierId, setSupplierId] = useState(
    doc?.supplierId ?? suppliers[0]?.id ?? ""
  );
  const [warehouseId, setWarehouseId] = useState(
    doc?.warehouseId ?? warehouses[0]?.id ?? ""
  );
  const [taxEnabled, setTaxEnabled] = useState(
    doc?.taxEnabled ?? taxSnapshotDefaults.taxEnabled
  );
  const [discount, setDiscount] = useState(String(doc?.discount ?? 0));
  const [note, setNote] = useState(doc?.note ?? "");

  const taxRate = doc?.taxRate ?? taxSnapshotDefaults.taxRate;
  const dppNum = doc?.dppNum ?? taxSnapshotDefaults.dppNum;
  const dppDen = doc?.dppDen ?? taxSnapshotDefaults.dppDen;
  const priceIncludesTax =
    doc?.priceIncludesTax ?? taxSnapshotDefaults.priceIncludesTax;

  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const [lines, setLines] = useState<PoLineDraft[]>(() => {
    if (doc && doc.lines.length > 0) {
      return doc.lines.map((l) => ({
        itemId: l.itemId,
        unit: l.unit,
        qty: fromScaledInt(toScaledInt(l.qty)),
        price: String(l.price),
        discountPct: l.discountPct,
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
            price: String(firstUnit?.lastBuyPrice ?? 0),
            discountPct: "0",
          },
        ]
      : [];
  });

  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reasonModal, setReasonModal] = useState<{
    mode: "reject" | "close" | "cancel";
    title: string;
    description: string;
    confirmLabel: string;
  } | null>(null);
  const [reasonText, setReasonText] = useState("");

  async function lookupBuyPrice(
    idx: number,
    targetSupplierId: string,
    itemId: string,
    unit: string
  ) {
    const res = await getDefaultBuyPriceAction(targetSupplierId, itemId, unit);
    if (!res.ok || !res.data) return;
    setLines((prev) =>
      prev.map((row, i) =>
        i === idx && row.itemId === itemId && row.unit === unit
          ? {
              ...row,
              price: String(res.data!.price),
              priceHint:
                res.data!.source === "SUPPLIER_PO"
                  ? "Harga PO terakhir pemasok"
                  : "Harga beli terakhir barang",
            }
          : row
      )
    );
  }

  function addLine() {
    const firstItem = items[0];
    if (!firstItem) return;
    const firstUnit = firstItem.units[0];
    const nextIdx = lines.length;
    const unitName = firstUnit?.unit ?? firstItem.baseUnit;
    setLines((prev) => [
      ...prev,
      {
        itemId: firstItem.id,
        unit: unitName,
        qty: "1",
        price: String(firstUnit?.lastBuyPrice ?? 0),
        discountPct: "0",
      },
    ]);
    void lookupBuyPrice(nextIdx, supplierId, firstItem.id, unitName);
  }

  function updateLineItem(idx: number, nextItemId: string) {
    const item = itemMap.get(nextItemId);
    const firstUnit = item?.units[0];
    const unitName = firstUnit?.unit ?? item?.baseUnit ?? "";
    setLines((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              itemId: nextItemId,
              unit: unitName,
              price: String(firstUnit?.lastBuyPrice ?? 0),
              priceHint: undefined,
            }
          : row
      )
    );
    if (unitName) {
      void lookupBuyPrice(idx, supplierId, nextItemId, unitName);
    }
  }

  function updateLineUnit(idx: number, nextUnit: string) {
    const current = lines[idx];
    if (!current) return;
    const item = itemMap.get(current.itemId);
    const unitObj = item?.units.find((u) => u.unit === nextUnit);
    setLines((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              unit: nextUnit,
              price: String(unitObj?.lastBuyPrice ?? row.price),
              priceHint: undefined,
            }
          : row
      )
    );
    void lookupBuyPrice(idx, supplierId, current.itemId, nextUnit);
  }

  function updateLineField(
    idx: number,
    field: "qty" | "price" | "discountPct",
    value: string
  ) {
    setLines((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  }

  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  const taxPreview = useMemo(() => {
    try {
      const lineInputs = lines.map((l) => {
        const item = itemMap.get(l.itemId);
        const amount = calculateLineAmount(
          l.qty || "0",
          Math.max(0, Math.trunc(Number(l.price) || 0)),
          l.discountPct || "0"
        );
        return { amount, taxable: item?.taxable ?? true };
      });
      return {
        lineAmounts: lineInputs.map((l) => l.amount),
        summary: calculateTax(
          lineInputs,
          Math.max(0, Math.trunc(Number(discount) || 0)),
          {
            taxEnabled,
            taxRate,
            dppNum,
            dppDen,
            priceIncludesTax,
          }
        ),
      };
    } catch {
      return null;
    }
  }, [lines, itemMap, discount, taxEnabled, taxRate, dppNum, dppDen, priceIncludesTax]);

  function buildPayload() {
    return {
      id: doc?.id,
      version: doc?.version,
      date,
      expectedDate: expectedDate || null,
      supplierId,
      warehouseId,
      taxEnabled,
      discount: Math.max(0, Math.trunc(Number(discount) || 0)),
      note,
      lines: lines.map((l) => ({
        itemId: l.itemId,
        unit: l.unit,
        qty: l.qty,
        price: Math.max(0, Math.trunc(Number(l.price) || 0)),
        discountPct: l.discountPct || "0",
      })),
    };
  }

  async function handleSaveDraft(e: FormEvent) {
    e.preventDefault();
    if (!isEditable) return;
    setBusy(true);
    try {
      const res = await savePoDraftAction(buildPayload());
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Draft PO disimpan.");
      if (!doc) {
        router.push(`/pembelian/po/${res.data.id}`);
      } else {
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitForApproval() {
    if (!isEditable) return;
    setBusy(true);
    try {
      const saved = await savePoDraftAction(buildPayload());
      if (!saved.ok) {
        toast.error(saved.error);
        return;
      }
      const submitted = await submitPoAction({
        id: saved.data.id,
        version: saved.data.version,
      });
      if (!submitted.ok) {
        toast.error(submitted.error);
        if (!doc) router.push(`/pembelian/po/${saved.data.id}`);
        else router.refresh();
        return;
      }
      toast.success(submitted.message ?? "PO diajukan.");
      if (!doc) router.push(`/pembelian/po/${saved.data.id}`);
      else router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove() {
    if (!doc) return;
    setBusy(true);
    try {
      const res = await approvePoAction({ id: doc.id, version: doc.version });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "PO disetujui.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleReasonSubmit(e: FormEvent) {
    e.preventDefault();
    if (!doc || !reasonModal) return;
    setBusy(true);
    try {
      const payload = { id: doc.id, version: doc.version, reason: reasonText };
      const res =
        reasonModal.mode === "reject"
          ? await rejectPoAction(payload)
          : reasonModal.mode === "close"
          ? await closePoAction(payload)
          : await cancelPoAction(payload);

      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Berhasil.");
      setReasonModal(null);
      setReasonText("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDraft() {
    if (!doc) return;
    const res = await deletePoDraftAction(doc.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message ?? "Draft PO dihapus.");
    router.push("/pembelian/po");
    router.refresh();
  }

  const totalReceivedScaled = useMemo(
    () =>
      (doc?.lines ?? []).reduce(
        (acc, l) => acc + toScaledInt(l.receivedBaseQty),
        0n
      ),
    [doc]
  );

  const canCancelThisPo =
    doc &&
    doc.status === "open" &&
    totalReceivedScaled === 0n &&
    (canWrite || canApprove);
  const canCloseThisPo =
    doc &&
    (doc.status === "open" || doc.status === "partial") &&
    (canWrite || canApprove);
  const isCreator = Boolean(doc?.createdBy && doc.createdBy === currentUserId);

  return (
    <form onSubmit={handleSaveDraft} className="space-y-6">
      {doc ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3">
          <div className="flex items-center gap-3">
            <PoStatusBadge status={doc.status} />
            <span className="font-mono text-sm font-semibold">
              {doc.number ?? "Belum bernomor (Menunggu Persetujuan)"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>Dibuat: {doc.createdByName ?? "-"}</span>
            {doc.approvedByName && doc.approvedAt ? (
              <span>
                Disetujui: {doc.approvedByName} ({formatDateTime(doc.approvedAt)})
              </span>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <Link href={`/pembelian/po/${doc.id}/cetak`} target="_blank">
                <Printer className="h-4 w-4" />
                {status === "draft" || status === "pending_approval"
                  ? "Pratinjau Cetak (DRAFT)"
                  : status === "cancelled"
                  ? "Cetak (BATAL)"
                  : "Cetak PDF PO"}
              </Link>
            </Button>
          </div>
        </div>
      ) : null}

      {doc?.rejectReason && status === "draft" ? (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>PO Ditolak Atasan</AlertTitle>
          <AlertDescription>
            Alasan penolakan: <strong>{doc.rejectReason}</strong>. Silakan revisi dan
            ajukan persetujuan ulang.
          </AlertDescription>
        </Alert>
      ) : null}

      {doc?.closeReason ? (
        <Alert variant="info">
          <AlertDescription>
            <strong>PO Ditutup Manual:</strong> {doc.closeReason}
          </AlertDescription>
        </Alert>
      ) : null}

      {doc?.cancelReason ? (
        <Alert variant="destructive">
          <AlertDescription>
            <strong>Alasan Pembatalan:</strong> {doc.cancelReason}
          </AlertDescription>
        </Alert>
      ) : null}

      {status === "pending_approval" && isCreator ? (
        <Alert variant="warning">
          <Lock className="h-4 w-4" />
          <AlertDescription>
            PO ini Anda ajukan sendiri, sehingga hanya dapat disetujui atau ditolak oleh
            penyetuju lain yang berwenang (AB-14).
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Informasi Purchase Order</CardTitle>
          <CardDescription>
            Pengaturan pajak disalin ke PO saat dibuat. Nomor PO terbit otomatis saat
            disetujui (AB-10, AB-13).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Pemasok *</Label>
            <Select
              value={supplierId}
              onValueChange={setSupplierId}
              disabled={!isEditable}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pilih pemasok" />
              </SelectTrigger>
              <SelectContent>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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
            <Label htmlFor="po-date">Tanggal PO *</Label>
            <Input
              id="po-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={!isEditable}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="po-exp">Perkiraan Tanggal Datang</Label>
            <Input
              id="po-exp"
              type="date"
              value={expectedDate}
              onChange={(e) => setExpectedDate(e.target.value)}
              disabled={!isEditable}
            />
          </div>

          <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 lg:col-span-2">
            <div>
              <Label htmlFor="po-tax-enabled">PPN Berlaku pada PO Ini</Label>
              <p className="text-xs text-muted-foreground">
                Tarif {taxRate}% · DPP {dppNum}/{dppDen} ·{" "}
                {priceIncludesTax ? "Harga termasuk PPN" : "Harga belum termasuk PPN"}
              </p>
            </div>
            <Switch
              id="po-tax-enabled"
              checked={taxEnabled}
              onCheckedChange={setTaxEnabled}
              disabled={!isEditable}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
            <Label htmlFor="po-note">Catatan</Label>
            <Textarea
              id="po-note"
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
            <CardTitle>Rincian Barang PO</CardTitle>
            <CardDescription>
              Harga default diisi dari harga PO terakhir pemasok atau harga beli terakhir
              barang.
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

        <CardContent className="space-y-4">
          {isEditable ? (
            <div className="space-y-3">
              {lines.map((line, idx) => {
                const item = itemMap.get(line.itemId);
                const unitObj = item?.units.find((u) => u.unit === line.unit);
                const lineAmount = taxPreview?.lineAmounts[idx] ?? 0;
                let basePreview = "-";
                try {
                  if (unitObj && line.qty) {
                    basePreview = `${formatQty(toBaseQty(line.qty, unitObj.factor))} ${item?.baseUnit}`;
                  }
                } catch {
                  basePreview = "-";
                }

                return (
                  <div
                    key={idx}
                    className="grid gap-3 rounded-md border border-border p-3 lg:grid-cols-12 lg:items-end"
                  >
                    <div className="space-y-1 lg:col-span-4">
                      <Label className="text-xs">Barang *</Label>
                      <Select
                        value={line.itemId}
                        onValueChange={(val) => updateLineItem(idx, val)}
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
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <Badge variant={item?.taxable ? "default" : "outline"} className="text-[10px]">
                          {item?.taxable ? "Kena PPN" : "Bebas PPN"}
                        </Badge>
                        {line.priceHint ? <span>{line.priceHint}</span> : null}
                      </div>
                    </div>

                    <div className="space-y-1 lg:col-span-2">
                      <Label className="text-xs">Satuan *</Label>
                      <Select
                        value={line.unit}
                        onValueChange={(val) => updateLineUnit(idx, val)}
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

                    <div className="space-y-1 lg:col-span-1">
                      <Label className="text-xs">Qty *</Label>
                      <Input
                        value={line.qty}
                        onChange={(e) => updateLineField(idx, "qty", e.target.value)}
                        required
                      />
                      <div className="text-[10px] text-muted-foreground tabular-nums">
                        {basePreview}
                      </div>
                    </div>

                    <div className="space-y-1 lg:col-span-2">
                      <Label className="text-xs">Harga Satuan (Rp) *</Label>
                      <Input
                        type="number"
                        min={0}
                        value={line.price}
                        onChange={(e) => updateLineField(idx, "price", e.target.value)}
                        required
                      />
                    </div>

                    <div className="space-y-1 lg:col-span-1">
                      <Label className="text-xs">Disc %</Label>
                      <Input
                        value={line.discountPct}
                        onChange={(e) =>
                          updateLineField(idx, "discountPct", e.target.value)
                        }
                      />
                    </div>

                    <div className="space-y-1 lg:col-span-1 text-right">
                      <Label className="text-xs">Jumlah</Label>
                      <div className="h-9 flex items-center justify-end text-sm font-semibold tabular-nums">
                        {formatRupiah(lineAmount)}
                      </div>
                    </div>

                    <div className="lg:col-span-1 flex justify-end">
                      {lines.length > 1 ? (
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
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Barang</TableHead>
                  <TableHead>Satuan</TableHead>
                  <TableHead className="text-right">Qty PO</TableHead>
                  <TableHead className="text-right">Diterima (Dasar)</TableHead>
                  <TableHead className="text-right">Sisa (Dasar)</TableHead>
                  <TableHead className="text-right">Harga</TableHead>
                  <TableHead className="text-right">Disc%</TableHead>
                  <TableHead className="text-right">Jumlah</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(doc?.lines ?? []).map((l) => {
                  const item = itemMap.get(l.itemId);
                  const remScaled =
                    toScaledInt(l.baseQty) - toScaledInt(l.receivedBaseQty);
                  const lineAmt = calculateLineAmount(l.qty, l.price, l.discountPct);
                  return (
                    <TableRow key={l.id}>
                      <TableCell>
                        <div className="font-medium">{item?.name ?? "-"}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {item?.sku}
                        </div>
                      </TableCell>
                      <TableCell>{l.unit}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatQty(l.qty)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatQty(l.receivedBaseQty)} {item?.baseUnit}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        {formatQty(fromScaledInt(remScaled))} {item?.baseUnit}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatRupiah(l.price)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {Number(l.discountPct)}%
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">
                        {formatRupiah(lineAmt)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          {/* Ringkasan Pajak & Total */}
          {taxPreview ? (
            <div className="flex justify-end border-t border-border pt-4">
              <div className="w-full max-w-sm space-y-2 text-sm tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatRupiah(taxPreview.summary.subtotal)}</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-muted-foreground">Diskon Total (Rp)</span>
                  {isEditable ? (
                    <Input
                      type="number"
                      min={0}
                      className="h-8 w-36 text-right"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                    />
                  ) : (
                    <span>{formatRupiah(taxPreview.summary.discount)}</span>
                  )}
                </div>
                {taxEnabled ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        DPP ({dppNum}/{dppDen})
                      </span>
                      <span>{formatRupiah(taxPreview.summary.dpp)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        PPN {taxRate}%
                      </span>
                      <span>{formatRupiah(taxPreview.summary.tax)}</span>
                    </div>
                  </>
                ) : null}
                <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                  <span>TOTAL</span>
                  <span className="text-primary">
                    {formatRupiah(taxPreview.summary.total)}
                  </span>
                </div>
              </div>
            </div>
          ) : null}
        </CardContent>

        <CardFooter className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
          <div className="flex flex-wrap gap-2">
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

            {canCloseThisPo ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setReasonText("");
                  setReasonModal({
                    mode: "close",
                    title: `Tutup Manual PO ${doc.number ?? ""}?`,
                    description:
                      "Gunakan tutup manual apabila sisa barang tidak akan dikirim oleh pemasok.",
                    confirmLabel: "Tutup PO",
                  });
                }}
              >
                Tutup PO Manual
              </Button>
            ) : null}

            {canCancelThisPo ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setReasonText("");
                  setReasonModal({
                    mode: "cancel",
                    title: `Batalkan PO ${doc.number ?? ""}?`,
                    description:
                      "PO hanya bisa dibatalkan selama belum ada penerimaan barang (AB-12).",
                    confirmLabel: "Konfirmasi Batalkan PO",
                  });
                }}
              >
                <XCircle className="h-4 w-4" />
                Batalkan PO
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            {isEditable ? (
              <>
                <Button type="submit" variant="outline" disabled={busy}>
                  <Save className="h-4 w-4" />
                  {busy ? "Menyimpan..." : "Simpan Draft"}
                </Button>
                <Button
                  type="button"
                  onClick={handleSubmitForApproval}
                  disabled={busy}
                >
                  <Send className="h-4 w-4" />
                  {busy ? "Mengajukan..." : "Ajukan Persetujuan"}
                </Button>
              </>
            ) : null}

            {doc &&
            status === "pending_approval" &&
            canApprove &&
            !isCreator ? (
              <>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => {
                    setReasonText("");
                    setReasonModal({
                      mode: "reject",
                      title: "Tolak Pengajuan PO?",
                      description:
                        "PO akan dikembalikan ke status draft agar pembuat dapat merevisinya.",
                      confirmLabel: "Tolak PO",
                    });
                  }}
                >
                  <XCircle className="h-4 w-4" />
                  Tolak
                </Button>
                <Button type="button" onClick={handleApprove} disabled={busy}>
                  <CheckCircle2 className="h-4 w-4" />
                  {busy ? "Memproses..." : "Setujui & Terbitkan Nomor PO"}
                </Button>
              </>
            ) : null}

            {doc &&
            (status === "open" || status === "partial") &&
            canReceiveStock ? (
              <Button asChild>
                <Link href={`/pembelian/penerimaan/baru?poId=${doc.id}`}>
                  <PackageCheck className="h-4 w-4" />
                  Buat Penerimaan Barang
                </Link>
              </Button>
            ) : null}
          </div>
        </CardFooter>
      </Card>

      {doc && doc.receipts.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Riwayat Penerimaan Barang (GR)</CardTitle>
            <CardDescription>
              Dokumen penerimaan yang mengacu pada PO ini.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No. GR</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {doc.receipts.map((gr) => (
                  <TableRow key={gr.id}>
                    <TableCell className="font-mono text-xs font-semibold">
                      {gr.number ?? "(Draft)"}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {formatDate(gr.date)}
                    </TableCell>
                    <TableCell>
                      <DocStatusBadge status={gr.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/pembelian/penerimaan/${gr.id}`}>Buka</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      {doc ? (
        <>
          <ConfirmDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title="Hapus Draft PO?"
            description="Draft Purchase Order ini akan dihapus permanen."
            confirmLabel="Ya, Hapus"
            onConfirm={handleDeleteDraft}
          />

          <Dialog
            open={Boolean(reasonModal)}
            onOpenChange={(o) => !o && setReasonModal(null)}
          >
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>{reasonModal?.title}</DialogTitle>
                <DialogDescription>{reasonModal?.description}</DialogDescription>
              </DialogHeader>
              <form onSubmit={handleReasonSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="po-action-reason">Alasan *</Label>
                  <Textarea
                    id="po-action-reason"
                    value={reasonText}
                    onChange={(e) => setReasonText(e.target.value)}
                    required
                  />
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setReasonModal(null)}
                    disabled={busy}
                  >
                    Batal
                  </Button>
                  <Button type="submit" variant="destructive" disabled={busy}>
                    {busy ? "Memproses..." : reasonModal?.confirmLabel}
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
