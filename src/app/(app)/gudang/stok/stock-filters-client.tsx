"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type StockFiltersClientProps = {
  initialQ: string;
  initialWarehouseId: string;
  initialCategory: string;
  initialBelowMin: boolean;
  initialDisplay: "base" | "multi";
  warehouses: Array<{ id: string; code: string; name: string }>;
  categories: string[];
  exportHref: string;
};

export function StockFiltersClient({
  initialQ,
  initialWarehouseId,
  initialCategory,
  initialBelowMin,
  initialDisplay,
  warehouses,
  categories,
  exportHref,
}: StockFiltersClientProps) {
  const router = useRouter();
  const [q, setQ] = useState(initialQ);
  const [warehouseId, setWarehouseId] = useState(initialWarehouseId || "__ALL__");
  const [category, setCategory] = useState(initialCategory || "__ALL__");
  const [belowMin, setBelowMin] = useState(initialBelowMin);
  const [display, setDisplay] = useState<"base" | "multi">(initialDisplay);

  function pushFilters(overrides?: {
    q?: string;
    warehouseId?: string;
    category?: string;
    belowMin?: boolean;
    display?: "base" | "multi";
  }) {
    const nextQ = overrides?.q ?? q;
    const nextWh = overrides?.warehouseId ?? warehouseId;
    const nextCat = overrides?.category ?? category;
    const nextBelow = overrides?.belowMin ?? belowMin;
    const nextDisplay = overrides?.display ?? display;

    const p = new URLSearchParams();
    if (nextQ.trim()) p.set("q", nextQ.trim());
    if (nextWh !== "__ALL__") p.set("warehouseId", nextWh);
    if (nextCat !== "__ALL__") p.set("category", nextCat);
    if (nextBelow) p.set("belowMin", "1");
    if (nextDisplay === "multi") p.set("display", "multi");
    const qs = p.toString();
    router.push(qs ? `/gudang/stok?${qs}` : "/gudang/stok");
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    pushFilters();
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <form
        onSubmit={handleSubmit}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end"
      >
        <div className="space-y-1 lg:col-span-4">
          <Label htmlFor="stok-q" className="text-xs">
            Cari SKU / Nama Barang
          </Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="stok-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ketik SKU atau nama..."
              className="pl-8"
            />
          </div>
        </div>

        <div className="space-y-1 lg:col-span-3">
          <Label className="text-xs">Gudang</Label>
          <Select
            value={warehouseId}
            onValueChange={(val) => {
              setWarehouseId(val);
              pushFilters({ warehouseId: val });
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
          <Label className="text-xs">Kategori</Label>
          <Select
            value={category}
            onValueChange={(val) => {
              setCategory(val);
              pushFilters({ category: val });
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Semua Kategori" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__ALL__">Semua Kategori</SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap gap-2 lg:col-span-3 lg:justify-end">
          <Button type="submit" variant="secondary">
            Terapkan
          </Button>
          <Button asChild variant="outline">
            <a href={exportHref}>
              <Download className="h-4 w-4" />
              Ekspor CSV
            </a>
          </Button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm">
        <label className="flex items-center gap-2 cursor-pointer">
          <Checkbox
            checked={belowMin}
            onCheckedChange={(checked) => {
              const next = Boolean(checked);
              setBelowMin(next);
              pushFilters({ belowMin: next });
            }}
          />
          <span>Hanya tampilkan stok di bawah minimum</span>
        </label>

        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Tampilan satuan:</span>
          <Button
            type="button"
            size="sm"
            variant={display === "base" ? "default" : "outline"}
            onClick={() => {
              setDisplay("base");
              pushFilters({ display: "base" });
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
              pushFilters({ display: "multi" });
            }}
          >
            Multi-Satuan
          </Button>
        </div>
      </div>
    </div>
  );
}
