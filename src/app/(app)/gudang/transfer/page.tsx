import Link from "next/link";
import { and, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db } from "@/db";
import { stockDocs } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
import { DocStatusBadge } from "@/components/shared/doc-status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SearchFilterBar } from "@/components/shared/search-filter-bar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const dynamic = "force-dynamic";

export default async function TransferListPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const { user, allowed } = await checkPagePermission("stock.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const status = sp.status ?? "all";
  const canWrite = hasPermission(user.roles, "stock.write");

  const conditions: SQL[] = [eq(stockDocs.type, "TRANSFER")];
  if (q) {
    conditions.push(
      or(ilike(stockDocs.number, `%${q}%`), ilike(stockDocs.note, `%${q}%`))!
    );
  }
  if (["draft", "posted", "cancelled"].includes(status)) {
    conditions.push(eq(stockDocs.status, status));
  }

  const docs = await db.query.stockDocs.findMany({
    where: and(...conditions),
    with: {
      warehouse: { columns: { name: true } },
      toWarehouse: { columns: { name: true } },
      lines: { columns: { id: true } },
    },
    orderBy: [desc(stockDocs.date), desc(stockDocs.createdAt)],
  });

  function filterLink(nextStatus: string) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (nextStatus !== "all") p.set("status", nextStatus);
    const qs = p.toString();
    return qs ? `?${qs}` : "/gudang/transfer";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transfer Antar Gudang"
        description="Pindahkan stok barang antar gudang secara atomik (S-3)."
        actions={
          canWrite ? (
            <Button asChild>
              <Link href="/gudang/transfer/baru">
                <Plus className="h-4 w-4" />
                Buat Transfer
              </Link>
            </Button>
          ) : undefined
        }
      />

      <SearchFilterBar
        placeholder="Cari nomor TR atau catatan..."
        extraFilters={
          <div className="flex flex-wrap gap-1.5">
            {[
              { key: "all", label: "Semua" },
              { key: "draft", label: "Draft" },
              { key: "posted", label: "Posted" },
              { key: "cancelled", label: "Dibatalkan" },
            ].map((tab) => (
              <Button
                key={tab.key}
                asChild
                size="sm"
                variant={status === tab.key ? "default" : "outline"}
              >
                <Link href={filterLink(tab.key)}>{tab.label}</Link>
              </Button>
            ))}
          </div>
        }
      />

      {docs.length === 0 ? (
        <EmptyState
          title="Belum ada dokumen transfer"
          description="Buat dokumen transfer untuk memindahkan stok dari satu gudang ke gudang lain."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No. Dokumen</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Gudang Asal</TableHead>
                  <TableHead>Gudang Tujuan</TableHead>
                  <TableHead className="text-right">Baris</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {docs.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell className="font-mono text-xs font-semibold">
                      <Link
                        href={`/gudang/transfer/${doc.id}`}
                        className="text-primary hover:underline"
                      >
                        {doc.number ?? "(Draft)"}
                      </Link>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {formatDate(doc.date)}
                    </TableCell>
                    <TableCell>{doc.warehouse?.name ?? "-"}</TableCell>
                    <TableCell>{doc.toWarehouse?.name ?? "-"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {doc.lines.length}
                    </TableCell>
                    <TableCell>
                      <DocStatusBadge status={doc.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/gudang/transfer/${doc.id}`}>Buka</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
