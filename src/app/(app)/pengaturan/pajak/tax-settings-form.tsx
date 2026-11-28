"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Calculator } from "lucide-react";
import { toast } from "sonner";
import { updateTaxSettingsAction } from "@/actions/settings";
import { formatRupiah } from "@/lib/format";
import { calculateTax } from "@/lib/tax";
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
import { Switch } from "@/components/ui/switch";

type TaxSettingsFormProps = {
  initial: {
    taxEnabled: boolean;
    taxRate: string;
    dppNum: number;
    dppDen: number;
    priceIncludesTax: boolean;
  };
  canEdit: boolean;
};

export function TaxSettingsForm({ initial, canEdit }: TaxSettingsFormProps) {
  const router = useRouter();
  const [taxEnabled, setTaxEnabled] = useState(initial.taxEnabled);
  const [taxRate, setTaxRate] = useState(initial.taxRate);
  const [dppNum, setDppNum] = useState(String(initial.dppNum));
  const [dppDen, setDppDen] = useState(String(initial.dppDen));
  const [priceIncludesTax, setPriceIncludesTax] = useState(initial.priceIncludesTax);
  const [saving, setSaving] = useState(false);

  // Interactive simulation inputs
  const [sampleTaxable, setSampleTaxable] = useState("2000000");
  const [sampleNonTaxable, setSampleNonTaxable] = useState("50000");
  const [sampleDiscount, setSampleDiscount] = useState("0");

  const simulation = useMemo(() => {
    try {
      const num = Number(dppNum);
      const den = Number(dppDen);
      if (!Number.isInteger(num) || num <= 0 || !Number.isInteger(den) || den <= 0) {
        return { error: "Faktor DPP harus bilangan bulat positif." } as const;
      }
      if (!/^\d+(\.\d{1,2})?$/.test(taxRate.trim())) {
        return { error: "Tarif PPN tidak valid." } as const;
      }

      const taxableAmt = Math.max(0, Math.trunc(Number(sampleTaxable) || 0));
      const nonTaxableAmt = Math.max(0, Math.trunc(Number(sampleNonTaxable) || 0));
      const discAmt = Math.max(0, Math.trunc(Number(sampleDiscount) || 0));

      const result = calculateTax(
        [
          { amount: taxableAmt, taxable: true },
          { amount: nonTaxableAmt, taxable: false },
        ],
        discAmt,
        {
          taxEnabled,
          taxRate,
          dppNum: num,
          dppDen: den,
          priceIncludesTax,
        }
      );

      return { result } as const;
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Simulasi tidak valid.",
      } as const;
    }
  }, [
    taxEnabled,
    taxRate,
    dppNum,
    dppDen,
    priceIncludesTax,
    sampleTaxable,
    sampleNonTaxable,
    sampleDiscount,
  ]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canEdit) return;

    setSaving(true);
    try {
      const result = await updateTaxSettingsAction({
        taxEnabled,
        taxRate,
        dppNum: Number(dppNum),
        dppDen: Number(dppDen),
        priceIncludesTax,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message ?? "Pengaturan pajak disimpan.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-7 space-y-4">
        {!canEdit ? (
          <Alert variant="info">
            <AlertDescription>
              Anda hanya memiliki akses lihat untuk pengaturan pajak.
            </AlertDescription>
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit}>
          <Card>
            <CardHeader>
              <CardTitle>Konfigurasi PPN & Faktor DPP</CardTitle>
              <CardDescription>
                Pengaturan ini disalin ke PO dan Invoice baru saat dibuat. Dokumen
                lama tidak berubah (AB-10, AB-15).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-center justify-between rounded-lg border border-border p-4">
                <div className="space-y-0.5">
                  <Label htmlFor="tax-enabled" className="text-base">
                    Aktifkan PPN (Perusahaan PKP)
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Jika nonaktif, PO & Invoice tidak menampilkan baris DPP/PPN.
                  </p>
                </div>
                <Switch
                  id="tax-enabled"
                  checked={taxEnabled}
                  onCheckedChange={setTaxEnabled}
                  disabled={!canEdit}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="tax-rate">Tarif PPN (%)</Label>
                  <Input
                    id="tax-rate"
                    value={taxRate}
                    onChange={(e) => setTaxRate(e.target.value)}
                    placeholder="12.00"
                    disabled={!canEdit}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label>Faktor DPP (Pembilang / Penyebut)</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label="Pembilang DPP"
                      type="number"
                      min={1}
                      value={dppNum}
                      onChange={(e) => setDppNum(e.target.value)}
                      disabled={!canEdit}
                      required
                    />
                    <span className="font-bold text-muted-foreground">/</span>
                    <Input
                      aria-label="Penyebut DPP"
                      type="number"
                      min={1}
                      value={dppDen}
                      onChange={(e) => setDppDen(e.target.value)}
                      disabled={!canEdit}
                      required
                    />
                  </div>
                </div>
              </div>

              {canEdit ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground">Preset cepat:</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setTaxRate("12.00");
                      setDppNum("11");
                      setDppDen("12");
                    }}
                  >
                    11/12 · 12% (PMK 131/2024)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setTaxRate("11.00");
                      setDppNum("1");
                      setDppDen("1");
                    }}
                  >
                    1/1 · 11% (DPP Penuh)
                  </Button>
                </div>
              ) : null}

              <div className="flex items-center justify-between rounded-lg border border-border p-4">
                <div className="space-y-0.5">
                  <Label htmlFor="price-includes-tax" className="text-base">
                    Harga Jual Sudah Termasuk PPN
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Jika aktif, PPN diekstrak dari total harga barang kena pajak.
                  </p>
                </div>
                <Switch
                  id="price-includes-tax"
                  checked={priceIncludesTax}
                  onCheckedChange={setPriceIncludesTax}
                  disabled={!canEdit}
                />
              </div>
            </CardContent>
            {canEdit ? (
              <CardFooter className="justify-end border-t border-border pt-4">
                <Button type="submit" disabled={saving}>
                  {saving ? "Menyimpan..." : "Simpan Pengaturan Pajak"}
                </Button>
              </CardFooter>
            ) : null}
          </Card>
        </form>
      </div>

      <div className="lg:col-span-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-primary" />
              Simulasi Perhitungan PPN
            </CardTitle>
            <CardDescription>
              Pratinjau langsung rumus perhitungan pajak (PRD §3.6).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="sim-taxable" className="text-xs">
                  Barang Kena PPN
                </Label>
                <Input
                  id="sim-taxable"
                  type="number"
                  min={0}
                  value={sampleTaxable}
                  onChange={(e) => setSampleTaxable(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sim-nontaxable" className="text-xs">
                  Bebas PPN (Jasa/Ongkir)
                </Label>
                <Input
                  id="sim-nontaxable"
                  type="number"
                  min={0}
                  value={sampleNonTaxable}
                  onChange={(e) => setSampleNonTaxable(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sim-discount" className="text-xs">
                  Diskon Total
                </Label>
                <Input
                  id="sim-discount"
                  type="number"
                  min={0}
                  value={sampleDiscount}
                  onChange={(e) => setSampleDiscount(e.target.value)}
                />
              </div>
            </div>

            {"error" in simulation ? (
              <Alert variant="destructive">
                <AlertDescription>{simulation.error}</AlertDescription>
              </Alert>
            ) : (
              <div className="rounded-lg border border-border bg-slate-50 p-4 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatRupiah(simulation.result.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Diskon Total</span>
                  <span>- {formatRupiah(simulation.result.discount)}</span>
                </div>
                {taxEnabled ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        DPP ({dppNum}/{dppDen})
                      </span>
                      <span>{formatRupiah(simulation.result.dpp)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        PPN ({taxRate}%)
                      </span>
                      <span>{formatRupiah(simulation.result.tax)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Status Pajak</span>
                    <Badge variant="secondary">PPN Nonaktif</Badge>
                  </div>
                )}
                <div className="flex justify-between border-t border-border pt-2 font-bold text-base">
                  <span>TOTAL</span>
                  <span className="text-primary">
                    {formatRupiah(simulation.result.total)}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
