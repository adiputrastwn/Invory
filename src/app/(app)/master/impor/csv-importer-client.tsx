"use client";

import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  commitCustomerPricesImportAction,
  commitItemsImportAction,
  commitOpeningStockImportAction,
  previewCustomerPricesImportAction,
  previewItemsImportAction,
  previewOpeningStockImportAction,
  type CsvRowError,
  type CustomerPriceCsvPreviewRow,
  type ItemCsvPreviewRow,
  type OpeningStockCsvPreviewRow,
} from "@/actions/import-csv";
import { generateCsv } from "@/lib/csv";
import { formatQty, formatRupiah } from "@/lib/format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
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

type CsvImporterClientProps = {
  canImportMaster: boolean;
  canImportCustomerPrices: boolean;
  initialTab: string;
};

function downloadCsvFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ErrorList({ errors }: { errors: CsvRowError[] }) {
  if (errors.length === 0) return null;
  return (
    <Alert variant="destructive">
      <AlertCircle className="h-4 w-4" />
      <AlertTitle>Ditemukan {errors.length} baris bermasalah</AlertTitle>
      <AlertDescription>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
          {errors.slice(0, 20).map((err, idx) => (
            <li key={idx}>
              Baris {err.row}: {err.message}
            </li>
          ))}
          {errors.length > 20 ? (
            <li>... dan {errors.length - 20} baris error lainnya.</li>
          ) : null}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

export function CsvImporterClient({
  canImportMaster,
  canImportCustomerPrices,
  initialTab,
}: CsvImporterClientProps) {
  const router = useRouter();
  const defaultTab = canImportMaster
    ? initialTab === "opening-stock" || initialTab === "customer-prices"
      ? initialTab
      : "items"
    : "customer-prices";

  // Items state
  const [itemsCsv, setItemsCsv] = useState("");
  const [itemsPreview, setItemsPreview] = useState<ItemCsvPreviewRow[]>([]);
  const [itemsErrors, setItemsErrors] = useState<CsvRowError[]>([]);
  const [itemsPreviewed, setItemsPreviewed] = useState(false);

  // Opening stock state
  const [stockCsv, setStockCsv] = useState("");
  const [stockPreview, setStockPreview] = useState<OpeningStockCsvPreviewRow[]>([]);
  const [stockErrors, setStockErrors] = useState<CsvRowError[]>([]);
  const [stockPreviewed, setStockPreviewed] = useState(false);

  // Customer prices state
  const [priceCsv, setPriceCsv] = useState("");
  const [pricePreview, setPricePreview] = useState<CustomerPriceCsvPreviewRow[]>([]);
  const [priceErrors, setPriceErrors] = useState<CsvRowError[]>([]);
  const [pricePreviewed, setPricePreviewed] = useState(false);

  const [busy, setBusy] = useState(false);
  const [lastResultMessage, setLastResultMessage] = useState<string | null>(null);

  function readFileInto(
    e: ChangeEvent<HTMLInputElement>,
    setter: (text: string) => void,
    resetPreview: () => void
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setter(reader.result);
        resetPreview();
        setLastResultMessage(null);
      }
    };
    reader.readAsText(file, "UTF-8");
  }

  async function previewItems() {
    setBusy(true);
    setLastResultMessage(null);
    try {
      const res = await previewItemsImportAction(itemsCsv);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setItemsPreview(res.data.rows);
      setItemsErrors(res.data.errors);
      setItemsPreviewed(true);
    } finally {
      setBusy(false);
    }
  }

  async function commitItems() {
    setBusy(true);
    try {
      const res = await commitItemsImportAction(itemsCsv);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Impor barang selesai.");
      setLastResultMessage(res.message ?? null);
      setItemsPreview([]);
      setItemsErrors([]);
      setItemsPreviewed(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function previewStock() {
    setBusy(true);
    setLastResultMessage(null);
    try {
      const res = await previewOpeningStockImportAction(stockCsv);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setStockPreview(res.data.rows);
      setStockErrors(res.data.errors);
      setStockPreviewed(true);
    } finally {
      setBusy(false);
    }
  }

  async function commitStock() {
    setBusy(true);
    try {
      const res = await commitOpeningStockImportAction(stockCsv);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Saldo awal stok diposting.");
      setLastResultMessage(res.message ?? null);
      setStockPreview([]);
      setStockErrors([]);
      setStockPreviewed(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function previewPrices() {
    setBusy(true);
    setLastResultMessage(null);
    try {
      const res = await previewCustomerPricesImportAction(priceCsv);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setPricePreview(res.data.rows);
      setPriceErrors(res.data.errors);
      setPricePreviewed(true);
    } finally {
      setBusy(false);
    }
  }

  async function commitPrices() {
    setBusy(true);
    try {
      const res = await commitCustomerPricesImportAction(priceCsv);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Harga khusus diimpor.");
      setLastResultMessage(res.message ?? null);
      setPricePreview([]);
      setPriceErrors([]);
      setPricePreviewed(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {lastResultMessage ? (
        <Alert variant="success">
          <CheckCircle2 className="h-4 w-4" />
          <AlertTitle>Impor Berhasil</AlertTitle>
          <AlertDescription>{lastResultMessage}</AlertDescription>
        </Alert>
      ) : null}

      <Tabs defaultValue={defaultTab}>
        <TabsList>
          {canImportMaster ? (
            <TabsTrigger value="items">Barang & Multi-Satuan</TabsTrigger>
          ) : null}
          {canImportMaster ? (
            <TabsTrigger value="opening-stock">Saldo Awal Stok</TabsTrigger>
          ) : null}
          {canImportCustomerPrices ? (
            <TabsTrigger value="customer-prices">Harga Khusus Pelanggan</TabsTrigger>
          ) : null}
        </TabsList>

        {canImportMaster ? (
          <TabsContent value="items" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Impor Barang & Satuan (M-8)</CardTitle>
                  <CardDescription>
                    Kolom: sku, name, category, base_unit, min_stock, taxable, unit,
                    factor, sell_price, last_buy_price. Mendukung pemisah koma atau
                    titik koma (;).
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    downloadCsvFile(
                      "template-barang-satuan.csv",
                      generateCsv(
                        [
                          "sku",
                          "name",
                          "category",
                          "base_unit",
                          "min_stock",
                          "taxable",
                          "unit",
                          "factor",
                          "sell_price",
                          "last_buy_price",
                        ],
                        [
                          [
                            "BRG-001",
                            "Sabun Cair 500ml",
                            "Kebersihan",
                            "pcs",
                            "24",
                            "ya",
                            "pcs",
                            "1",
                            "15000",
                            "11000",
                          ],
                          [
                            "BRG-001",
                            "Sabun Cair 500ml",
                            "Kebersihan",
                            "pcs",
                            "24",
                            "ya",
                            "dus",
                            "12",
                            "175000",
                            "130000",
                          ],
                          [
                            "BRG-001",
                            "Sabun Cair 500ml",
                            "Kebersihan",
                            "pcs",
                            "24",
                            "ya",
                            "karton",
                            "144",
                            "2050000",
                            "1500000",
                          ],
                        ]
                      )
                    )
                  }
                >
                  <Download className="h-4 w-4" />
                  Unduh Template
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Label
                    htmlFor="items-csv-file"
                    className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-secondary"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Pilih File CSV</span>
                  </Label>
                  <input
                    id="items-csv-file"
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) =>
                      readFileInto(e, setItemsCsv, () => setItemsPreviewed(false))
                    }
                  />
                  <span className="text-xs text-muted-foreground">
                    Atau tempel isi CSV langsung di bawah ini.
                  </span>
                </div>
                <Textarea
                  rows={6}
                  className="font-mono text-xs"
                  placeholder="sku,name,category,base_unit,min_stock,taxable,unit,factor,sell_price,last_buy_price"
                  value={itemsCsv}
                  onChange={(e) => {
                    setItemsCsv(e.target.value);
                    setItemsPreviewed(false);
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy || !itemsCsv.trim()}
                    onClick={previewItems}
                  >
                    Pratinjau & Validasi
                  </Button>
                  {itemsPreviewed && itemsErrors.length === 0 && itemsPreview.length > 0 ? (
                    <Button type="button" disabled={busy} onClick={commitItems}>
                      {busy
                        ? "Mengimpor..."
                        : `Konfirmasi & Impor (${itemsPreview.length} baris)`}
                    </Button>
                  ) : null}
                </div>

                <ErrorList errors={itemsErrors} />

                {itemsPreviewed && itemsPreview.length > 0 ? (
                  <div className="rounded-md border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Baris</TableHead>
                          <TableHead>Aksi</TableHead>
                          <TableHead>SKU</TableHead>
                          <TableHead>Nama Barang</TableHead>
                          <TableHead>Satuan</TableHead>
                          <TableHead className="text-right">Faktor</TableHead>
                          <TableHead className="text-right">Harga Jual</TableHead>
                          <TableHead>PPN</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {itemsPreview.map((r) => (
                          <TableRow key={r.row}>
                            <TableCell className="text-xs text-muted-foreground">
                              {r.row}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={r.action === "Baru" ? "success" : "default"}
                              >
                                {r.action}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-mono text-xs">{r.sku}</TableCell>
                            <TableCell>{r.name}</TableCell>
                            <TableCell>{r.unit}</TableCell>
                            <TableCell className="text-right tabular-nums">
                              {formatQty(r.factor)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {formatRupiah(r.sellPrice)}
                            </TableCell>
                            <TableCell>{r.taxable ? "Ya" : "Tidak"}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {canImportMaster ? (
          <TabsContent value="opening-stock" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Impor Saldo Awal Stok (M-8)</CardTitle>
                  <CardDescription>
                    Kolom: warehouse_code, sku, unit, qty, cost, date (YYYY-MM-DD).
                    Membuat dokumen Barang Masuk (BM/YYYY/MM/NNNN) berstatus posted,
                    kartu stok, dan saldo gudang secara atomik.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    downloadCsvFile(
                      "template-saldo-awal.csv",
                      generateCsv(
                        ["warehouse_code", "sku", "unit", "qty", "cost", "date"],
                        [["GDG-01", "BRG-001", "karton", "5", "1500000", "2026-11-28"]]
                      )
                    )
                  }
                >
                  <Download className="h-4 w-4" />
                  Unduh Template
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Label
                    htmlFor="stock-csv-file"
                    className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-secondary"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Pilih File CSV</span>
                  </Label>
                  <input
                    id="stock-csv-file"
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) =>
                      readFileInto(e, setStockCsv, () => setStockPreviewed(false))
                    }
                  />
                </div>
                <Textarea
                  rows={6}
                  className="font-mono text-xs"
                  placeholder="warehouse_code,sku,unit,qty,cost,date"
                  value={stockCsv}
                  onChange={(e) => {
                    setStockCsv(e.target.value);
                    setStockPreviewed(false);
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy || !stockCsv.trim()}
                    onClick={previewStock}
                  >
                    Pratinjau & Validasi
                  </Button>
                  {stockPreviewed && stockErrors.length === 0 && stockPreview.length > 0 ? (
                    <Button type="button" disabled={busy} onClick={commitStock}>
                      {busy
                        ? "Memposting..."
                        : `Posting Saldo Awal (${stockPreview.length} baris)`}
                    </Button>
                  ) : null}
                </div>

                <ErrorList errors={stockErrors} />

                {stockPreviewed && stockPreview.length > 0 ? (
                  <div className="rounded-md border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Baris</TableHead>
                          <TableHead>Gudang</TableHead>
                          <TableHead>SKU / Barang</TableHead>
                          <TableHead className="text-right">Qty Transaksi</TableHead>
                          <TableHead className="text-right">Qty Satuan Dasar</TableHead>
                          <TableHead className="text-right">HPP / Satuan</TableHead>
                          <TableHead>Tanggal</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {stockPreview.map((r) => (
                          <TableRow key={r.row}>
                            <TableCell className="text-xs text-muted-foreground">
                              {r.row}
                            </TableCell>
                            <TableCell>
                              <span className="font-mono text-xs">{r.warehouseCode}</span>{" "}
                              <span className="text-xs text-muted-foreground">
                                ({r.warehouseName})
                              </span>
                            </TableCell>
                            <TableCell>
                              <span className="font-mono text-xs">{r.sku}</span> ·{" "}
                              {r.itemName}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {formatQty(r.qty)} {r.unit}
                            </TableCell>
                            <TableCell className="text-right tabular-nums font-semibold">
                              {formatQty(r.baseQty)} {r.baseUnit}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {formatRupiah(r.cost)}
                            </TableCell>
                            <TableCell className="text-xs">{r.date}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {canImportCustomerPrices ? (
          <TabsContent value="customer-prices" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Impor Harga Khusus Pelanggan (M-5)</CardTitle>
                  <CardDescription>
                    Kolom: customer_code, sku, unit, price. Data yang sudah ada akan
                    diperbarui otomatis.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    downloadCsvFile(
                      "template-harga-pelanggan.csv",
                      generateCsv(
                        ["customer_code", "sku", "unit", "price"],
                        [["PLG-001", "BRG-001", "karton", "1950000"]]
                      )
                    )
                  }
                >
                  <Download className="h-4 w-4" />
                  Unduh Template
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Label
                    htmlFor="price-csv-file"
                    className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-secondary"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Pilih File CSV</span>
                  </Label>
                  <input
                    id="price-csv-file"
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) =>
                      readFileInto(e, setPriceCsv, () => setPricePreviewed(false))
                    }
                  />
                </div>
                <Textarea
                  rows={6}
                  className="font-mono text-xs"
                  placeholder="customer_code,sku,unit,price"
                  value={priceCsv}
                  onChange={(e) => {
                    setPriceCsv(e.target.value);
                    setPricePreviewed(false);
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy || !priceCsv.trim()}
                    onClick={previewPrices}
                  >
                    Pratinjau & Validasi
                  </Button>
                  {pricePreviewed && priceErrors.length === 0 && pricePreview.length > 0 ? (
                    <Button type="button" disabled={busy} onClick={commitPrices}>
                      {busy
                        ? "Menyimpan..."
                        : `Konfirmasi & Impor (${pricePreview.length} baris)`}
                    </Button>
                  ) : null}
                </div>

                <ErrorList errors={priceErrors} />

                {pricePreviewed && pricePreview.length > 0 ? (
                  <div className="rounded-md border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Baris</TableHead>
                          <TableHead>Pelanggan</TableHead>
                          <TableHead>Barang</TableHead>
                          <TableHead>Satuan</TableHead>
                          <TableHead className="text-right">Harga Khusus</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pricePreview.map((r) => (
                          <TableRow key={r.row}>
                            <TableCell className="text-xs text-muted-foreground">
                              {r.row}
                            </TableCell>
                            <TableCell>
                              <span className="font-mono text-xs">{r.customerCode}</span>{" "}
                              · {r.customerName}
                            </TableCell>
                            <TableCell>
                              <span className="font-mono text-xs">{r.sku}</span> ·{" "}
                              {r.itemName}
                            </TableCell>
                            <TableCell>{r.unit}</TableCell>
                            <TableCell className="text-right tabular-nums font-semibold">
                              {formatRupiah(r.price)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
