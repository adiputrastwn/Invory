"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { createCustomerAction } from "@/actions/customers";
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
import { Textarea } from "@/components/ui/textarea";

export function CreateCustomerDialog({ defaultTermDays }: { defaultTermDays: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [shipAddress, setShipAddress] = useState("");
  const [billAddress, setBillAddress] = useState("");
  const [npwp, setNpwp] = useState("");
  const [termDays, setTermDays] = useState(String(defaultTermDays));
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");

  function resetForm() {
    setCode("");
    setName("");
    setShipAddress("");
    setBillAddress("");
    setNpwp("");
    setTermDays(String(defaultTermDays));
    setContactName("");
    setContactPhone("");
    setContactEmail("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await createCustomerAction({
        code,
        name,
        shipAddress,
        billAddress: billAddress || shipAddress,
        npwp,
        termDays: Number(termDays || defaultTermDays),
        contactName,
        contactPhone,
        contactEmail,
        active: true,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(res.message ?? "Pelanggan ditambahkan.");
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
          Tambah Pelanggan
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Tambah Pelanggan Baru</DialogTitle>
          <DialogDescription>
            Kode pelanggan unik dan dipakai untuk impor harga khusus CSV.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cust-code">Kode Pelanggan *</Label>
              <Input
                id="cust-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="PLG-001"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cust-name">Nama Pelanggan *</Label>
              <Input
                id="cust-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Toko Berkah"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cust-npwp">NPWP</Label>
              <Input
                id="cust-npwp"
                value={npwp}
                onChange={(e) => setNpwp(e.target.value)}
                placeholder="02.xxx.xxx.x-xxx.000"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cust-term">Termin Pembayaran (Hari)</Label>
              <Input
                id="cust-term"
                type="number"
                min={0}
                max={365}
                value={termDays}
                onChange={(e) => setTermDays(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cust-ship">Alamat Kirim</Label>
              <Textarea
                id="cust-ship"
                value={shipAddress}
                onChange={(e) => setShipAddress(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cust-bill">Alamat Tagih (kosongkan jika sama)</Label>
              <Textarea
                id="cust-bill"
                value={billAddress}
                onChange={(e) => setBillAddress(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cust-cname">Nama Kontak / UP</Label>
              <Input
                id="cust-cname"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Ibu Sari"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cust-cphone">Telepon / WA</Label>
              <Input
                id="cust-cphone"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="0813-xxxx-xxxx"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cust-cemail">Email Kontak</Label>
              <Input
                id="cust-cemail"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Menyimpan..." : "Simpan Pelanggan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
