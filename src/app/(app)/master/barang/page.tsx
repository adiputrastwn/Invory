import Link from "next/link";
import { and, asc, eq, ilike, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { items } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { formatQty, formatRupiah } from "@/lib/format";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SearchFilterBar } from "@/components/shared/search-filter-bar";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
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
import { CreateItemDialog } from "./create-item-dialog";

export const dynamic = "force-dynamic";

export default async function ItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; status?: string }>;
}) {
  const { user, allowed } = await checkPagePermission("master.items.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const category = sp.category?.trim() ?? "";
  const status = sp.status ?? "all";
  const canWrite = hasPermission(user.roles, "master.items.write");

  const conditions: SQL[] = [];
  if (q) {
    conditions.push(or(ilike(items.sku, `%${q}%`), ilike(items.name, `%${q}%`))!);
  }
  if (category) {
    conditions.push(eq(items.category, category));
  }
  if (status === "active") conditions.push(eq(items.active, true));
  if (status === "inactive") conditions.push(eq(items.active, false));

  const [rows, allCategories] = await Promise.all([
    db.query.items.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      with: { units: true },
      orderBy: [asc(items.sku)],
    }),
    db
      .selectDistinct({ category: items.category })
      .from(items)
      .orderBy(asc(items.category)),
  ]);

  const categories = allCategories.map((c) => c.category).filter(Boolean);

  function filterLink(nextStatus: string, nextCategory = category) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (nextCategory) p.set("category", nextCategory);
    if (nextStatus !== "all") p.set("status", nextStatus);
    const qs = p.toString();
    return qs ? `?${qs}` : "/master/barang";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Master Barang & Multi-Satuan"
        description="Kelola SKU, kategori, satuan dasar, konversi satuan, harga default, dan status PPN barang."
        actions={canWrite ? <CreateItemDialog /> : undefined}
      />

      <SearchFilterBar
        placeholder="Cari SKU atau nama barang..."
        extraFilters={
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: "all", label: "Semua" },
              { key: "active", label: "Aktif" },
              { key: "inactive", label: "Nonaktif" },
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
            {categories.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1 ml-1">
                {category ? (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={filterLink(status, "")}>Kategori: {category} ×</Link>
                  </Button>
                ) : (
                  categories.slice(0, 4).map((cat) => (
                    <Button key={cat} asChild size="sm" variant="ghost">
                      <Link href={filterLink(status, cat)}>{cat}</Link>
                    </Button>
                  ))
                )}
              </div>
            ) : null}
          </div>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada data barang"
          description="Tambahkan barang baru secara manual atau gunakan fitur Impor CSV."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Nama Barang</TableHead>
                  <TableHead>Kategori</TableHead>
                  <TableHead>Satuan</TableHead>
                  <TableHead className="text-right">Harga Jual (Dasar)</TableHead>
                  <TableHead className="text-right">Stok Min.</TableHead>
                  <TableHead>PPN</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((item) => {
                  const baseUnitRow =
                    item.units.find((u) => u.isBase) ??
                    item.units.find((u) => u.unit === item.baseUnit);

                  return (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-xs font-semibold">
                        <Link
                          href={`/master/barang/${item.id}`}
                          className="text-primary hover:underline"
                        >
                          {item.sku}
                        </Link>
                      </TableCell>
                      <TableCell className="font-medium">{item.name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {item.category || "-"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium">{item.baseUnit}</span>
                          <Badge variant="secondary" className="text-[11px]">
                            {item.units.length} satuan
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatRupiah(baseUnitRow?.sellPrice ?? 0)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatQty(item.minStock)} {item.baseUnit}
                      </TableCell>
                      <TableCell>
                        <Badge variant={item.taxable ? "default" : "outline"}>
                          {item.taxable ? "Kena PPN" : "Bebas PPN"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <StatusBadge active={item.active} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/master/barang/${item.id}`}>Buka</Link>
                        </Button>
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
