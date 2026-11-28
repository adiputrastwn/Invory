import {
  PO_STATUS_LABELS,
  PO_STATUS_VARIANTS,
  type PoStatus,
} from "@/lib/po-status";
import { Badge } from "@/components/ui/badge";

export function PoStatusBadge({ status }: { status: string }) {
  const key = status as PoStatus;
  const label = PO_STATUS_LABELS[key] ?? status;
  const variant = PO_STATUS_VARIANTS[key] ?? "outline";
  return <Badge variant={variant}>{label}</Badge>;
}
