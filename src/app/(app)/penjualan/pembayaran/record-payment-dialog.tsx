"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Banknote } from "lucide-react";
import { toast } from "sonner";
import { recordPaymentAction } from "@/actions/payment";
import { formatRupiah } from "@/lib/format";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/invoice-status";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";

export type OpenInvoiceOption = {
  id: string;
  number: string;
  customerName: string;
  total: number;
  paidAmount: number;
};

export function RecordPaymentDialog({
  open,
  onOpenChange,
  openInvoices,
  lockedInvoice,
  defaultDate,
  onRecorded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  openInvoices?: OpenInvoiceOption[];
  lockedInvoice?: OpenInvoiceOption;
  defaultDate: string;
  onRecorded?: () => void;
}) {
  const router = useRouter();
  const options = lockedInvoice ? [lockedInvoice] : (openInvoices ?? []);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState(
    lockedInvoice?.id ?? options[0]?.id ?? ""
  );
  const currentInv =
    options.find((inv) => inv.id === selectedInvoiceId) ?? options[0];
  const remaining = currentInv
    ? Math.max(0, currentInv.total - currentInv.paidAmount)
    : 0;

  const [date, setDate] = useState(defaultDate);
  const [amount, setAmount] = useState(() => (remaining > 0 ? String(remaining) : ""));
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  function handleInvoiceChange(nextId: string) {
    setSelectedInvoiceId(nextId);
    const inv = options.find((o) => o.id === nextId);
    if (inv) {
      const rem = Math.max(0, inv.total - inv.paidAmount);
      setAmount(rem > 0 ? String(rem) : "");
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!currentInv) return;
    setBusy(true);
    try {
      const res = await recordPaymentAction({
        invoiceId: currentInv.id,
        date,
        amount: Math.trunc(Number(amount) || 0),
        method,
        reference,
        note,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      setReference("");
      setNote("");
      onOpenChange(false);
      onRecorded?.();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Catat Pembayaran Piutang</DialogTitle>
          <DialogDescription>
            Catat pelunasan penuh atau cicilan invoice untuk menerbitkan nomor kuitansi
            resmi KW/YYYY/MM/NNNN (AB-5).
          </DialogDescription>
        </DialogHeader>

        {options.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">
            Tidak ada invoice dengan sisa tagihan terbuka.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Invoice *</Label>
              {lockedInvoice ? (
                <Input
                  value={`${lockedInvoice.number} · ${lockedInvoice.customerName}`}
                  disabled
                />
              ) : (
                <Select value={currentInv?.id ?? ""} onValueChange={handleInvoiceChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih invoice" />
                  </SelectTrigger>
                  <SelectContent>
                    {options.map((inv) => {
                      const rem = Math.max(0, inv.total - inv.paidAmount);
                      return (
                        <SelectItem key={inv.id} value={inv.id}>
                          {inv.number} · {inv.customerName} (Sisa {formatRupiah(rem)})
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              )}
            </div>

            {currentInv ? (
              <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-slate-50 p-3 text-xs tabular-nums">
                <div>
                  <div className="text-muted-foreground">Total Tagihan</div>
                  <div className="font-semibold">{formatRupiah(currentInv.total)}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Sudah Dibayar</div>
                  <div className="font-semibold">{formatRupiah(currentInv.paidAmount)}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Sisa Tagihan</div>
                  <div className="font-bold text-primary">{formatRupiah(remaining)}</div>
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pay-date">Tanggal Bayar *</Label>
                <Input
                  id="pay-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label>Metode Pembayaran *</Label>
                <Select
                  value={method}
                  onValueChange={(val) => setMethod(val as PaymentMethod)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pay-amount">Nominal (Rp) *</Label>
                <Input
                  id="pay-amount"
                  type="number"
                  min={1}
                  max={remaining > 0 ? remaining : undefined}
                  step={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pay-ref">Referensi / Bukti</Label>
                <Input
                  id="pay-ref"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Contoh: Trf BCA 2811xxxx"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pay-note">Catatan</Label>
              <Textarea
                id="pay-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Catatan pembayaran (opsional)"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={busy}
              >
                Batal
              </Button>
              <Button type="submit" disabled={busy || remaining <= 0}>
                <Banknote className="h-4 w-4" />
                Simpan Pembayaran
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
