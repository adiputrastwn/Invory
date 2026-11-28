"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Lock, XCircle } from "lucide-react";
import { toast } from "sonner";
import { approvePoAction, rejectPoAction } from "@/actions/po";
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

export function ApprovalActionsClient({
  poId,
  version,
  isSelfCreated,
}: {
  poId: string;
  version: number;
  isSelfCreated: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");

  if (isSelfCreated) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-amber-700">
        <Lock className="h-3.5 w-3.5" />
        Dibuat sendiri (AB-14)
      </span>
    );
  }

  async function handleApprove() {
    setBusy(true);
    try {
      const res = await approvePoAction({ id: poId, version });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "PO disetujui.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleReject(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await rejectPoAction({ id: poId, version, reason });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "PO ditolak.");
      setRejectOpen(false);
      setReason("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex justify-end gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="destructive"
          disabled={busy}
          onClick={() => setRejectOpen(true)}
        >
          <XCircle className="h-3.5 w-3.5" />
          Tolak
        </Button>
        <Button type="button" size="sm" disabled={busy} onClick={handleApprove}>
          <CheckCircle2 className="h-3.5 w-3.5" />
          Setujui
        </Button>
      </div>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Tolak Pengajuan PO</DialogTitle>
            <DialogDescription>
              Wajib cantumkan alasan penolakan agar pembuat PO dapat merevisinya.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReject} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="apr-reject-reason">Alasan Penolakan *</Label>
              <Textarea
                id="apr-reject-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRejectOpen(false)}
                disabled={busy}
              >
                Batal
              </Button>
              <Button type="submit" variant="destructive" disabled={busy}>
                {busy ? "Menolak..." : "Tolak PO"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
