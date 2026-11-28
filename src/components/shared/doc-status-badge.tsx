import { Badge } from "@/components/ui/badge";

const STATUS_CONFIG: Record<
  string,
  { label: string; variant: "secondary" | "success" | "destructive" | "outline" }
> = {
  draft: { label: "Draft", variant: "secondary" },
  posted: { label: "Posted", variant: "success" },
  cancelled: { label: "Dibatalkan", variant: "destructive" },
};

export function DocStatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, variant: "outline" as const };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
