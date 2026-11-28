import {
  INVOICE_STATUS_LABELS,
  INVOICE_STATUS_VARIANTS,
  isInvoiceOverdue,
  type InvoiceStatus,
} from "@/lib/invoice-status";
import { Badge } from "@/components/ui/badge";

export function InvoiceStatusBadge({
  status,
  dueDate,
  todayIso,
}: {
  status: string;
  dueDate?: string;
  todayIso?: string;
}) {
  const key = status as InvoiceStatus;
  const label = INVOICE_STATUS_LABELS[key] ?? status;
  const variant = INVOICE_STATUS_VARIANTS[key] ?? "outline";
  const overdue =
    Boolean(dueDate && todayIso) &&
    isInvoiceOverdue({ status, dueDate: dueDate! }, todayIso!);

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge variant={variant}>{label}</Badge>
      {overdue ? <Badge variant="destructive">Jatuh Tempo</Badge> : null}
    </span>
  );
}
