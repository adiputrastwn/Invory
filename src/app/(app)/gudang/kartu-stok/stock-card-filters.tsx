"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type StockCardFiltersProps = {
  items: Array<{ id: string; sku: string; name: string }>;
  warehouses: Array<{ id: string; code: string; name: string }>;
  initialItemId: string;
  initialWarehouseId: string;
  initialFrom: string;
  initialTo: string;
  initialDisplay: "base" | "multi";
  exportHref: string | null;
};

export function StockCardFilters({
  items,
  warehouses,
  initialItemId,
  initialWarehouseId,
  initialFrom,
  initialTo,
  initialDisplay,
  exportHref,
}: StockCardFiltersProps) {
  const router = useRouter();
  const [itemId, setItemId] = useState(initialItemId || "__NONE__");
  const [warehouseId, setWarehouseId] = useState(initialWarehouseId || "__ALL__");
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [display, setDisplay] = useState<"base" | "multi">(initialDisplay);

  function pushParams(overrides?: {
    itemId?: string;
    warehouseId?: string;
    from?: string;
    to?: string;
    display?: "base" | "multi";
  }) {
    const nextItem = overrides?.itemId ?? itemId;
    const nextWh = overrides?.warehouseId ?? warehouseId;
    const nextFrom = overrides?.from ?? from;
    const nextTo = overrides?.to ?? to;
    const nextDisplay = overrides?.display ?? display;

    const p = new URLSearchParams();
    if (nextItem !== "__NONE__") p.set("itemId", nextItem);
    if (nextWh !== "__ALL__") p.set("warehouseId", nextWh);
    if (nextFrom) p.set("from", nextFrom);
    if (nextTo) p.set("to", nextTo);
    if (nextDisplay === "multi") p.set("display", "multi");
    const qs = p.toString();
    router.push(qs ? `/gudang/kartu-stok?${qs}` : "/gudang/kartu-stok");
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    pushParams();
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <form
        onSubmit={handleSubmit}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end"
      >
        <div className="space-y-1 lg:col-span-4">
          <Label className="text-xs">Barang *</Label>
          <Select
            value={itemId}
            onValueChange={(val) => {
              setItemId(val);
              pushParams({ itemId: val });
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Pilih barang..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__NONE__">-- Pilih Barang --</SelectItem>
              {items.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.sku} — {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1 lg:col-span-3">
          <Label className="text-xs">Gudang</Label>
          <Select
            value={warehouseId}
            onValueChange={(val) => {
              setWarehouseId(val);
              pushParams({ warehouseId: val });
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Semua Gudang" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__ALL__">Semua Gudang</SelectItem>
              {warehouses.map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1 lg:col-span-2">
          <Label htmlFor="kc-from" className="text-xs">
            Dari Tanggal
          </Label>
          <Input
            id="kc-from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>

        <div className="space-y-1 lg:col-span-2">
          <Label htmlFor="kc-to" className="text-xs">
            Sampai Tanggal
          </Label>
          <Input
            id="kc-to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>

        <div className="flex gap-2 lg:col-span-1 lg:justify-end">
          <Button type="submit" variant="secondary" className="w-full lg:w-auto">
            Tampilkan
          </Button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Tampilan satuan:</span>
          <Button
            type="button"
            size="sm"
            variant={display === "base" ? "default" : "outline"}
            onClick={() => {
              setDisplay("base");
              pushParams({ display: "base" });
            }}
          >
            Satuan Dasar
          </Button>
          <Button
            type="button"
            size="sm"
            variant={display === "multi" ? "default" : "outline"}
            onClick={() => {
              setDisplay("multi");
              pushParams({ display: "multi" });
            }}
          >
            Multi-Satuan
          </Button>
        </div>

        {exportHref ? (
          <Button asChild variant="outline" size="sm">
            <a href={exportHref}>
              <Download className="h-4 w-4" />
              Ekspor CSV
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
