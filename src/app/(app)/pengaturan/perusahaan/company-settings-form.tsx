"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { updateCompanySettingsAction } from "@/actions/settings";
import type { BankAccount } from "@/db/schema";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type CompanySettingsFormProps = {
  initial: {
    name: string;
    address: string;
    npwp: string;
    logo: string | null;
    phone: string;
    email: string;
    bankAccounts: BankAccount[];
    defaultTermDays: number;
    signerName: string;
  };
  canEdit: boolean;
};

export function CompanySettingsForm({ initial, canEdit }: CompanySettingsFormProps) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [address, setAddress] = useState(initial.address);
  const [npwp, setNpwp] = useState(initial.npwp);
  const [phone, setPhone] = useState(initial.phone);
  const [email, setEmail] = useState(initial.email);
  const [signerName, setSignerName] = useState(initial.signerName);
  const [defaultTermDays, setDefaultTermDays] = useState(String(initial.defaultTermDays));
  const [logo, setLogo] = useState<string | null>(initial.logo);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>(initial.bankAccounts);
  const [saving, setSaving] = useState(false);

  function handleLogoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500 * 1024) {
      toast.error("Ukuran file logo maksimal 500 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogo(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function addBankAccount() {
    setBankAccounts((prev) => [
      ...prev,
      { bankName: "", accountNumber: "", accountHolder: "" },
    ]);
  }

  function updateBankAccount(idx: number, field: keyof BankAccount, value: string) {
    setBankAccounts((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  }

  function removeBankAccount(idx: number) {
    setBankAccounts((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canEdit) return;

    setSaving(true);
    try {
      const result = await updateCompanySettingsAction({
        name,
        address,
        npwp,
        logo,
        phone,
        email,
        bankAccounts,
        defaultTermDays: Number(defaultTermDays),
        signerName,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message ?? "Berhasil disimpan.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {!canEdit ? (
        <Alert variant="info">
          <AlertDescription>
            Anda hanya memiliki akses lihat untuk pengaturan perusahaan. Hubungi Admin
            untuk melakukan perubahan.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Identitas & Kop Dokumen</CardTitle>
            <CardDescription>
              Informasi ini tampil pada kop Purchase Order, Surat Jalan, Invoice, dan
              Kuitansi.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="company-name">Nama Perusahaan *</Label>
                <Input
                  id="company-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={!canEdit}
                  required
                />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="company-address">Alamat Lengkap</Label>
                <Textarea
                  id="company-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  disabled={!canEdit}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="company-npwp">NPWP</Label>
                <Input
                  id="company-npwp"
                  value={npwp}
                  onChange={(e) => setNpwp(e.target.value)}
                  placeholder="01.234.567.8-901.000"
                  disabled={!canEdit}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="company-phone">Telepon</Label>
                <Input
                  id="company-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="021-555-1234"
                  disabled={!canEdit}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="company-email">Email</Label>
                <Input
                  id="company-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="info@perusahaan.co.id"
                  disabled={!canEdit}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="company-term">Termin Default (Hari)</Label>
                <Input
                  id="company-term"
                  type="number"
                  min={0}
                  max={365}
                  value={defaultTermDays}
                  onChange={(e) => setDefaultTermDays(e.target.value)}
                  disabled={!canEdit}
                  required
                />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="company-signer">Nama Penanda Tangan Dokumen</Label>
                <Input
                  id="company-signer"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder="Nama pejabat/direktur penanda tangan"
                  disabled={!canEdit}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Logo Perusahaan</CardTitle>
            <CardDescription>Maksimal 500 KB (PNG, JPG, SVG, WebP).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex h-36 items-center justify-center rounded-lg border border-dashed border-border bg-slate-50 p-4">
              {logo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={logo}
                  alt="Logo perusahaan"
                  className="max-h-28 max-w-full object-contain"
                />
              ) : (
                <span className="text-xs text-muted-foreground">Belum ada logo</span>
              )}
            </div>

            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <Label
                  htmlFor="logo-upload"
                  className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-secondary"
                >
                  <Upload className="h-4 w-4" />
                  <span>Unggah Logo</span>
                </Label>
                <input
                  id="logo-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml,image/webp"
                  className="hidden"
                  onChange={handleLogoChange}
                />
                {logo ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setLogo(null)}
                  >
                    Hapus Logo
                  </Button>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Rekening Bank Perusahaan</CardTitle>
            <CardDescription>
              Ditampilkan pada bagian instruksi pembayaran di dokumen Invoice.
            </CardDescription>
          </div>
          {canEdit ? (
            <Button type="button" variant="outline" size="sm" onClick={addBankAccount}>
              <Plus className="h-4 w-4" />
              Tambah Rekening
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {bankAccounts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada rekening bank.</p>
          ) : (
            bankAccounts.map((acc, idx) => (
              <div
                key={idx}
                className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-12 sm:items-end"
              >
                <div className="space-y-1.5 sm:col-span-3">
                  <Label>Nama Bank</Label>
                  <Input
                    value={acc.bankName}
                    onChange={(e) => updateBankAccount(idx, "bankName", e.target.value)}
                    placeholder="BCA"
                    disabled={!canEdit}
                    required
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-4">
                  <Label>Nomor Rekening</Label>
                  <Input
                    value={acc.accountNumber}
                    onChange={(e) =>
                      updateBankAccount(idx, "accountNumber", e.target.value)
                    }
                    placeholder="123-456-7890"
                    disabled={!canEdit}
                    required
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-4">
                  <Label>Atas Nama</Label>
                  <Input
                    value={acc.accountHolder}
                    onChange={(e) =>
                      updateBankAccount(idx, "accountHolder", e.target.value)
                    }
                    placeholder="PT Contoh Jaya"
                    disabled={!canEdit}
                    required
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  {canEdit ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeBankAccount(idx)}
                      aria-label="Hapus rekening"
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </CardContent>
        {canEdit ? (
          <CardFooter className="justify-end border-t border-border pt-4">
            <Button type="submit" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan Pengaturan Perusahaan"}
            </Button>
          </CardFooter>
        ) : null}
      </Card>
    </form>
  );
}
