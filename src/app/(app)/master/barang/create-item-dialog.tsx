"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createItemAction } from "@/actions/items";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type ExtraUnitDraft = {
  unit: string;
  factor: string;
  sellPrice: string;
  lastBuyPrice: string;
};

export function CreateItemDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [baseUnit, setBaseUnit] = useState("pcs");
  const [minStock, setMinStock] = useState("0");
  const [taxable, setTaxable] = useState(true);
  const [baseSellPrice, setBaseSellPrice] = useState("0");
  const [baseLastBuyPrice, setBaseLastBuyPrice] = useState("0");
  const [extraUnits, setExtraUnits] = useState<ExtraUnitDraft[]>([]);

  function resetForm() {
    setSku("");
    setName("");
    setCategory("");
    setBaseUnit("pcs");
    setMinStock("0");
    setTaxable(true);
    setBaseSellPrice("0");
    setBaseLastBuyPrice("0");
    setExtraUnits([]);
  }

  function addExtraUnit() {
    setExtraUnits((prev) => [
      ...prev,
      { unit: "", factor: "", sellPrice: "0", lastBuyPrice: "0" },
    ]);
  }

  function updateExtra(idx: number, field: keyof ExtraUnitDraft, value: string) {
    setExtraUnits((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  }

  function removeExtra(idx: number) {
    setExtraUnits((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await createItemAction({
        sku,
        name,
        category,
        baseUnit,
        minStock,
        taxable,
        active: true,
        baseSellPrice: Number(baseSellPrice || 0),
        baseLastBuyPrice: Number(baseLastBuyPrice || 0),
        extraUnits: extraUnits.map((u) => ({
          unit: u.unit,
          factor: u.factor,
          sellPrice: Number(u.sellPrice || 0),
          lastBuyPrice: Number(u.lastBuyPrice || 0),
        })),
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(res.message ?? "Barang ditambahkan.");
      setOpen(false);
      resetForm();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4" />
          Tambah Barang
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Tambah Barang Baru</DialogTitle>
          <DialogDescription>
            Tentukan satuan dasar (faktor 1) dan satuan tambahan opsional (dus, karton,
            dll.).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="item-sku">SKU *</Label>
              <Input
                id="item-sku"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="BRG-001"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="item-name">Nama Barang *</Label>
              <Input
                id="item-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Sabun Cair 500ml"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="item-category">Kategori</Label>
              <Input
                id="item-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Kebutuhan Rumah"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="item-base-unit">Satuan Dasar *</Label>
              <Input
                id="item-base-unit"
                value={baseUnit}
                onChange={(e) => setBaseUnit(e.target.value)}
                placeholder="pcs"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="item-min-stock">Stok Minimum (Satuan Dasar)</Label>
              <Input
                id="item-min-stock"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 mt-5 sm:mt-0">
              <Label htmlFor="item-taxable">Barang Kena PPN</Label>
              <Switch
                id="item-taxable"
                checked={taxable}
                onCheckedChange={setTaxable}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="item-sell-price">Harga Jual ({baseUnit || "dasar"})</Label>
              <Input
                id="item-sell-price"
                type="number"
                min={0}
                value={baseSellPrice}
                onChange={(e) => setBaseSellPrice(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="item-buy-price">
                Harga Beli Terakhir ({baseUnit || "dasar"})
              </Label>
              <Input
                id="item-buy-price"
                type="number"
                min={0}
                value={baseLastBuyPrice}
                onChange={(e) => setBaseLastBuyPrice(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex items-center justify-between">
              <Label>Satuan Tambahan (Opsional)</Label>
              <Button type="button" variant="outline" size="sm" onClick={addExtraUnit}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Satuan
              </Button>
            </div>
            {extraUnits.map((row, idx) => (
              <div
                key={idx}
                className="grid gap-2 rounded-md border border-border p-2.5 sm:grid-cols-12 sm:items-end"
              >
                <div className="space-y-1 sm:col-span-3">
                  <Label className="text-xs">Satuan</Label>
                  <Input
                    value={row.unit}
                    onChange={(e) => updateExtra(idx, "unit", e.target.value)}
                    placeholder="dus"
                    required
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Faktor</Label>
                  <Input
                    value={row.factor}
                    onChange={(e) => updateExtra(idx, "factor", e.target.value)}
                    placeholder="12"
                    required
                  />
                </div>
                <div className="space-y-1 sm:col-span-3">
                  <Label className="text-xs">Harga Jual</Label>
                  <Input
                    type="number"
                    min={0}
                    value={row.sellPrice}
                    onChange={(e) => updateExtra(idx, "sellPrice", e.target.value)}
                  />
                </div>
                <div className="space-y-1 sm:col-span-3">
                  <Label className="text-xs">Harga Beli</Label>
                  <Input
                    type="number"
                    min={0}
                    value={row.lastBuyPrice}
                    onChange={(e) => updateExtra(idx, "lastBuyPrice", e.target.value)}
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeExtra(idx)}
                  >
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Menyimpan..." : "Simpan Barang"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
