"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cancelStockDocAction } from "@/actions/stock";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type CancelDocDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  docId: string;
  docNumber: string | null;
  docLabel: string;
};

export function CancelDocDialog({
  open,
  onOpenChange,
  docId,
  docNumber,
  docLabel,
}: CancelDocDialogProps) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await cancelStockDocAction({ id: docId, reason });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Dokumen dibatalkan.");
      setReason("");
      onOpenChange(false);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            Batalkan {docLabel} {docNumber ?? ""}?
          </DialogTitle>
          <DialogDescription>
            Pembatalan akan membalikkan mutasi stok yang ditimbulkan dokumen ini.
            Tindakan ditolak bila saldo stok di gudang tidak mencukupi.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cancel-reason">Alasan Pembatalan *</Label>
            <Textarea
              id="cancel-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Salah input gudang / salah jumlah"
              required
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Tutup
            </Button>
            <Button type="submit" variant="destructive" disabled={submitting}>
              {submitting ? "Membatalkan..." : "Konfirmasi Batalkan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
