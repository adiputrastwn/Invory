"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  deleteCustomerAction,
  deleteCustomerPriceAction,
  updateCustomerAction,
  upsertCustomerPriceAction,
} from "@/actions/customers";
import { formatRupiah } from "@/lib/format";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

export type CustomerPriceRow = {
  itemId: string;
  sku: string;
  itemName: string;
  unit: string;
  defaultPrice: number;
  specialPrice: number;
};

export type ItemCatalogOption = {
  id: string;
  sku: string;
  name: string;
  units: Array<{ unit: string; sellPrice: number }>;
};

type CustomerDetailClientProps = {
  customer: {
    id: string;
    code: string;
    name: string;
    shipAddress: string;
    billAddress: string;
    npwp: string;
    termDays: number;
    contactName: string;
    contactPhone: string;
    contactEmail: string;
    active: boolean;
    used: boolean;
  };
  specialPrices: CustomerPriceRow[];
  itemOptions: ItemCatalogOption[];
  canWriteCustomer: boolean;
  canWritePrices: boolean;
};

export function CustomerDetailClient({
  customer,
  specialPrices,
  itemOptions,
  canWriteCustomer,
  canWritePrices,
}: CustomerDetailClientProps) {
  const router = useRouter();

  const [code, setCode] = useState(customer.code);
  const [name, setName] = useState(customer.name);
  const [shipAddress, setShipAddress] = useState(customer.shipAddress);
  const [billAddress, setBillAddress] = useState(customer.billAddress);
  const [npwp, setNpwp] = useState(customer.npwp);
  const [termDays, setTermDays] = useState(String(customer.termDays));
  const [contactName, setContactName] = useState(customer.contactName);
  const [contactPhone, setContactPhone] = useState(customer.contactPhone);
  const [contactEmail, setContactEmail] = useState(customer.contactEmail);
  const [active, setActive] = useState(customer.active);
  const [saving, setSaving] = useState(false);
  const [deleteCustOpen, setDeleteCustOpen] = useState(false);

  // Special price modal
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string>(
    itemOptions[0]?.id ?? ""
  );
  const [selectedUnit, setSelectedUnit] = useState<string>(
    itemOptions[0]?.units[0]?.unit ?? ""
  );
  const [specialPriceInput, setSpecialPriceInput] = useState("0");
  const [savingPrice, setSavingPrice] = useState(false);
  const [deletingPrice, setDeletingPrice] = useState<CustomerPriceRow | null>(null);

  const selectedItem = useMemo(
    () => itemOptions.find((i) => i.id === selectedItemId) ?? null,
    [itemOptions, selectedItemId]
  );

  const selectedUnitInfo = useMemo(
    () => selectedItem?.units.find((u) => u.unit === selectedUnit) ?? null,
    [selectedItem, selectedUnit]
  );

  function openAddPrice() {
    const firstItem = itemOptions[0];
    setSelectedItemId(firstItem?.id ?? "");
    const firstUnit = firstItem?.units[0];
    setSelectedUnit(firstUnit?.unit ?? "");
    setSpecialPriceInput(String(firstUnit?.sellPrice ?? 0));
    setPriceModalOpen(true);
  }

  function openEditPrice(row: CustomerPriceRow) {
    setSelectedItemId(row.itemId);
    setSelectedUnit(row.unit);
    setSpecialPriceInput(String(row.specialPrice));
    setPriceModalOpen(true);
  }

  function handleSelectItem(nextItemId: string) {
    setSelectedItemId(nextItemId);
    const found = itemOptions.find((i) => i.id === nextItemId);
    const firstUnit = found?.units[0];
    setSelectedUnit(firstUnit?.unit ?? "");
    setSpecialPriceInput(String(firstUnit?.sellPrice ?? 0));
  }

  async function handleSaveCustomer(e: FormEvent) {
    e.preventDefault();
    if (!canWriteCustomer) return;
    setSaving(true);
    try {
      const res = await updateCustomerAction({
        id: customer.id,
        code,
        name,
        shipAddress,
        billAddress,
        npwp,
        termDays: Number(termDays || 0),
        contactName,
        contactPhone,
        contactEmail,
        active,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Pelanggan diperbarui.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCustomer() {
    const res = await deleteCustomerAction(customer.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message ?? "Pelanggan dihapus.");
    router.push("/master/pelanggan");
    router.refresh();
  }

  async function handleSavePrice(e: FormEvent) {
    e.preventDefault();
    setSavingPrice(true);
    try {
      const res = await upsertCustomerPriceAction({
        customerId: customer.id,
        itemId: selectedItemId,
        unit: selectedUnit,
        price: Number(specialPriceInput || 0),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Harga khusus disimpan.");
      setPriceModalOpen(false);
      router.refresh();
    } finally {
      setSavingPrice(false);
    }
  }

  async function handleDeletePrice() {
    if (!deletingPrice) return;
    const res = await deleteCustomerPriceAction(
      customer.id,
      deletingPrice.itemId,
      deletingPrice.unit
    );
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message ?? "Harga khusus dihapus.");
    setDeletingPrice(null);
    router.refresh();
  }

  return (
    <Tabs defaultValue="prices" className="space-y-4">
      <TabsList>
        <TabsTrigger value="prices">
          Harga Khusus ({specialPrices.length})
        </TabsTrigger>
        <TabsTrigger value="profile">Profil Pelanggan</TabsTrigger>
      </TabsList>

      <TabsContent value="prices" className="space-y-4">
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Daftar Harga Khusus Pelanggan (M-5)</CardTitle>
              <CardDescription>
                Urutan harga jual saat membuat Surat Jalan/Invoice: harga khusus
                pelanggan → harga jual default satuan (AB-9).
              </CardDescription>
            </div>
            {canWritePrices ? (
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href="/master/impor?tab=customer-prices">
                    <FileSpreadsheet className="h-4 w-4" />
                    Impor CSV Harga
                  </Link>
                </Button>
                <Button
                  size="sm"
                  onClick={openAddPrice}
                  disabled={itemOptions.length === 0}
                >
                  <Plus className="h-4 w-4" />
                  Tambah / Ubah Harga
                </Button>
              </div>
            ) : null}
          </CardHeader>
          <CardContent className="p-0">
            {specialPrices.length === 0 ? (
              <div className="p-6 text-sm text-muted-foreground">
                Belum ada harga khusus untuk pelanggan ini. Transaksi akan memakai harga
                jual default barang.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Nama Barang</TableHead>
                    <TableHead>Satuan</TableHead>
                    <TableHead className="text-right">Harga Default</TableHead>
                    <TableHead className="text-right">Harga Khusus</TableHead>
                    <TableHead className="text-right">Selisih</TableHead>
                    {canWritePrices ? (
                      <TableHead className="text-right">Aksi</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {specialPrices.map((sp) => {
                    const diff = sp.specialPrice - sp.defaultPrice;
                    return (
                      <TableRow key={`${sp.itemId}-${sp.unit}`}>
                        <TableCell className="font-mono text-xs font-semibold">
                          {sp.sku}
                        </TableCell>
                        <TableCell className="font-medium">{sp.itemName}</TableCell>
                        <TableCell>{sp.unit}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {formatRupiah(sp.defaultPrice)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-semibold">
                          {formatRupiah(sp.specialPrice)}
                        </TableCell>
                        <TableCell
                          className={`text-right tabular-nums text-xs ${
                            diff < 0
                              ? "text-emerald-700"
                              : diff > 0
                              ? "text-amber-700"
                              : "text-muted-foreground"
                          }`}
                        >
                          {diff === 0
                            ? "Sama"
                            : `${diff > 0 ? "+" : ""}${formatRupiah(diff)}`}
                        </TableCell>
                        {canWritePrices ? (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openEditPrice(sp)}
                              >
                                Ubah
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDeletingPrice(sp)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                              </Button>
                            </div>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="profile">
        {!canWriteCustomer ? (
          <Alert variant="info" className="mb-4">
            <AlertDescription>
              Anda hanya memiliki akses lihat untuk profil pelanggan.
            </AlertDescription>
          </Alert>
        ) : null}
        <form onSubmit={handleSaveCustomer}>
          <Card>
            <CardHeader>
              <CardTitle>Profil Pelanggan</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ec-code">Kode *</Label>
                <Input
                  id="ec-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  disabled={!canWriteCustomer}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-name">Nama *</Label>
                <Input
                  id="ec-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={!canWriteCustomer}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-npwp">NPWP</Label>
                <Input
                  id="ec-npwp"
                  value={npwp}
                  onChange={(e) => setNpwp(e.target.value)}
                  disabled={!canWriteCustomer}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-term">Termin (Hari)</Label>
                <Input
                  id="ec-term"
                  type="number"
                  min={0}
                  max={365}
                  value={termDays}
                  onChange={(e) => setTermDays(e.target.value)}
                  disabled={!canWriteCustomer}
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="ec-ship">Alamat Kirim</Label>
                <Textarea
                  id="ec-ship"
                  value={shipAddress}
                  onChange={(e) => setShipAddress(e.target.value)}
                  disabled={!canWriteCustomer}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="ec-bill">Alamat Tagih</Label>
                <Textarea
                  id="ec-bill"
                  value={billAddress}
                  onChange={(e) => setBillAddress(e.target.value)}
                  disabled={!canWriteCustomer}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-cname">Kontak</Label>
                <Input
                  id="ec-cname"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  disabled={!canWriteCustomer}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-cphone">Telepon</Label>
                <Input
                  id="ec-cphone"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  disabled={!canWriteCustomer}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-cemail">Email</Label>
                <Input
                  id="ec-cemail"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  disabled={!canWriteCustomer}
                />
              </div>
              <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                <Label htmlFor="ec-active">Pelanggan Aktif</Label>
                <Switch
                  id="ec-active"
                  checked={active}
                  onCheckedChange={setActive}
                  disabled={!canWriteCustomer}
                />
              </div>
            </CardContent>
            {canWriteCustomer ? (
              <CardFooter className="justify-between border-t border-border pt-4">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={customer.used}
                  onClick={() => setDeleteCustOpen(true)}
                >
                  <Trash2 className="h-4 w-4" />
                  {customer.used ? "Terkunci (Punya Harga/Transaksi)" : "Hapus"}
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Menyimpan..." : "Simpan Perubahan"}
                </Button>
              </CardFooter>
            ) : null}
          </Card>
        </form>
      </TabsContent>

      {/* Dialog Tambah/Ubah Harga Khusus */}
      <Dialog open={priceModalOpen} onOpenChange={setPriceModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Harga Khusus Pelanggan</DialogTitle>
            <DialogDescription>
              Tetapkan harga jual khusus untuk {customer.name}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSavePrice} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Barang *</Label>
              <Select value={selectedItemId} onValueChange={handleSelectItem}>
                <SelectTrigger>
                  <SelectValue placeholder="Pilih barang" />
                </SelectTrigger>
                <SelectContent>
                  {itemOptions.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.sku} — {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Satuan *</Label>
              <Select value={selectedUnit} onValueChange={setSelectedUnit}>
                <SelectTrigger>
                  <SelectValue placeholder="Pilih satuan" />
                </SelectTrigger>
                <SelectContent>
                  {(selectedItem?.units ?? []).map((u) => (
                    <SelectItem key={u.unit} value={u.unit}>
                      {u.unit} (Default: {formatRupiah(u.sellPrice)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sp-price">Harga Khusus (Rp) *</Label>
              <Input
                id="sp-price"
                type="number"
                min={0}
                value={specialPriceInput}
                onChange={(e) => setSpecialPriceInput(e.target.value)}
                required
              />
              {selectedUnitInfo ? (
                <p className="text-xs text-muted-foreground">
                  Harga jual default satuan ini:{" "}
                  {formatRupiah(selectedUnitInfo.sellPrice)}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPriceModalOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={savingPrice}>
                {savingPrice ? "Menyimpan..." : "Simpan Harga"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteCustOpen}
        onOpenChange={setDeleteCustOpen}
        title="Hapus Pelanggan?"
        description={`Pelanggan "${customer.code} - ${customer.name}" akan dihapus.`}
        confirmLabel="Ya, Hapus"
        onConfirm={handleDeleteCustomer}
      />

      <ConfirmDialog
        open={Boolean(deletingPrice)}
        onOpenChange={(o) => !o && setDeletingPrice(null)}
        title="Hapus Harga Khusus?"
        description={`Harga khusus ${deletingPrice?.sku} (${deletingPrice?.unit}) untuk pelanggan ini akan dihapus.`}
        confirmLabel="Ya, Hapus"
        onConfirm={handleDeletePrice}
      />
    </Tabs>
  );
}
