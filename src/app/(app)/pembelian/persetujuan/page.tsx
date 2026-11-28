import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { purchaseOrders } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate, formatDateTime, formatRupiah } from "@/lib/format";
import { AccessDenied } from "@/components/shared/access-denied";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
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
import { ApprovalActionsClient } from "./approval-actions-client";

export const dynamic = "force-dynamic";

export default async function PoApprovalsPage() {
  const { user, allowed } = await checkPagePermission("po.approve");
  if (!allowed) {
    return <AccessDenied />;
  }

  const pending = await db.query.purchaseOrders.findMany({
    where: eq(purchaseOrders.status, "pending_approval"),
    with: {
      supplier: { columns: { name: true } },
      warehouse: { columns: { name: true } },
      createdByUser: { columns: { name: true } },
      lines: { columns: { id: true } },
    },
    orderBy: [desc(purchaseOrders.submittedAt), desc(purchaseOrders.createdAt)],
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="PO Menunggu Persetujuan"
        description="Setujui atau tolak Purchase Order yang diajukan staf pembelian sebelum dikirim ke pemasok (PO-3, AB-13, AB-14)."
      />

      {pending.length === 0 ? (
        <EmptyState
          title="Tidak ada PO yang menunggu persetujuan"
          description="Semua pengajuan Purchase Order sudah diproses."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tanggal PO</TableHead>
                  <TableHead>Pemasok</TableHead>
                  <TableHead>Gudang Tujuan</TableHead>
                  <TableHead>Diajukan Oleh</TableHead>
                  <TableHead className="text-right">Baris</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Aksi Persetujuan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pending.map((po) => (
                  <TableRow key={po.id}>
                    <TableCell className="tabular-nums">
                      <div>{formatDate(po.date)}</div>
                      {po.submittedAt ? (
                        <div className="text-[11px] text-muted-foreground">
                          Diajukan: {formatDateTime(po.submittedAt)}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/pembelian/po/${po.id}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {po.supplier.name}
                      </Link>
                    </TableCell>
                    <TableCell>{po.warehouse.name}</TableCell>
                    <TableCell>{po.createdByUser?.name ?? "-"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {po.lines.length}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">
                      {formatRupiah(po.total)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/pembelian/po/${po.id}`}>Detail</Link>
                        </Button>
                        <ApprovalActionsClient
                          poId={po.id}
                          version={po.version}
                          isSelfCreated={po.createdBy === user.id}
                        />
                      </div>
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
