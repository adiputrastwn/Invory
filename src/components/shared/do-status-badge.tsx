import {
  DO_STATUS_LABELS,
  DO_STATUS_VARIANTS,
  type DoStatus,
} from "@/lib/do-status";
import { Badge } from "@/components/ui/badge";

export function DoStatusBadge({ status }: { status: string }) {
  const key = status as DoStatus;
  const label = DO_STATUS_LABELS[key] ?? status;
  const variant = DO_STATUS_VARIANTS[key] ?? "outline";
  return <Badge variant={variant}>{label}</Badge>;
}
