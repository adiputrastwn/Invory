"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { History, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  addItemUnitAction,
  deleteItemAction,
  deleteItemUnitAction,
  updateItemAction,
  updateItemUnitAction,
} from "@/actions/items";
import { formatQty, formatRupiah } from "@/lib/format";
import { formatMultiUnitBreakdown } from "@/lib/units";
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

export type ItemUnitView = {
  id: string;
  unit: string;
  factor: string;
  sellPrice: number;
  lastBuyPrice: number;
  isBase: boolean;
  usedInTransactions: boolean;
};

export type WarehouseStockView = {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  qty: string;
};

type ItemDetailClientProps = {
  item: {
    id: string;
    sku: string;
    name: string;
    category: string;
    baseUnit: string;
    minStock: string;
    taxable: boolean;
    active: boolean;
    usedInTransactions: boolean;
  };
  units: ItemUnitView[];
  stockBalances: WarehouseStockView[];
  canWrite: boolean;
};

export function ItemDetailClient({
  item,
  units,
  stockBalances,
  canWrite,
}: ItemDetailClientProps) {
  const router = useRouter();

  // Item metadata state
  const [sku, setSku] = useState(item.sku);
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState(item.category);
  const [minStock, setMinStock] = useState(item.minStock);
  const [taxable, setTaxable] = useState(item.taxable);
  const [active, setActive] = useState(item.active);
  const [savingItem, setSavingItem] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // Add unit dialog
  const [addUnitOpen, setAddUnitOpen] = useState(false);
  const [newUnitName, setNewUnitName] = useState("");
  const [newUnitFactor, setNewUnitFactor] = useState("");
  const [newUnitSell, setNewUnitSell] = useState("0");
  const [newUnitBuy, setNewUnitBuy] = useState("0");

  // Edit unit dialog
  const [editingUnit, setEditingUnit] = useState<ItemUnitView | null>(null);
  const [editFactor, setEditFactor] = useState("");
  const [editSell, setEditSell] = useState("");
  const [editBuy, setEditBuy] = useState("");
  const [savingUnit, setSavingUnit] = useState(false);

  // Delete unit confirm
  const [deletingUnit, setDeletingUnit] = useState<ItemUnitView | null>(null);

  async function handleUpdateItem(e: FormEvent) {
    e.preventDefault();
    if (!canWrite) return;
    setSavingItem(true);
    try {
      const res = await updateItemAction({
        id: item.id,
        sku,
        name,
        category,
        minStock,
        taxable,
        active,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Barang diperbarui.");
      router.refresh();
    } finally {
      setSavingItem(false);
    }
  }

  async function handleDeleteItem() {
    const res = await deleteItemAction(item.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message ?? "Barang dihapus.");
    router.push("/master/barang");
    router.refresh();
  }

  async function handleAddUnit(e: FormEvent) {
    e.preventDefault();
    setSavingUnit(true);
    try {
      const res = await addItemUnitAction({
        itemId: item.id,
        unit: newUnitName,
        factor: newUnitFactor,
        sellPrice: Number(newUnitSell || 0),
        lastBuyPrice: Number(newUnitBuy || 0),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Satuan ditambahkan.");
      setAddUnitOpen(false);
      setNewUnitName("");
      setNewUnitFactor("");
      setNewUnitSell("0");
      setNewUnitBuy("0");
      router.refresh();
    } finally {
      setSavingUnit(false);
    }
  }

  function openEditUnit(u: ItemUnitView) {
    setEditingUnit(u);
    setEditFactor(u.factor);
    setEditSell(String(u.sellPrice));
    setEditBuy(String(u.lastBuyPrice));
  }

  async function handleUpdateUnit(e: FormEvent) {
    e.preventDefault();
    if (!editingUnit) return;
    setSavingUnit(true);
    try {
      const res = await updateItemUnitAction({
        id: editingUnit.id,
        itemId: item.id,
        factor: editingUnit.isBase ? "1" : editFactor,
        sellPrice: Number(editSell || 0),
        lastBuyPrice: Number(editBuy || 0),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Satuan diperbarui.");
      setEditingUnit(null);
      router.refresh();
    } finally {
      setSavingUnit(false);
    }
  }

  async function handleDeleteUnit() {
    if (!deletingUnit) return;
    const res = await deleteItemUnitAction(deletingUnit.id, item.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message ?? "Satuan dihapus.");
    setDeletingUnit(null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {!canWrite ? (
        <Alert variant="info">
          <AlertDescription>
            Anda hanya memiliki akses lihat untuk master barang.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={handleUpdateItem} className="lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle>Informasi Barang</CardTitle>
              <CardDescription>
                Satuan dasar: <strong>{item.baseUnit}</strong> (faktor 1).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="d-sku">SKU *</Label>
                  <Input
                    id="d-sku"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    disabled={!canWrite}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="d-name">Nama Barang *</Label>
                  <Input
                    id="d-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={!canWrite}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="d-cat">Kategori</Label>
                  <Input
                    id="d-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    disabled={!canWrite}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="d-min">Stok Minimum ({item.baseUnit})</Label>
                  <Input
                    id="d-min"
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                    disabled={!canWrite}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-md border border-border p-3">
                  <Label htmlFor="d-taxable">Barang Kena PPN</Label>
                  <Switch
                    id="d-taxable"
                    checked={taxable}
                    onCheckedChange={setTaxable}
                    disabled={!canWrite}
                  />
                </div>
                <div className="flex items-center justify-between rounded-md border border-border p-3">
                  <Label htmlFor="d-active">Status Aktif</Label>
                  <Switch
                    id="d-active"
                    checked={active}
                    onCheckedChange={setActive}
                    disabled={!canWrite}
                  />
                </div>
              </div>
            </CardContent>
            {canWrite ? (
              <CardFooter className="justify-between border-t border-border pt-4">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={item.usedInTransactions}
                  onClick={() => setDeleteOpen(true)}
                  title={
                    item.usedInTransactions
                      ? "Barang sudah dipakai di transaksi/stok dan tidak dapat dihapus (M-7)"
                      : "Hapus barang"
                  }
                >
                  <Trash2 className="h-4 w-4" />
                  {item.usedInTransactions ? "Terkunci (Sudah Dipakai)" : "Hapus Barang"}
                </Button>
                <Button type="submit" disabled={savingItem}>
                  {savingItem ? "Menyimpan..." : "Simpan Perubahan"}
                </Button>
              </CardFooter>
            ) : null}
          </Card>
        </form>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Stok per Gudang</CardTitle>
            <CardDescription>
              Saldo saat ini dalam satuan dasar dan rincian multi-satuan.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {stockBalances.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Belum ada saldo stok tercatat di gudang mana pun.
              </p>
            ) : (
              <div className="space-y-3">
                {stockBalances.map((sb) => (
                  <div
                    key={sb.warehouseId}
                    className="rounded-md border border-border p-3 text-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{sb.warehouseName}</span>
                      <Badge variant="outline" className="font-mono text-xs">
                        {sb.warehouseCode}
                      </Badge>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="text-base font-bold tabular-nums">
                        {formatQty(sb.qty)} {item.baseUnit}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatMultiUnitBreakdown(sb.qty, units)}
                      </span>
                    </div>
                    <div className="mt-2 flex justify-end border-t border-border pt-2">
                      <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
                        <Link
                          href={`/gudang/kartu-stok?itemId=${item.id}&warehouseId=${sb.warehouseId}`}
                        >
                          <History className="h-3.5 w-3.5" />
                          Kartu Stok
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Daftar Satuan */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Daftar Satuan & Konversi (M-2)</CardTitle>
            <CardDescription>
              Faktor konversi satuan yang sudah dipakai di transaksi terkunci otomatis
              (M-7).
            </CardDescription>
          </div>
          {canWrite ? (
            <Button size="sm" onClick={() => setAddUnitOpen(true)}>
              <Plus className="h-4 w-4" />
              Tambah Satuan
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Satuan</TableHead>
                <TableHead className="text-right">Faktor ke {item.baseUnit}</TableHead>
                <TableHead className="text-right">Harga Jual Default</TableHead>
                <TableHead className="text-right">Harga Beli Terakhir</TableHead>
                {canWrite ? <TableHead className="text-right">Aksi</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {units.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <span>{u.unit}</span>
                      {u.isBase ? <Badge variant="default">Satuan Dasar</Badge> : null}
                      {u.usedInTransactions ? (
                        <Badge variant="secondary" className="gap-1">
                          <Lock className="h-3 w-3" /> Dipakai
                        </Badge>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatQty(u.factor)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatRupiah(u.sellPrice)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatRupiah(u.lastBuyPrice)}
                  </TableCell>
                  {canWrite ? (
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditUnit(u)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        {!u.isBase ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={u.usedInTransactions}
                            onClick={() => setDeletingUnit(u)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Dialog Tambah Satuan */}
      <Dialog open={addUnitOpen} onOpenChange={setAddUnitOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Tambah Satuan Barang</DialogTitle>
            <DialogDescription>
              Konversi dinyatakan terhadap satuan dasar ({item.baseUnit}).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddUnit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="au-unit">Nama Satuan *</Label>
              <Input
                id="au-unit"
                value={newUnitName}
                onChange={(e) => setNewUnitName(e.target.value)}
                placeholder="dus / karton"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="au-factor">
                Faktor Konversi (1 satuan = ? {item.baseUnit}) *
              </Label>
              <Input
                id="au-factor"
                value={newUnitFactor}
                onChange={(e) => setNewUnitFactor(e.target.value)}
                placeholder="12"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="au-sell">Harga Jual (Rp)</Label>
                <Input
                  id="au-sell"
                  type="number"
                  min={0}
                  value={newUnitSell}
                  onChange={(e) => setNewUnitSell(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="au-buy">Harga Beli (Rp)</Label>
                <Input
                  id="au-buy"
                  type="number"
                  min={0}
                  value={newUnitBuy}
                  onChange={(e) => setNewUnitBuy(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddUnitOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={savingUnit}>
                {savingUnit ? "Menyimpan..." : "Simpan Satuan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Edit Satuan */}
      <Dialog
        open={Boolean(editingUnit)}
        onOpenChange={(o) => !o && setEditingUnit(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Satuan: {editingUnit?.unit}</DialogTitle>
            <DialogDescription>
              {editingUnit?.isBase
                ? "Faktor konversi satuan dasar selalu 1."
                : editingUnit?.usedInTransactions
                ? "Satuan ini sudah dipakai di transaksi; hanya harga yang dapat diperbarui."
                : "Perbarui faktor konversi dan harga satuan."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateUnit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="eu-factor">Faktor Konversi</Label>
              <Input
                id="eu-factor"
                value={editFactor}
                onChange={(e) => setEditFactor(e.target.value)}
                disabled={
                  Boolean(editingUnit?.isBase) ||
                  Boolean(editingUnit?.usedInTransactions)
                }
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="eu-sell">Harga Jual (Rp)</Label>
                <Input
                  id="eu-sell"
                  type="number"
                  min={0}
                  value={editSell}
                  onChange={(e) => setEditSell(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="eu-buy">Harga Beli Terakhir (Rp)</Label>
                <Input
                  id="eu-buy"
                  type="number"
                  min={0}
                  value={editBuy}
                  onChange={(e) => setEditBuy(e.target.value)}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingUnit(null)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={savingUnit}>
                {savingUnit ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Hapus Barang?"
        description={`Barang "${item.sku} - ${item.name}" akan dihapus permanen.`}
        confirmLabel="Ya, Hapus"
        onConfirm={handleDeleteItem}
      />

      <ConfirmDialog
        open={Boolean(deletingUnit)}
        onOpenChange={(o) => !o && setDeletingUnit(null)}
        title="Hapus Satuan?"
        description={`Satuan "${deletingUnit?.unit}" akan dihapus dari barang ini.`}
        confirmLabel="Ya, Hapus"
        onConfirm={handleDeleteUnit}
      />
    </div>
  );
}
