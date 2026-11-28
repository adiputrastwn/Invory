import Link from "next/link";
import { and, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { Plus, Printer } from "lucide-react";
import { db } from "@/db";
import { purchaseOrders, suppliers } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatDate, formatQty, formatRupiah } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { fromScaledInt, toScaledInt } from "@/lib/units";
import { AccessDenied } from "@/components/shared/access-denied";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PoStatusBadge } from "@/components/shared/po-status-badge";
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

export default async function PurchaseOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const { user, allowed } = await checkPagePermission("po.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const status = sp.status ?? "all";
  const canWrite = hasPermission(user.roles, "po.write");

  const conditions: SQL[] = [];
  if (
    [
      "draft",
      "pending_approval",
      "open",
      "partial",
      "received",
      "closed",
      "cancelled",
    ].includes(status)
  ) {
    conditions.push(eq(purchaseOrders.status, status));
  }

  if (q) {
    const matchingSuppliers = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(or(ilike(suppliers.name, `%${q}%`), ilike(suppliers.code, `%${q}%`)));
    const supIds = matchingSuppliers.map((s) => s.id);
    if (supIds.length > 0) {
      conditions.push(
        or(
          ilike(purchaseOrders.number, `%${q}%`),
          inArray(purchaseOrders.supplierId, supIds)
        )!
      );
    } else {
      conditions.push(ilike(purchaseOrders.number, `%${q}%`));
    }
  }

  const rows = await db.query.purchaseOrders.findMany({
    where: conditions.length > 0 ? and(...conditions) : undefined,
    with: {
      supplier: { columns: { code: true, name: true } },
      warehouse: { columns: { name: true } },
      lines: {
        columns: { baseQty: true, receivedBaseQty: true },
      },
    },
    orderBy: [desc(purchaseOrders.date), desc(purchaseOrders.createdAt)],
  });

  function filterLink(nextStatus: string) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (nextStatus !== "all") p.set("status", nextStatus);
    const qs = p.toString();
    return qs ? `?${qs}` : "/pembelian/po";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Order (PO)"
        description="Buat pengajuan pembelian ke pemasok, pantau persetujuan, dan sisa penerimaan barang (PO-1–PO-7)."
        actions={
          canWrite ? (
            <Button asChild>
              <Link href="/pembelian/po/baru">
                <Plus className="h-4 w-4" />
                Buat PO Baru
              </Link>
            </Button>
          ) : undefined
        }
      />

      <SearchFilterBar
        placeholder="Cari nomor PO atau nama pemasok..."
        extraFilters={
          <div className="flex flex-wrap gap-1.5">
            {[
              { key: "all", label: "Semua" },
              { key: "draft", label: "Draft" },
              { key: "pending_approval", label: "Menunggu Persetujuan" },
              { key: "open", label: "Open" },
              { key: "partial", label: "Sebagian" },
              { key: "received", label: "Diterima" },
              { key: "closed", label: "Ditutup" },
              { key: "cancelled", label: "Batal" },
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

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada Purchase Order"
          description="Buat Purchase Order baru untuk mulai memesan barang ke pemasok."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No. PO</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Pemasok</TableHead>
                  <TableHead>Gudang Tujuan</TableHead>
                  <TableHead className="text-right">Diterima / Dipesan</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((po) => {
                  const orderedSum = po.lines.reduce(
                    (acc, l) => acc + toScaledInt(l.baseQty),
                    0n
                  );
                  const receivedSum = po.lines.reduce(
                    (acc, l) => acc + toScaledInt(l.receivedBaseQty),
                    0n
                  );
                  const remSum = orderedSum - receivedSum;

                  return (
                    <TableRow key={po.id}>
                      <TableCell className="font-mono text-xs font-semibold">
                        <Link
                          href={`/pembelian/po/${po.id}`}
                          className="text-primary hover:underline"
                        >
                          {po.number ?? "(Draft)"}
                        </Link>
                      </TableCell>
                      <TableCell className="tabular-nums">
                        <div>{formatDate(po.date)}</div>
                        {po.expectedDate ? (
                          <div className="text-[11px] text-muted-foreground">
                            Est: {formatDate(po.expectedDate)}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{po.supplier.name}</div>
                        <div className="text-xs text-muted-foreground font-mono">
                          {po.supplier.code}
                        </div>
                      </TableCell>
                      <TableCell>{po.warehouse.name}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        <div>
                          {formatQty(fromScaledInt(receivedSum))} /{" "}
                          {formatQty(fromScaledInt(orderedSum))}
                        </div>
                        <div className="text-muted-foreground">
                          Sisa: {formatQty(fromScaledInt(remSum))}
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">
                        {formatRupiah(po.total)}
                      </TableCell>
                      <TableCell>
                        <PoStatusBadge status={po.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/pembelian/po/${po.id}`}>Buka</Link>
                          </Button>
                          <Button asChild variant="ghost" size="icon" title="Cetak PDF PO">
                            <Link href={`/pembelian/po/${po.id}/cetak`}>
                              <Printer className="h-4 w-4" />
                            </Link>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
