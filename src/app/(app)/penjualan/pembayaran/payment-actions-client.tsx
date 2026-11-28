"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deletePaymentAction } from "@/actions/payment";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  RecordPaymentDialog,
  type OpenInvoiceOption,
} from "./record-payment-dialog";

export function RecordPaymentButton({
  openInvoices,
  defaultDate,
}: {
  openInvoices: OpenInvoiceOption[];
  defaultDate: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        disabled={openInvoices.length === 0}
      >
        <Plus className="h-4 w-4" />
        Catat Pembayaran
      </Button>

      <RecordPaymentDialog
        open={open}
        onOpenChange={setOpen}
        openInvoices={openInvoices}
        defaultDate={defaultDate}
      />
    </>
  );
}

export function DeletePaymentButton({
  id,
  number,
}: {
  id: string;
  number: string;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function handleDelete() {
    const res = await deletePaymentAction(id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message);
    router.refresh();
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-red-600 hover:text-red-700"
        onClick={() => setConfirmOpen(true)}
        title={`Hapus pembayaran ${number}`}
      >
        <Trash2 className="h-4 w-4" />
      </Button>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Hapus Pembayaran ${number}?`}
        description="Pembayaran ini akan dihapus dan sisa tagihan invoice akan dihitung ulang otomatis (tercatat di audit log, PAY-4)."
        confirmLabel="Ya, Hapus Pembayaran"
        variant="destructive"
        onConfirm={handleDelete}
      />
    </>
  );
}
