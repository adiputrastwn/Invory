"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Banknote,
  CheckCircle2,
  Lock,
  Plus,
  Printer,
  Save,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  cancelInvoiceAction,
  deleteInvoiceDraftAction,
  getUnbilledDosForCustomerAction,
  postInvoiceAction,
  saveInvoiceDraftAction,
  type UnbilledDoOption,
} from "@/actions/invoice";
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatQty,
  formatRupiah,
} from "@/lib/format";
import {
  computeDueDate,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "@/lib/invoice-status";
import { calculateLineAmount, calculateTax } from "@/lib/tax";
import { terbilangRupiah } from "@/lib/terbilang";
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
import { Checkbox } from "@/components/ui/checkbox";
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
import { InvoiceStatusBadge } from "@/components/shared/invoice-status-badge";
import { DeletePaymentButton } from "@/app/(app)/penjualan/pembayaran/payment-actions-client";
import { RecordPaymentDialog } from "@/app/(app)/penjualan/pembayaran/record-payment-dialog";

export type InvoiceCustomerOption = {
  id: string;
  code: string;
  name: string;
  termDays: number;
};

export type InvoiceInitialDoc = {
  id: string;
  number: string | null;
  date: string;
  dueDate: string;
  customerId: string;
  status: string;
  version: number;
  taxEnabled: boolean;
  taxRate: string;
  dppNum: number;
  dppDen: number;
  priceIncludesTax: boolean;
  discount: number;
  total: number;
  paidAmount: number;
  note: string;
  createdByName: string | null;
  postedByName: string | null;
  postedAt: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  lines: Array<{
    id: string;
    doLineId: string | null;
    doId: string | null;
    doNumber: string | null;
    itemId: string | null;
    unit: string;
    description: string;
    qty: string;
    price: number;
    discountPct: string;
    taxable: boolean;
  }>;
  payments: Array<{
    id: string;
    number: string;
    date: string;
    amount: number;
    method: string;
    reference: string;
    createdByName: string | null;
  }>;
};

type LineDraft = {
  key: string;
  doLineId: string | null;
  doId: string | null;
  doNumber: string | null;
  itemId: string | null;
  description: string;
  unit: string;
  qty: string;
  price: string;
  discountPct: string;
  taxable: boolean;
};

function makeManualLine(): LineDraft {
  return {
    key: `manual-${Date.now()}-${Math.random()}`,
    doLineId: null,
    doId: null,
    doNumber: null,
    itemId: null,
    description: "",
    unit: "Ls",
    qty: "1",
    price: "0",
    discountPct: "0",
    taxable: false,
  };
}

export function InvoiceForm({
  doc,
  customers,
  initialCustomerId,
  initialSelectedDoId,
  initialUnbilledDos,
  taxSnapshotDefaults,
  defaultDate,
  canWrite,
  canCancel,
  canWritePayment,
}: {
  doc: InvoiceInitialDoc | null;
  customers: InvoiceCustomerOption[];
  initialCustomerId?: string;
  initialSelectedDoId?: string;
  initialUnbilledDos: UnbilledDoOption[];
  taxSnapshotDefaults: {
    taxEnabled: boolean;
    taxRate: string;
    dppNum: number;
    dppDen: number;
    priceIncludesTax: boolean;
  };
  defaultDate: string;
  canWrite: boolean;
  canCancel: boolean;
  canWritePayment: boolean;
}) {
  const router = useRouter();
  const status = doc?.status ?? "draft";
  const isEditable = status === "draft" && canWrite;

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const startingCustomerId =
    doc?.customerId ?? initialCustomerId ?? customers[0]?.id ?? "";
  const startingCustomerTerm =
    customerMap.get(startingCustomerId)?.termDays ?? 30;

  const [customerId, setCustomerId] = useState(startingCustomerId);
  const [date, setDate] = useState(doc?.date ?? defaultDate);
  const [dueDate, setDueDate] = useState(
    doc?.dueDate ?? computeDueDate(defaultDate, startingCustomerTerm)
  );
  const [dueDateManuallyEdited, setDueDateManuallyEdited] = useState(
    Boolean(doc)
  );
  const [unbilledDos, setUnbilledDos] =
    useState<UnbilledDoOption[]>(initialUnbilledDos);
  const [taxEnabled, setTaxEnabled] = useState(
    doc?.taxEnabled ?? taxSnapshotDefaults.taxEnabled
  );
  const [discount, setDiscount] = useState(String(doc?.discount ?? 0));
  const [note, setNote] = useState(doc?.note ?? "");

  const [lines, setLines] = useState<LineDraft[]>(() => {
    if (doc && doc.lines.length > 0) {
      return doc.lines.map((l) => ({
        key: l.id,
        doLineId: l.doLineId,
        doId: l.doId,
        doNumber: l.doNumber,
        itemId: l.itemId,
        description: l.description,
        unit: l.unit,
        qty: l.qty,
        price: String(l.price),
        discountPct: String(Number(l.discountPct)),
        taxable: l.taxable,
      }));
    }
    if (initialSelectedDoId) {
      const targetDo = initialUnbilledDos.find(
        (d) => d.id === initialSelectedDoId
      );
      if (targetDo && targetDo.lines.length > 0) {
        return targetDo.lines.map((l) => ({
          key: `do-${l.doLineId}`,
          doLineId: l.doLineId,
          doId: targetDo.id,
          doNumber: targetDo.number,
          itemId: l.itemId,
          description: l.itemName,
          unit: l.unit,
          qty: l.qty,
          price: String(l.price),
          discountPct: "0",
          taxable: l.taxable,
        }));
      }
    }
    return [];
  });

  const [busy, setBusy] = useState(false);
  const [postConfirmOpen, setPostConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [payDialogOpen, setPayDialogOpen] = useState(false);

  const taxRate = doc?.taxRate ?? taxSnapshotDefaults.taxRate;
  const dppNum = doc?.dppNum ?? taxSnapshotDefaults.dppNum;
  const dppDen = doc?.dppDen ?? taxSnapshotDefaults.dppDen;
  const priceIncludesTax =
    doc?.priceIncludesTax ?? taxSnapshotDefaults.priceIncludesTax;

  const selectedDoIds = useMemo(() => {
    const set = new Set<string>();
    for (const l of lines) {
      if (l.doId) set.add(l.doId);
    }
    return set;
  }, [lines]);

  const linkedDoBadges = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of lines) {
      if (l.doId && l.doNumber && !map.has(l.doId)) {
        map.set(l.doId, l.doNumber);
      }
    }
    return Array.from(map.entries()).map(([id, number]) => ({ id, number }));
  }, [lines]);

  const calc = useMemo(() => {
    try {
      const lineAmounts = lines.map((l) => {
        const amt = calculateLineAmount(
          l.qty || "0",
          Math.max(0, Math.trunc(Number(l.price) || 0)),
          l.discountPct || "0"
        );
        return { amount: amt, taxable: l.taxable };
      });
      return {
        lineAmounts: lineAmounts.map((x) => x.amount),
        summary: calculateTax(
          lineAmounts,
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
  }, [lines, discount, taxEnabled, taxRate, dppNum, dppDen, priceIncludesTax]);

  async function handleCustomerChange(nextCustomerId: string) {
    setCustomerId(nextCustomerId);
    setLines((prev) => prev.filter((l) => !l.doLineId));
    const res = await getUnbilledDosForCustomerAction(nextCustomerId, doc?.id);
    if (res.ok) {
      setUnbilledDos(res.data.deliveryOrders);
      if (!dueDateManuallyEdited) {
        setDueDate(computeDueDate(date, res.data.customerTermDays));
      }
    }
  }

  function handleDateChange(nextDate: string) {
    setDate(nextDate);
    if (!dueDateManuallyEdited && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      const termDays = customerMap.get(customerId)?.termDays ?? 30;
      setDueDate(computeDueDate(nextDate, termDays));
    }
  }

  function toggleDoSelection(doOpt: UnbilledDoOption, checked: boolean) {
    if (checked) {
      setLines((prev) => {
        const existingDoLineIds = new Set(
          prev.map((l) => l.doLineId).filter(Boolean)
        );
        const toAdd: LineDraft[] = doOpt.lines
          .filter((l) => !existingDoLineIds.has(l.doLineId))
          .map((l) => ({
            key: `do-${l.doLineId}`,
            doLineId: l.doLineId,
            doId: doOpt.id,
            doNumber: doOpt.number,
            itemId: l.itemId,
            description: l.itemName,
            unit: l.unit,
            qty: l.qty,
            price: String(l.price),
            discountPct: "0",
            taxable: l.taxable,
          }));
        return [...toAdd, ...prev];
      });
    } else {
      setLines((prev) => prev.filter((l) => l.doId !== doOpt.id));
    }
  }

  function buildPayload() {
    return {
      id: doc?.id,
      version: doc?.version,
      customerId,
      date,
      dueDate,
      taxEnabled,
      discount: Math.max(0, Math.trunc(Number(discount) || 0)),
      note,
      lines: lines.map((l) => ({
        doLineId: l.doLineId,
        itemId: l.itemId,
        description: l.description,
        unit: l.unit,
        qty: l.qty,
        price: Math.max(0, Math.trunc(Number(l.price) || 0)),
        discountPct: l.discountPct || "0",
        taxable: l.taxable,
      })),
    };
  }

  async function handleSaveDraft(e: FormEvent) {
    e.preventDefault();
    if (!isEditable) return;
    setBusy(true);
    try {
      const res = await saveInvoiceDraftAction(buildPayload());
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      if (!doc) {
        router.push(`/penjualan/invoice/${res.data.id}`);
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmPost() {
    if (!isEditable) return;
    setBusy(true);
    try {
      const saveRes = await saveInvoiceDraftAction(buildPayload());
      if (!saveRes.ok) {
        toast.error(saveRes.error);
        return;
      }
      const postRes = await postInvoiceAction({
        id: saveRes.data.id,
        version: saveRes.data.version,
      });
      if (!postRes.ok) {
        toast.error(postRes.error);
        if (!doc) {
          router.push(`/penjualan/invoice/${saveRes.data.id}`);
        } else {
          router.refresh();
        }
        return;
      }
      toast.success(postRes.message);
      setPostConfirmOpen(false);
      if (!doc) {
        router.push(`/penjualan/invoice/${saveRes.data.id}`);
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDraft() {
    if (!doc) return;
    setBusy(true);
    try {
      const res = await deleteInvoiceDraftAction(doc.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      router.push("/penjualan/invoice");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmCancel(e: FormEvent) {
    e.preventDefault();
    if (!doc) return;
    setBusy(true);
    try {
      const res = await cancelInvoiceAction({
        id: doc.id,
        version: doc.version,
        reason: cancelReason,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      setCancelOpen(false);
      setCancelReason("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const selectedCustomer = customerMap.get(customerId);
  const summaryTotal = doc && !isEditable ? doc.total : (calc?.summary.total ?? 0);
  const paidAmount = doc?.paidAmount ?? 0;
  const remaining = Math.max(0, summaryTotal - paidAmount);

  return (
    <div className="space-y-6">
      {doc ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-base font-bold">
                {doc.number ?? "DRAFT (Belum Bernomor)"}
              </span>
              <InvoiceStatusBadge
                status={doc.status}
                dueDate={doc.dueDate}
                todayIso={defaultDate}
              />
              <span className="text-xs text-muted-foreground">v{doc.version}</span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>Dibuat: {doc.createdByName ?? "-"}</span>
              {doc.postedAt ? (
                <span>
                  Diposting: {doc.postedByName ?? "-"} · {formatDateTime(doc.postedAt)}
                </span>
              ) : null}
              <span>Jatuh tempo: {formatDate(doc.dueDate)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/penjualan/invoice/${doc.id}/cetak`}>
                <Printer className="h-4 w-4" />
                {doc.status === "draft"
                  ? "Cetak Draft"
                  : doc.status === "cancelled"
                    ? "Cetak (BATAL)"
                    : "Cetak PDF Invoice"}
              </Link>
            </Button>

            {(doc.status === "unpaid" || doc.status === "partial") &&
            canWritePayment &&
            remaining > 0 ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setPayDialogOpen(true)}
                disabled={busy}
              >
                <Banknote className="h-4 w-4" />
                Catat Pembayaran
              </Button>
            ) : null}

            {doc.status === "unpaid" && doc.paidAmount === 0 && canCancel ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setCancelOpen(true)}
                disabled={busy}
              >
                <XCircle className="h-4 w-4" />
                Batalkan Invoice
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {doc?.status === "cancelled" ? (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertTitle>Invoice Dibatalkan</AlertTitle>
          <AlertDescription>
            Alasan: <strong>{doc.cancelReason || "-"}</strong> · Dibatalkan oleh{" "}
            {doc.cancelledByName ?? "-"} pada {formatDateTime(doc.cancelledAt)}. Seluruh
            Surat Jalan terkait kembali berstatus belum ditagih (INV-7).
          </AlertDescription>
        </Alert>
      ) : null}

      <form onSubmit={handleSaveDraft} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Informasi Invoice</CardTitle>
            <CardDescription>
              Pilih pelanggan untuk memuat Surat Jalan yang belum ditagih. Pengaturan
              PPN disalin ke dokumen saat dibuat (AB-10).
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Pelanggan *</Label>
              {isEditable ? (
                <Select value={customerId} onValueChange={handleCustomerChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih pelanggan" />
                  </SelectTrigger>
                  <SelectContent>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.code} · {c.name} (Termin {c.termDays} hari)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={
                    selectedCustomer
                      ? `${selectedCustomer.code} · ${selectedCustomer.name}`
                      : "-"
                  }
                  disabled
                />
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inv-date">Tanggal Invoice *</Label>
              <Input
                id="inv-date"
                type="date"
                value={date}
                onChange={(e) => handleDateChange(e.target.value)}
                disabled={!isEditable}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inv-due">Jatuh Tempo *</Label>
              <Input
                id="inv-due"
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  setDueDateManuallyEdited(true);
                }}
                disabled={!isEditable}
                required
              />
            </div>

            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 sm:col-span-2">
              <div>
                <div className="text-sm font-medium">Kenakan PPN ({Number(taxRate)}%)</div>
                <div className="text-xs text-muted-foreground">
                  DPP {dppNum}/{dppDen} ·{" "}
                  {priceIncludesTax ? "Harga termasuk PPN" : "Harga belum termasuk PPN"}
                </div>
              </div>
              <Switch
                checked={taxEnabled}
                onCheckedChange={setTaxEnabled}
                disabled={!isEditable}
                aria-label="Aktifkan PPN pada Invoice"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="inv-note">Catatan</Label>
              <Input
                id="inv-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={!isEditable}
                placeholder="Catatan pada invoice (opsional)"
              />
            </div>
          </CardContent>
        </Card>

        {isEditable ? (
          <Card>
            <CardHeader>
              <CardTitle>Pilih Surat Jalan Belum Ditagih</CardTitle>
              <CardDescription>
                Centang satu atau lebih Surat Jalan milik{" "}
                <strong>{selectedCustomer?.name ?? "pelanggan"}</strong> untuk menyalin
                baris barang ke invoice (AB-2, INV-1).
              </CardDescription>
            </CardHeader>
            <CardContent>
              {unbilledDos.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Tidak ada Surat Jalan belum ditagih untuk pelanggan ini. Anda tetap
                  dapat menambahkan baris non-stok (jasa / ongkir).
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {unbilledDos.map((doOpt) => {
                    const checked = selectedDoIds.has(doOpt.id);
                    return (
                      <label
                        key={doOpt.id}
                        className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                          checked
                            ? "border-primary bg-primary/5"
                            : "border-border hover:bg-slate-50"
                        }`}
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(val) =>
                            toggleDoSelection(doOpt, val === true)
                          }
                          className="mt-0.5"
                        />
                        <div className="min-w-0 flex-1 text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-foreground">
                              {doOpt.number}
                            </span>
                            <Badge variant="outline" className="text-[10px]">
                              {doOpt.status === "delivered" ? "Terkirim" : "Diposting"}
                            </Badge>
                          </div>
                          <div className="text-muted-foreground tabular-nums">
                            {formatDate(doOpt.date)} · {doOpt.warehouseName}
                          </div>
                          <div className="text-muted-foreground">
                            {doOpt.lines.length} baris barang
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        ) : linkedDoBadges.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 text-xs">
            <span className="font-semibold text-muted-foreground">
              Ref. Surat Jalan:
            </span>
            {linkedDoBadges.map((b) => (
              <Link key={b.id} href={`/penjualan/surat-jalan/${b.id}`}>
                <Badge variant="outline" className="font-mono hover:bg-slate-100">
                  {b.number}
                </Badge>
              </Link>
            ))}
          </div>
        ) : null}

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Rincian Tagihan</CardTitle>
              <CardDescription>
                Baris dari Surat Jalan mengunci qty dan satuan (INV-1); Anda tetap dapat
                mengubah harga/diskon dan menambah baris non-stok (ongkir/jasa).
              </CardDescription>
            </div>
            {isEditable ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setLines((prev) => [...prev, makeManualLine()])}
              >
                <Plus className="h-4 w-4" />
                Tambah Baris Non-Stok
              </Button>
            ) : null}
          </CardHeader>

          <CardContent className="p-0">
            {lines.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                Belum ada baris tagihan. Centang Surat Jalan di atas atau klik{" "}
                <strong>Tambah Baris Non-Stok</strong>.
              </div>
            ) : isEditable ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[220px]">Deskripsi</TableHead>
                      <TableHead className="min-w-[90px] text-right">Qty</TableHead>
                      <TableHead className="min-w-[90px]">Satuan</TableHead>
                      <TableHead className="min-w-[130px] text-right">Harga</TableHead>
                      <TableHead className="min-w-[85px] text-right">Disc%</TableHead>
                      <TableHead className="text-center">PPN</TableHead>
                      <TableHead className="min-w-[130px] text-right">Jumlah</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((line, index) => {
                      const isFromDo = Boolean(line.doLineId);
                      const lineAmount = calc?.lineAmounts[index] ?? 0;
                      return (
                        <TableRow key={line.key}>
                          <TableCell>
                            <div className="space-y-1">
                              <Input
                                value={line.description}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((row) =>
                                      row.key === line.key
                                        ? { ...row, description: e.target.value }
                                        : row
                                    )
                                  )
                                }
                                placeholder="Contoh: Ongkos kirim"
                                required
                              />
                              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                                {isFromDo ? (
                                  <span className="inline-flex items-center gap-1 font-mono text-primary">
                                    <Lock className="h-3 w-3" />
                                    {line.doNumber ?? "Surat Jalan"}
                                  </span>
                                ) : (
                                  <span>Baris non-stok</span>
                                )}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              step="0.0001"
                              min="0.0001"
                              value={line.qty}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((row) =>
                                    row.key === line.key
                                      ? { ...row, qty: e.target.value }
                                      : row
                                  )
                                )
                              }
                              disabled={isFromDo}
                              className="text-right tabular-nums"
                              required
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              value={line.unit}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((row) =>
                                    row.key === line.key
                                      ? { ...row, unit: e.target.value }
                                      : row
                                  )
                                )
                              }
                              disabled={isFromDo}
                              required
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              min="0"
                              step="1"
                              value={line.price}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((row) =>
                                    row.key === line.key
                                      ? { ...row, price: e.target.value }
                                      : row
                                  )
                                )
                              }
                              className="text-right tabular-nums"
                              required
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              value={line.discountPct}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((row) =>
                                    row.key === line.key
                                      ? { ...row, discountPct: e.target.value }
                                      : row
                                  )
                                )
                              }
                              className="text-right tabular-nums"
                            />
                          </TableCell>
                          <TableCell className="text-center">
                            <Checkbox
                              checked={line.taxable}
                              onCheckedChange={(val) =>
                                setLines((prev) =>
                                  prev.map((row) =>
                                    row.key === line.key
                                      ? { ...row, taxable: val === true }
                                      : row
                                  )
                                )
                              }
                              aria-label="Barang/Jasa Kena PPN"
                            />
                          </TableCell>
                          <TableCell className="text-right font-medium tabular-nums">
                            {formatNumber(lineAmount)}
                          </TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                setLines((prev) =>
                                  prev.filter((row) => row.key !== line.key)
                                )
                              }
                              aria-label="Hapus baris"
                            >
                              <Trash2 className="h-4 w-4 text-muted-foreground" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10 text-center">No</TableHead>
                      <TableHead>Deskripsi</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead>Satuan</TableHead>
                      <TableHead className="text-right">Harga</TableHead>
                      <TableHead className="text-right">Disc%</TableHead>
                      <TableHead className="text-center">PPN</TableHead>
                      <TableHead className="text-right">Jumlah</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((line, index) => (
                      <TableRow key={line.key}>
                        <TableCell className="text-center tabular-nums">
                          {index + 1}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{line.description}</div>
                          {line.doNumber ? (
                            <div className="text-[11px] font-mono text-muted-foreground">
                              Ref. {line.doNumber}
                            </div>
                          ) : (
                            <div className="text-[11px] text-muted-foreground">
                              Non-stok
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatQty(line.qty)}
                        </TableCell>
                        <TableCell>{line.unit}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatNumber(Number(line.price))}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {Number(line.discountPct)}
                        </TableCell>
                        <TableCell className="text-center text-xs">
                          {line.taxable ? "Ya" : "Tidak"}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {formatNumber(calc?.lineAmounts[index] ?? 0)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            <div className="grid gap-6 border-t border-border p-4 md:grid-cols-12">
              <div className="md:col-span-7 space-y-2 text-xs">
                <div className="font-semibold text-muted-foreground">Terbilang:</div>
                <div className="rounded-md border border-border bg-slate-50 p-3 font-medium text-foreground">
                  {terbilangRupiah(summaryTotal)}
                </div>
              </div>

              <div className="md:col-span-5 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatNumber(calc?.summary.subtotal ?? 0)}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Diskon Total (Rp)</span>
                  {isEditable ? (
                    <Input
                      type="number"
                      min="0"
                      step="1"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                      className="h-8 w-36 text-right tabular-nums"
                    />
                  ) : (
                    <span>{formatNumber(calc?.summary.discount ?? 0)}</span>
                  )}
                </div>
                {taxEnabled ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        DPP ({dppNum}/{dppDen})
                      </span>
                      <span>{formatNumber(calc?.summary.dpp ?? 0)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        PPN {Number(taxRate)}%
                      </span>
                      <span>{formatNumber(calc?.summary.tax ?? 0)}</span>
                    </div>
                  </>
                ) : null}
                <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                  <span>TOTAL</span>
                  <span>{formatRupiah(summaryTotal)}</span>
                </div>
                {doc && !isEditable && doc.status !== "cancelled" ? (
                  <>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Dibayar</span>
                      <span>{formatRupiah(paidAmount)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-primary">
                      <span>SISA TAGIHAN</span>
                      <span>{formatRupiah(remaining)}</span>
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          </CardContent>

          {isEditable ? (
            <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="submit"
                  variant="outline"
                  disabled={busy || lines.length === 0}
                >
                  <Save className="h-4 w-4" />
                  Simpan Draft
                </Button>
                <Button
                  type="button"
                  onClick={() => setPostConfirmOpen(true)}
                  disabled={busy || lines.length === 0}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Posting Invoice
                </Button>
              </div>

              {doc ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-red-600 hover:text-red-700"
                  onClick={() => setDeleteConfirmOpen(true)}
                  disabled={busy}
                >
                  <Trash2 className="h-4 w-4" />
                  Hapus Draft
                </Button>
              ) : null}
            </CardFooter>
          ) : null}
        </Card>
      </form>

      {doc && doc.status !== "draft" ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Riwayat Pembayaran</CardTitle>
              <CardDescription>
                Pembayaran yang telah dicatat atas invoice ini beserta kuitansinya.
              </CardDescription>
            </div>
            {(doc.status === "unpaid" || doc.status === "partial") &&
            canWritePayment &&
            remaining > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPayDialogOpen(true)}
              >
                <Plus className="h-4 w-4" />
                Catat Pembayaran
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="p-0">
            {doc.payments.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Belum ada pembayaran dicatat untuk invoice ini.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>No. Kuitansi</TableHead>
                    <TableHead>Tanggal</TableHead>
                    <TableHead>Metode</TableHead>
                    <TableHead>Referensi</TableHead>
                    <TableHead>Dicatat oleh</TableHead>
                    <TableHead className="text-right">Nominal</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {doc.payments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs font-semibold">
                        {p.number}
                      </TableCell>
                      <TableCell className="tabular-nums text-xs">
                        {formatDate(p.date)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {PAYMENT_METHOD_LABELS[p.method as PaymentMethod] ??
                            p.method}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {p.reference || "-"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {p.createdByName ?? "-"}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatRupiah(p.amount)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            title="Cetak Kuitansi A5"
                          >
                            <Link href={`/penjualan/pembayaran/${p.id}/cetak`}>
                              <Printer className="h-4 w-4" />
                            </Link>
                          </Button>
                          {canWritePayment ? (
                            <DeletePaymentButton id={p.id} number={p.number} />
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : null}

      <ConfirmDialog
        open={postConfirmOpen}
        onOpenChange={setPostConfirmOpen}
        title="Posting Invoice?"
        description="Setelah diposting, sistem akan menerbitkan nomor resmi INV/YYYY/MM/NNNN dan mencatat piutang pelanggan. Invoice tidak dapat diedit lagi."
        confirmLabel="Ya, Posting Invoice"
        variant="default"
        onConfirm={handleConfirmPost}
      />

      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title="Hapus Draft Invoice?"
        description="Draft Invoice akan dihapus permanen beserta tautan sementaranya ke Surat Jalan."
        confirmLabel="Ya, Hapus Draft"
        variant="destructive"
        onConfirm={handleDeleteDraft}
      />

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan Invoice</DialogTitle>
            <DialogDescription>
              Invoice hanya dapat dibatalkan jika belum ada pembayaran (AB-4). Surat
              Jalan terkait akan kembali berstatus belum ditagih (INV-7).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmCancel} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="inv-cancel-reason">Alasan Pembatalan *</Label>
              <Textarea
                id="inv-cancel-reason"
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Contoh: Kesalahan harga atau penundaan penagihan"
                minLength={3}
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
                Kembali
              </Button>
              <Button type="submit" variant="destructive" disabled={busy}>
                Ya, Batalkan Invoice
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {doc ? (
        <RecordPaymentDialog
          open={payDialogOpen}
          onOpenChange={setPayDialogOpen}
          lockedInvoice={{
            id: doc.id,
            number: doc.number ?? "-",
            customerName: selectedCustomer?.name ?? "-",
            total: doc.total,
            paidAmount: doc.paidAmount,
          }}
          defaultDate={defaultDate}
        />
      ) : null}
    </div>
  );
}
