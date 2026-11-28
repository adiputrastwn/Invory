"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  Plus,
  Printer,
  Receipt,
  Save,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  cancelDoAction,
  confirmDoDeliveredAction,
  deleteDoDraftAction,
  getDefaultSellPriceAction,
  postDoAction,
  saveDoDraftAction,
} from "@/actions/do";
import { DO_PRICE_SOURCE_LABELS, type DoPriceSource } from "@/lib/do-status";
import { formatDateTime, formatQty, formatRupiah } from "@/lib/format";
import { toBaseQty, toScaledInt } from "@/lib/units";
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
import { DoStatusBadge } from "@/components/shared/do-status-badge";

export type DoFormCustomerOption = {
  id: string;
  code: string;
  name: string;
  shipAddress: string;
  contactName: string;
  contactPhone: string;
};

export type DoFormItemOption = {
  id: string;
  sku: string;
  name: string;
  baseUnit: string;
  units: Array<{ unit: string; factor: string; sellPrice: number }>;
};

export type DoInitialDoc = {
  id: string;
  number: string | null;
  date: string;
  customerId: string;
  warehouseId: string;
  shipAddress: string;
  driver: string;
  vehicle: string;
  customerPoRef: string;
  status: string;
  version: number;
  note: string;
  createdByName: string | null;
  postedByName: string | null;
  postedAt: string | null;
  deliveredByName: string | null;
  deliveredAt: string | null;
  receivedBy: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  lines: Array<{
    id: string;
    itemId: string;
    unit: string;
    qty: string;
    factor: string;
    baseQty: string;
    price: number;
    priceSource: DoPriceSource;
  }>;
};

type LineDraft = {
  key: string;
  itemId: string;
  unit: string;
  qty: string;
  price: string;
  priceSource: DoPriceSource;
};

function makeEmptyLine(): LineDraft {
  return {
    key: `${Date.now()}-${Math.random()}`,
    itemId: "",
    unit: "",
    qty: "1",
    price: "0",
    priceSource: "DEFAULT",
  };
}

function PriceSourceBadge({ source }: { source: DoPriceSource }) {
  const variant =
    source === "CUSTOMER"
      ? "success"
      : source === "MANUAL"
        ? "warning"
        : "outline";
  return (
    <Badge variant={variant} className="text-[10px]">
      {DO_PRICE_SOURCE_LABELS[source] ?? source}
    </Badge>
  );
}

export function DoForm({
  doc,
  customers,
  warehouses,
  items,
  stockBalancesMap,
  defaultDate,
  canWrite,
  canDeliver,
  linkedInvoice = null,
  canCreateInvoice = false,
}: {
  doc: DoInitialDoc | null;
  customers: DoFormCustomerOption[];
  warehouses: Array<{ id: string; code: string; name: string }>;
  items: DoFormItemOption[];
  stockBalancesMap: Record<string, string>;
  defaultDate: string;
  canWrite: boolean;
  canDeliver: boolean;
  linkedInvoice?: { id: string; number: string | null } | null;
  canCreateInvoice?: boolean;
}) {
  const router = useRouter();
  const status = doc?.status ?? "draft";
  const isEditable = status === "draft" && canWrite;

  const initialCustomer = useMemo(
    () => customers.find((c) => c.id === (doc?.customerId ?? customers[0]?.id ?? "")),
    [customers, doc?.customerId]
  );

  const [customerId, setCustomerId] = useState(
    doc?.customerId ?? customers[0]?.id ?? ""
  );
  const [warehouseId, setWarehouseId] = useState(
    doc?.warehouseId ?? warehouses[0]?.id ?? ""
  );
  const [date, setDate] = useState(doc?.date ?? defaultDate);
  const [shipAddress, setShipAddress] = useState(
    doc?.shipAddress ?? initialCustomer?.shipAddress ?? ""
  );
  const [addressManuallyEdited, setAddressManuallyEdited] = useState(
    Boolean(doc && initialCustomer && doc.shipAddress !== initialCustomer.shipAddress)
  );
  const [driver, setDriver] = useState(doc?.driver ?? "");
  const [vehicle, setVehicle] = useState(doc?.vehicle ?? "");
  const [customerPoRef, setCustomerPoRef] = useState(doc?.customerPoRef ?? "");
  const [note, setNote] = useState(doc?.note ?? "");

  const [lines, setLines] = useState<LineDraft[]>(() => {
    if (doc && doc.lines.length > 0) {
      return doc.lines.map((l) => ({
        key: l.id,
        itemId: l.itemId,
        unit: l.unit,
        qty: l.qty,
        price: String(l.price),
        priceSource: l.priceSource,
      }));
    }
    return [makeEmptyLine()];
  });

  const [busy, setBusy] = useState(false);
  const [postConfirmOpen, setPostConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [deliveredDate, setDeliveredDate] = useState(defaultDate);
  const [receivedBy, setReceivedBy] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );
  const warehouseMap = useMemo(
    () => new Map(warehouses.map((w) => [w.id, w])),
    [warehouses]
  );

  async function resolveLineDefaultPrice(
    custId: string,
    itemId: string,
    unit: string,
    lineKey: string
  ) {
    if (!itemId || !unit) return;
    const res = await getDefaultSellPriceAction(custId, itemId, unit);
    if (res.ok && res.data) {
      const resolved = res.data;
      setLines((prev) =>
        prev.map((row) =>
          row.key === lineKey && row.itemId === itemId && row.unit === unit
            ? {
                ...row,
                price: String(resolved.price),
                priceSource: resolved.source,
              }
            : row
        )
      );
    }
  }

  async function handleCustomerChange(nextCustomerId: string) {
    setCustomerId(nextCustomerId);
    const nextCust = customerMap.get(nextCustomerId);
    if (nextCust && !addressManuallyEdited) {
      setShipAddress(nextCust.shipAddress);
    }

    const linesToResolve = lines.filter(
      (l) => l.itemId && l.unit && l.priceSource !== "MANUAL"
    );
    await Promise.all(
      linesToResolve.map((l) =>
        resolveLineDefaultPrice(nextCustomerId, l.itemId, l.unit, l.key)
      )
    );
  }

  function handleSelectItem(key: string, nextItemId: string) {
    const item = itemMap.get(nextItemId);
    const firstUnit =
      item?.units.find((u) => u.unit === item.baseUnit) ?? item?.units[0];
    const nextUnit = firstUnit?.unit ?? "";
    const initialPrice = String(firstUnit?.sellPrice ?? 0);

    setLines((prev) =>
      prev.map((row) =>
        row.key === key
          ? {
              ...row,
              itemId: nextItemId,
              unit: nextUnit,
              price: initialPrice,
              priceSource: "DEFAULT",
            }
          : row
      )
    );

    if (nextItemId && nextUnit) {
      void resolveLineDefaultPrice(customerId, nextItemId, nextUnit, key);
    }
  }

  function handleSelectUnit(key: string, nextUnit: string) {
    const current = lines.find((l) => l.key === key);
    const item = current ? itemMap.get(current.itemId) : undefined;
    const unitObj = item?.units.find((u) => u.unit === nextUnit);

    setLines((prev) =>
      prev.map((row) =>
        row.key === key
          ? {
              ...row,
              unit: nextUnit,
              price: String(unitObj?.sellPrice ?? row.price),
              priceSource: "DEFAULT",
            }
          : row
      )
    );

    if (current?.itemId && nextUnit) {
      void resolveLineDefaultPrice(customerId, current.itemId, nextUnit, key);
    }
  }

  const lineSummaries = useMemo(() => {
    const usedByPair = new Map<string, bigint>();
    return lines.map((line) => {
      const item = itemMap.get(line.itemId);
      const unitObj = item?.units.find((u) => u.unit === line.unit);
      const factor = unitObj?.factor ?? "1";
      let baseQty = "0";
      let baseScaled = 0n;
      try {
        if (line.qty && Number(line.qty) > 0) {
          baseQty = toBaseQty(line.qty, factor);
          baseScaled = toScaledInt(baseQty);
        }
      } catch {
        baseQty = "0";
      }

      const pairKey =
        line.itemId && warehouseId ? `${line.itemId}::${warehouseId}` : "";
      const availableStr = pairKey ? (stockBalancesMap[pairKey] ?? "0") : "0";
      const availableScaled = toScaledInt(availableStr);
      const prevUsed = pairKey ? (usedByPair.get(pairKey) ?? 0n) : 0n;
      const cumulativeScaled = prevUsed + baseScaled;
      if (pairKey && baseScaled > 0n) {
        usedByPair.set(pairKey, cumulativeScaled);
      }

      const isInsufficient =
        isEditable &&
        Boolean(pairKey) &&
        baseScaled > 0n &&
        cumulativeScaled > availableScaled;

      return {
        key: line.key,
        baseUnit: item?.baseUnit ?? "",
        factor,
        baseQty,
        availableStr,
        isInsufficient,
      };
    });
  }, [lines, itemMap, warehouseId, stockBalancesMap, isEditable]);

  const hasInsufficientWarning = lineSummaries.some((s) => s.isInsufficient);

  function buildPayload() {
    return {
      id: doc?.id,
      version: doc?.version,
      customerId,
      warehouseId,
      date,
      shipAddress,
      driver,
      vehicle,
      customerPoRef,
      note,
      lines: lines.map((l) => ({
        itemId: l.itemId,
        unit: l.unit,
        qty: l.qty,
        price: Math.max(0, Math.trunc(Number(l.price) || 0)),
      })),
    };
  }

  async function handleSaveDraft(e: FormEvent) {
    e.preventDefault();
    if (!isEditable) return;
    setBusy(true);
    try {
      const res = await saveDoDraftAction(buildPayload());
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      if (!doc) {
        router.push(`/penjualan/surat-jalan/${res.data.id}`);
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
      const saveRes = await saveDoDraftAction(buildPayload());
      if (!saveRes.ok) {
        toast.error(saveRes.error);
        return;
      }
      const postRes = await postDoAction({
        id: saveRes.data.id,
        version: saveRes.data.version,
      });
      if (!postRes.ok) {
        toast.error(postRes.error);
        if (!doc) {
          router.push(`/penjualan/surat-jalan/${saveRes.data.id}`);
        } else {
          router.refresh();
        }
        return;
      }
      toast.success(postRes.message);
      setPostConfirmOpen(false);
      if (!doc) {
        router.push(`/penjualan/surat-jalan/${saveRes.data.id}`);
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
      const res = await deleteDoDraftAction(doc.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      router.push("/penjualan/surat-jalan");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDeliver(e: FormEvent) {
    e.preventDefault();
    if (!doc) return;
    setBusy(true);
    try {
      const res = await confirmDoDeliveredAction({
        id: doc.id,
        version: doc.version,
        deliveredDate,
        receivedBy,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      setDeliverOpen(false);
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
      const res = await cancelDoAction({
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
  const selectedWarehouse = warehouseMap.get(warehouseId);

  return (
    <div className="space-y-6">
      {doc ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-base font-bold">
                {doc.number ?? "DRAFT (Belum Bernomor)"}
              </span>
              <DoStatusBadge status={doc.status} />
              {linkedInvoice ? (
                <Link href={`/penjualan/invoice/${linkedInvoice.id}`}>
                  <Badge
                    variant="outline"
                    className="border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                  >
                    Ditagih: {linkedInvoice.number ?? "Invoice Draft"}
                  </Badge>
                </Link>
              ) : doc.status === "posted" || doc.status === "delivered" ? (
                <Badge variant="warning">Belum Ditagih</Badge>
              ) : null}
              <span className="text-xs text-muted-foreground">v{doc.version}</span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>Dibuat: {doc.createdByName ?? "-"}</span>
              {doc.postedAt ? (
                <span>
                  Diposting: {doc.postedByName ?? "-"} · {formatDateTime(doc.postedAt)}
                </span>
              ) : null}
              {doc.deliveredAt ? (
                <span>
                  Terkirim: {formatDateTime(doc.deliveredAt)} · Penerima:{" "}
                  <strong className="text-foreground">{doc.receivedBy}</strong> (
                  {doc.deliveredByName ?? "-"})
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(doc.status === "posted" || doc.status === "delivered") &&
            !linkedInvoice &&
            canCreateInvoice ? (
              <Button asChild size="sm" variant="secondary">
                <Link
                  href={`/penjualan/invoice/baru?customerId=${doc.customerId}&doId=${doc.id}`}
                >
                  <Receipt className="h-4 w-4" />
                  Buat Invoice
                </Link>
              </Button>
            ) : null}

            <Button asChild variant="outline" size="sm">
              <Link href={`/penjualan/surat-jalan/${doc.id}/cetak`}>
                <Printer className="h-4 w-4" />
                {doc.status === "draft"
                  ? "Cetak Draft"
                  : doc.status === "cancelled"
                    ? "Cetak (BATAL)"
                    : "Cetak PDF (3 Lembar)"}
              </Link>
            </Button>

            {doc.status === "posted" && canDeliver ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setDeliverOpen(true)}
                disabled={busy}
              >
                <PackageCheck className="h-4 w-4" />
                Konfirmasi Terkirim
              </Button>
            ) : null}

            {(doc.status === "posted" || doc.status === "delivered") &&
            canWrite &&
            !linkedInvoice ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setCancelOpen(true)}
                disabled={busy}
              >
                <XCircle className="h-4 w-4" />
                Batalkan SJ
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {linkedInvoice ? (
        <Alert>
          <Receipt className="h-4 w-4 text-emerald-600" />
          <AlertTitle>Sudah Ditagih pada Invoice</AlertTitle>
          <AlertDescription>
            Surat Jalan ini tertaut ke{" "}
            <Link
              href={`/penjualan/invoice/${linkedInvoice.id}`}
              className="font-mono font-semibold text-primary hover:underline"
            >
              {linkedInvoice.number ?? "Invoice Draft"}
            </Link>{" "}
            sehingga tidak dapat dibatalkan sebelum invoice terkait dibatalkan (AB-3).
          </AlertDescription>
        </Alert>
      ) : null}

      {doc?.status === "delivered" ? (
        <Alert>
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <AlertTitle>Pengiriman Dikonfirmasi Terkirim</AlertTitle>
          <AlertDescription>
            Diterima oleh <strong>{doc.receivedBy}</strong> pada{" "}
            {formatDateTime(doc.deliveredAt)} (konfirmasi oleh{" "}
            {doc.deliveredByName ?? "-"}). Surat Jalan ini siap dibuatkan invoice pada
            Fase 5.
          </AlertDescription>
        </Alert>
      ) : null}

      {doc?.status === "cancelled" ? (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertTitle>Surat Jalan Dibatalkan</AlertTitle>
          <AlertDescription>
            Alasan: <strong>{doc.cancelReason || "-"}</strong> · Dibatalkan oleh{" "}
            {doc.cancelledByName ?? "-"} pada {formatDateTime(doc.cancelledAt)}. Saldo
            stok di gudang telah dikembalikan.
          </AlertDescription>
        </Alert>
      ) : null}

      <form onSubmit={handleSaveDraft} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Informasi Pengiriman</CardTitle>
            <CardDescription>
              Pilih pelanggan dan gudang asal barang keluar. Alamat kirim otomatis terisi
              dari profil pelanggan dan dapat disesuaikan per dokumen.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Pelanggan *</Label>
              {isEditable ? (
                <Select value={customerId} onValueChange={handleCustomerChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih pelanggan" />
                  </SelectTrigger>
                  <SelectContent>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.code} · {c.name}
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
              <Label>Gudang Asal *</Label>
              {isEditable ? (
                <Select value={warehouseId} onValueChange={setWarehouseId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih gudang asal" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.code} · {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={
                    selectedWarehouse
                      ? `${selectedWarehouse.code} · ${selectedWarehouse.name}`
                      : "-"
                  }
                  disabled
                />
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="do-date">Tanggal Surat Jalan *</Label>
              <Input
                id="do-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={!isEditable}
                required
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="do-ship-address">Alamat Kirim *</Label>
              <Textarea
                id="do-ship-address"
                rows={2}
                value={shipAddress}
                onChange={(e) => {
                  setShipAddress(e.target.value);
                  setAddressManuallyEdited(true);
                }}
                disabled={!isEditable}
                placeholder="Alamat tujuan pengiriman barang..."
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="do-customer-po">Ref. PO Pelanggan</Label>
              <Input
                id="do-customer-po"
                value={customerPoRef}
                onChange={(e) => setCustomerPoRef(e.target.value)}
                disabled={!isEditable}
                placeholder="Opsional (mis. PO-CUST-001)"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="do-driver">Nama Sopir</Label>
              <Input
                id="do-driver"
                value={driver}
                onChange={(e) => setDriver(e.target.value)}
                disabled={!isEditable}
                placeholder="Nama pengemudi"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="do-vehicle">No. Kendaraan</Label>
              <Input
                id="do-vehicle"
                value={vehicle}
                onChange={(e) => setVehicle(e.target.value)}
                disabled={!isEditable}
                placeholder="Contoh: B 1234 XYZ"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="do-note">Catatan</Label>
              <Input
                id="do-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={!isEditable}
                placeholder="Catatan pengiriman (opsional)"
              />
            </div>
          </CardContent>
        </Card>

        {hasInsufficientWarning ? (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Peringatan Stok Tidak Mencukupi</AlertTitle>
            <AlertDescription>
              Salah satu baris melebihi saldo stok tersedia di gudang asal terpilih.
              Anda masih bisa menyimpan sebagai draft, namun posting akan ditolak oleh
              sistem (BR-2) hingga stok mencukupi.
            </AlertDescription>
          </Alert>
        ) : null}

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Daftar Barang Dikirim</CardTitle>
              <CardDescription>
                Harga default mengikuti harga khusus pelanggan → harga jual satuan (AB-9)
                dan disiapkan untuk pembuatan invoice. Cetakan Surat Jalan tetap{" "}
                <strong>tanpa harga</strong>.
              </CardDescription>
            </div>
            {isEditable ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setLines((prev) => [...prev, makeEmptyLine()])}
              >
                <Plus className="h-4 w-4" />
                Tambah Baris
              </Button>
            ) : null}
          </CardHeader>

          <CardContent className="p-0">
            {isEditable ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[230px]">Barang</TableHead>
                      <TableHead className="min-w-[130px]">Satuan</TableHead>
                      <TableHead className="min-w-[120px] text-right">Qty</TableHead>
                      <TableHead className="min-w-[180px]">
                        Konversi & Stok Gudang
                      </TableHead>
                      <TableHead className="min-w-[170px] text-right">
                        Harga Jual (Acuan Invoice)
                      </TableHead>
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((line, index) => {
                      const item = itemMap.get(line.itemId);
                      const summary = lineSummaries[index];
                      return (
                        <TableRow key={line.key}>
                          <TableCell>
                            <Select
                              value={line.itemId}
                              onValueChange={(val) => handleSelectItem(line.key, val)}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Pilih barang" />
                              </SelectTrigger>
                              <SelectContent>
                                {items.map((it) => (
                                  <SelectItem key={it.id} value={it.id}>
                                    {it.sku} · {it.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Select
                              value={line.unit}
                              onValueChange={(val) => handleSelectUnit(line.key, val)}
                              disabled={!item}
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
                              className="text-right tabular-nums"
                              required
                            />
                          </TableCell>
                          <TableCell>
                            {item ? (
                              <div className="space-y-0.5 text-xs tabular-nums">
                                <div className="font-medium">
                                  {formatQty(summary.baseQty)} {item.baseUnit}
                                </div>
                                <div
                                  className={
                                    summary.isInsufficient
                                      ? "font-semibold text-red-600"
                                      : "text-muted-foreground"
                                  }
                                >
                                  Tersedia: {formatQty(summary.availableStr)}{" "}
                                  {item.baseUnit}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">-</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <Input
                                type="number"
                                min="0"
                                step="1"
                                value={line.price}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((row) =>
                                      row.key === line.key
                                        ? {
                                            ...row,
                                            price: e.target.value,
                                            priceSource: "MANUAL",
                                          }
                                        : row
                                    )
                                  )
                                }
                                className="text-right tabular-nums"
                              />
                              <div className="flex justify-end">
                                <PriceSourceBadge source={line.priceSource} />
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={lines.length <= 1}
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
                      <TableHead>SKU</TableHead>
                      <TableHead>Nama Barang</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead>Satuan</TableHead>
                      <TableHead className="text-right">Qty Satuan Dasar</TableHead>
                      <TableHead className="text-right">Harga Acuan</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(doc?.lines ?? []).map((line, index) => {
                      const item = itemMap.get(line.itemId);
                      return (
                        <TableRow key={line.id}>
                          <TableCell className="text-center tabular-nums">
                            {index + 1}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {item?.sku ?? "-"}
                          </TableCell>
                          <TableCell className="font-medium">
                            {item?.name ?? "-"}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatQty(line.qty)}
                          </TableCell>
                          <TableCell>{line.unit}</TableCell>
                          <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                            {formatQty(line.baseQty)} {item?.baseUnit ?? ""}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2 tabular-nums">
                              <PriceSourceBadge source={line.priceSource} />
                              <span>{formatRupiah(line.price)}</span>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>

          {isEditable ? (
            <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" variant="outline" disabled={busy}>
                  <Save className="h-4 w-4" />
                  Simpan Draft
                </Button>
                <Button
                  type="button"
                  onClick={() => setPostConfirmOpen(true)}
                  disabled={busy}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Posting Surat Jalan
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

      {/* Dialog Konfirmasi Posting */}
      <ConfirmDialog
        open={postConfirmOpen}
        onOpenChange={setPostConfirmOpen}
        title="Posting Surat Jalan?"
        description="Setelah diposting, sistem akan menerbitkan nomor resmi SJ/YYYY/MM/NNNN dan mengurangi saldo stok di gudang asal secara atomik."
        confirmLabel="Ya, Posting Sekarang"
        variant="default"
        onConfirm={handleConfirmPost}
      />

      {/* Dialog Konfirmasi Hapus Draft */}
      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title="Hapus Draft Surat Jalan?"
        description="Draft Surat Jalan akan dihapus permanen. Tindakan ini tidak dapat dibatalkan."
        confirmLabel="Ya, Hapus Draft"
        variant="destructive"
        onConfirm={handleDeleteDraft}
      />

      {/* Dialog Konfirmasi Terkirim */}
      <Dialog open={deliverOpen} onOpenChange={setDeliverOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi Surat Jalan Terkirim</DialogTitle>
            <DialogDescription>
              Catat tanggal terima barang dan nama penerima di lokasi pelanggan (SJ-4).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmDeliver} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="deliver-date">Tanggal Terima *</Label>
              <Input
                id="deliver-date"
                type="date"
                value={deliveredDate}
                onChange={(e) => setDeliveredDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="deliver-received-by">Nama Penerima *</Label>
              <Input
                id="deliver-received-by"
                value={receivedBy}
                onChange={(e) => setReceivedBy(e.target.value)}
                placeholder="Contoh: Ibu Sari / Bagian Gudang"
                minLength={2}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeliverOpen(false)}
                disabled={busy}
              >
                Batal
              </Button>
              <Button type="submit" disabled={busy}>
                <PackageCheck className="h-4 w-4" />
                Simpan Konfirmasi
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Pembatalan SJ */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan Surat Jalan</DialogTitle>
            <DialogDescription>
              Pembatalan akan mengembalikan saldo stok ke gudang asal secara atomik
              (AB-3). Masukkan alasan pembatalan.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmCancel} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cancel-reason">Alasan Pembatalan *</Label>
              <Textarea
                id="cancel-reason"
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Contoh: Pesanan dibatalkan pelanggan sebelum barang diberangkatkan"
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
                Ya, Batalkan Surat Jalan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
