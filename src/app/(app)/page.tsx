import Link from "next/link";
import { and, asc, count, desc, eq, gte, inArray, lt, lte, notInArray, sql } from "drizzle-orm";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  BarChart3,
  Boxes,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileCheck2,
  FileClock,
  FileSpreadsheet,
  FileText,
  History,
  Package,
  PackageCheck,
  PackagePlus,
  Percent,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Warehouse,
} from "lucide-react";
import { db } from "@/db";
import {
  auditLogs,
  companySettings,
  customers,
  deliveryOrderLines,
  deliveryOrders,
  invoiceLines,
  invoices,
  items,
  purchaseOrders,
  stockBalances,
  suppliers,
  users,
  warehouses,
} from "@/db/schema";
import { requirePageAuth } from "@/lib/auth-guard";
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatQty,
  formatRupiah,
  getJakartaDateParts,
} from "@/lib/format";
import { hasPermission, ROLE_LABELS } from "@/lib/rbac";
import { queryLowStockSummary } from "@/lib/stock-queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DoStatusBadge } from "@/components/shared/do-status-badge";
import { InvoiceStatusBadge } from "@/components/shared/invoice-status-badge";
import { PageHeader } from "@/components/shared/page-header";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requirePageAuth();

  const canReadCustomers = hasPermission(user.roles, "master.customers.read");
  const canReadSuppliers = hasPermission(user.roles, "master.suppliers.read");
  const canReadUsers = hasPermission(user.roles, "settings.users.read");
  const canReadAudit = hasPermission(user.roles, "settings.audit.read");
  const canReadTax = hasPermission(user.roles, "settings.tax.read");
  const canReadStock = hasPermission(user.roles, "stock.read");
  const canReadPo = hasPermission(user.roles, "po.read");
  const canApprovePo = hasPermission(user.roles, "po.approve");
  const canReadDo = hasPermission(user.roles, "do.read");
  const canReadInvoice = hasPermission(user.roles, "invoice.read");
  const canReadPayment = hasPermission(user.roles, "payment.read");
  const canReportSales = hasPermission(user.roles, "report.sales");
  const canReportPurchasing = hasPermission(user.roles, "report.purchasing");
  const canReportAr = hasPermission(user.roles, "report.ar");
  const canReportTax = hasPermission(user.roles, "report.tax");

  const todayParts = getJakartaDateParts();
  const todayIso = todayParts.isoDate;
  const monthStartIso = `${todayParts.year}-${String(todayParts.month).padStart(2, "0")}-01`;

  const billedDoIdsRows = canReadDo
    ? await db
        .selectDistinct({ doId: deliveryOrderLines.doId })
        .from(invoiceLines)
        .innerJoin(
          deliveryOrderLines,
          eq(invoiceLines.doLineId, deliveryOrderLines.id)
        )
        .where(eq(invoiceLines.isActive, true))
    : [];
  const billedDoIds = billedDoIdsRows.map((r) => r.doId);
  const unbilledDoCondition =
    billedDoIds.length > 0
      ? and(
          inArray(deliveryOrders.status, ["posted", "delivered"]),
          notInArray(deliveryOrders.id, billedDoIds)
        )
      : inArray(deliveryOrders.status, ["posted", "delivered"]);

  const [
    [itemCountRow],
    [warehouseCountRow],
    customerCountRow,
    supplierCountRow,
    userCountRow,
    settings,
    recentLogs,
    topBalances,
    lowStockSummary,
    pendingApprovalPos,
    latePos,
    unbilledDoCountRow,
    unbilledDos,
    overdueSummaryRow,
    overdueInvoices,
    monthlySalesRow,
  ] = await Promise.all([
    db.select({ total: count() }).from(items).where(eq(items.active, true)),
    db.select({ total: count() }).from(warehouses).where(eq(warehouses.active, true)),
    canReadCustomers
      ? db
          .select({ total: count() })
          .from(customers)
          .where(eq(customers.active, true))
          .then((r) => r[0])
      : Promise.resolve(null),
    canReadSuppliers
      ? db
          .select({ total: count() })
          .from(suppliers)
          .where(eq(suppliers.active, true))
          .then((r) => r[0])
      : Promise.resolve(null),
    canReadUsers
      ? db
          .select({ total: count() })
          .from(users)
          .where(eq(users.active, true))
          .then((r) => r[0])
      : Promise.resolve(null),
    db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }),
    canReadAudit
      ? db.query.auditLogs.findMany({
          orderBy: [desc(auditLogs.createdAt)],
          limit: 6,
          with: { user: { columns: { name: true } } },
        })
      : Promise.resolve([]),
    db
      .select({
        itemId: stockBalances.itemId,
        sku: items.sku,
        itemName: items.name,
        baseUnit: items.baseUnit,
        warehouseName: warehouses.name,
        qty: stockBalances.qty,
      })
      .from(stockBalances)
      .innerJoin(items, eq(stockBalances.itemId, items.id))
      .innerJoin(warehouses, eq(stockBalances.warehouseId, warehouses.id))
      .limit(8),
    canReadStock ? queryLowStockSummary(5) : Promise.resolve(null),
    canApprovePo
      ? db.query.purchaseOrders.findMany({
          where: eq(purchaseOrders.status, "pending_approval"),
          with: {
            supplier: { columns: { name: true } },
            createdByUser: { columns: { name: true } },
          },
          orderBy: [desc(purchaseOrders.submittedAt)],
          limit: 5,
        })
      : Promise.resolve([]),
    canReadPo
      ? db.query.purchaseOrders.findMany({
          where: and(
            inArray(purchaseOrders.status, ["open", "partial"]),
            lt(purchaseOrders.expectedDate, todayIso)
          ),
          with: { supplier: { columns: { name: true } } },
          orderBy: [asc(purchaseOrders.expectedDate)],
          limit: 5,
        })
      : Promise.resolve([]),
    canReadDo
      ? db
          .select({ total: count() })
          .from(deliveryOrders)
          .where(unbilledDoCondition)
          .then((r) => r[0])
      : Promise.resolve(null),
    canReadDo
      ? db.query.deliveryOrders.findMany({
          where: unbilledDoCondition,
          with: { customer: { columns: { name: true } } },
          orderBy: [desc(deliveryOrders.date), desc(deliveryOrders.createdAt)],
          limit: 5,
        })
      : Promise.resolve([]),
    canReadInvoice
      ? db
          .select({
            totalCount: count(),
            totalRemaining: sql<string>`COALESCE(SUM(${invoices.total} - ${invoices.paidAmount}), 0)::text`,
          })
          .from(invoices)
          .where(
            and(
              inArray(invoices.status, ["unpaid", "partial"]),
              lt(invoices.dueDate, todayIso)
            )
          )
          .then((r) => r[0])
      : Promise.resolve(null),
    canReadInvoice
      ? db.query.invoices.findMany({
          where: and(
            inArray(invoices.status, ["unpaid", "partial"]),
            lt(invoices.dueDate, todayIso)
          ),
          with: { customer: { columns: { name: true } } },
          orderBy: [asc(invoices.dueDate)],
          limit: 5,
        })
      : Promise.resolve([]),
    canReadInvoice
      ? db
          .select({
            totalAmount: sql<string>`COALESCE(SUM(${invoices.total}), 0)::text`,
            totalCount: count(),
          })
          .from(invoices)
          .where(
            and(
              inArray(invoices.status, ["unpaid", "partial", "paid"]),
              gte(invoices.date, monthStartIso),
              lte(invoices.date, todayIso)
            )
          )
          .then((r) => r[0])
      : Promise.resolve(null),
  ]);

  const quickLinks = [
    canReadDo && {
      label: "Surat Jalan (SJ)",
      href: "/penjualan/surat-jalan",
      icon: FileText,
    },
    canReadInvoice && {
      label: "Invoice Penjualan",
      href: "/penjualan/invoice",
      icon: Receipt,
    },
    canReadPayment && {
      label: "Pembayaran & Kuitansi",
      href: "/penjualan/pembayaran",
      icon: Banknote,
    },
    canReadPo && {
      label: "Purchase Order (PO)",
      href: "/pembelian/po",
      icon: ShoppingCart,
    },
    canApprovePo && {
      label: "Menunggu Persetujuan PO",
      href: "/pembelian/persetujuan",
      icon: FileCheck2,
    },
    canReadStock && {
      label: "Penerimaan Barang (GR)",
      href: "/pembelian/penerimaan",
      icon: PackageCheck,
    },
    canReadStock && {
      label: "Stok Saat Ini",
      href: "/gudang/stok",
      icon: Boxes,
    },
    canReadStock && {
      label: "Barang Masuk (Tanpa PO)",
      href: "/gudang/barang-masuk",
      icon: PackagePlus,
    },
    canReadStock && {
      label: "Transfer Antar Gudang",
      href: "/gudang/transfer",
      icon: ArrowLeftRight,
    },
    canReadStock && {
      label: "Stock Opname",
      href: "/gudang/opname",
      icon: ClipboardCheck,
    },
    canReadStock && {
      label: "Kartu Stok",
      href: "/gudang/kartu-stok",
      icon: History,
    },
    hasPermission(user.roles, "master.items.read") && {
      label: "Data Barang & Satuan",
      href: "/master/barang",
      icon: Package,
    },
    hasPermission(user.roles, "master.warehouses.read") && {
      label: "Data Gudang",
      href: "/master/gudang",
      icon: Warehouse,
    },
    canReadCustomers && {
      label: "Pelanggan & Harga Khusus",
      href: "/master/pelanggan",
      icon: UserCheck,
    },
    canReadSuppliers && {
      label: "Data Pemasok",
      href: "/master/pemasok",
      icon: Truck,
    },
    (hasPermission(user.roles, "master.import_csv") ||
      hasPermission(user.roles, "master.customer_prices.write")) && {
      label: "Impor Data CSV",
      href: "/master/impor",
      icon: FileSpreadsheet,
    },
    hasPermission(user.roles, "settings.company.read") && {
      label: "Pengaturan Perusahaan",
      href: "/pengaturan/perusahaan",
      icon: Building2,
    },
    canReadTax && {
      label: "Pengaturan Pajak (PPN)",
      href: "/pengaturan/pajak",
      icon: Percent,
    },
    canReadUsers && {
      label: "Pengguna & Peran",
      href: "/pengaturan/pengguna",
      icon: Users,
    },
    canReportSales && {
      label: "Laporan Penjualan",
      href: "/laporan/penjualan",
      icon: BarChart3,
    },
    canReportAr && {
      label: "Laporan Piutang & Umur",
      href: "/laporan/piutang",
      icon: Wallet,
    },
    (canReportSales || canReportAr) && {
      label: "Laporan SJ Belum Ditagih",
      href: "/laporan/sj-belum-ditagih",
      icon: FileClock,
    },
    canReportPurchasing && {
      label: "Laporan Pembelian & PO",
      href: "/laporan/pembelian",
      icon: ShoppingBag,
    },
    canReportTax && {
      label: "Rekap PPN Keluaran",
      href: "/laporan/rekap-ppn",
      icon: FileSpreadsheet,
    },
  ].filter(Boolean) as Array<{
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Selamat datang, ${user.name}`}
        description={`Peran aktif: ${user.roles.map((r) => ROLE_LABELS[r]).join(", ") || "-"}`}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Barang Aktif</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(itemCountRow?.total ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Master SKU & multi-satuan
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Gudang Aktif</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(warehouseCountRow?.total ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Lokasi penyimpanan terdaftar
          </CardContent>
        </Card>

        {canApprovePo ? (
          <Link href="/pembelian/persetujuan" className="block">
            <Card className="h-full transition-colors hover:border-blue-300">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>PO Menunggu Persetujuan</span>
                  <FileCheck2 className="h-4 w-4 text-primary" />
                </CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {formatNumber(pendingApprovalPos.length)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Klik untuk meninjau & menyetujui PO
              </CardContent>
            </Card>
          </Link>
        ) : null}

        {canReadPo ? (
          <Link href="/pembelian/po?status=open" className="block">
            <Card className="h-full transition-colors hover:border-amber-300">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>PO Terlambat Datang</span>
                  <Clock className="h-4 w-4 text-amber-600" />
                </CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {formatNumber(latePos.length)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Melewati perkiraan tanggal datang
              </CardContent>
            </Card>
          </Link>
        ) : null}

        {canReadDo ? (
          <Link href="/penjualan/surat-jalan?unbilled=1" className="block">
            <Card className="h-full transition-colors hover:border-blue-300">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>SJ Belum Ditagih</span>
                  <FileText className="h-4 w-4 text-primary" />
                </CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {formatNumber(unbilledDoCountRow?.total ?? 0)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Klik untuk melihat pengiriman menunggu invoice
              </CardContent>
            </Card>
          </Link>
        ) : null}

        {canReadInvoice && overdueSummaryRow ? (
          <Link href="/penjualan/invoice?status=overdue" className="block">
            <Card className="h-full transition-colors hover:border-red-300">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Piutang Jatuh Tempo</span>
                  <Receipt className="h-4 w-4 text-red-600" />
                </CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {formatNumber(overdueSummaryRow.totalCount)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground tabular-nums">
                Sisa {formatRupiah(Number(overdueSummaryRow.totalRemaining || 0))}
              </CardContent>
            </Card>
          </Link>
        ) : null}

        {canReadInvoice && monthlySalesRow ? (
          <Link href="/penjualan/invoice" className="block">
            <Card className="h-full transition-colors hover:border-emerald-300">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Penjualan Bulan Ini</span>
                  <Banknote className="h-4 w-4 text-emerald-600" />
                </CardDescription>
                <CardTitle className="text-xl tabular-nums">
                  {formatRupiah(Number(monthlySalesRow.totalAmount || 0))}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground tabular-nums">
                Dari {formatNumber(monthlySalesRow.totalCount)} invoice terbit bulan ini
              </CardContent>
            </Card>
          </Link>
        ) : null}

        {canReadStock && lowStockSummary ? (
          <Link href="/gudang/stok?belowMin=1" className="block">
            <Card className="h-full transition-colors hover:border-amber-300">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Stok Di Bawah Minimum</span>
                  {lowStockSummary.belowMinCount > 0 ? (
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                  ) : null}
                </CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {formatNumber(lowStockSummary.belowMinCount)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Klik untuk melihat daftar item perlu restock
              </CardContent>
            </Card>
          </Link>
        ) : null}

        {canReadCustomers ? (
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Pelanggan Aktif</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {formatNumber(customerCountRow?.total ?? 0)}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Termasuk profil & harga khusus
            </CardContent>
          </Card>
        ) : null}

        {canReadSuppliers ? (
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Pemasok Aktif</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {formatNumber(supplierCountRow?.total ?? 0)}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Vendor pengadaan barang
            </CardContent>
          </Card>
        ) : null}

        {canReadUsers ? (
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Pengguna Aktif</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {formatNumber(userCountRow?.total ?? 0)}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Akun dengan akses sistem
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Status PPN Perusahaan</CardDescription>
            <CardTitle className="text-lg">
              {settings?.taxEnabled ? (
                <Badge variant="success">PPN Aktif</Badge>
              ) : (
                <Badge variant="secondary">PPN Nonaktif</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {settings?.taxEnabled
              ? `Tarif ${settings.taxRate}% · DPP ${settings.dppNum}/${settings.dppDen} · ${
                  settings.priceIncludesTax ? "Termasuk PPN" : "Belum Termasuk PPN"
                }`
              : "Invoice & PO terbit tanpa PPN"}
          </CardContent>
        </Card>
      </div>

      {canApprovePo && pendingApprovalPos.length > 0 ? (
        <Card className="border-amber-200 bg-amber-50/40">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-amber-700" />
                Purchase Order Menunggu Persetujuan Anda
              </CardTitle>
              <CardDescription>
                Tinjau pengajuan PO sebelum dikirim ke pemasok.
              </CardDescription>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/pembelian/persetujuan">Buka Antrean</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingApprovalPos.map((po) => (
              <div
                key={po.id}
                className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-2 text-sm"
              >
                <div>
                  <span className="font-medium">{po.supplier.name}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    Diajukan oleh {po.createdByUser?.name ?? "Staf"} ·{" "}
                    {formatDate(po.date)}
                  </span>
                </div>
                <Button asChild size="sm" variant="ghost">
                  <Link href={`/pembelian/po/${po.id}`}>Tinjau</Link>
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {canReadDo && unbilledDos.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                Surat Jalan Belum Ditagih
              </CardTitle>
              <CardDescription>
                Surat Jalan yang sudah diposting/terkirim dan belum dibuatkan invoice.
              </CardDescription>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/penjualan/surat-jalan?unbilled=1">Lihat Semua</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {unbilledDos.map((sj) => (
              <div
                key={sj.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <Link
                    href={`/penjualan/surat-jalan/${sj.id}`}
                    className="font-mono text-xs font-semibold text-primary hover:underline"
                  >
                    {sj.number}
                  </Link>
                  <span className="ml-2 font-medium">{sj.customer.name}</span>
                  <span className="ml-2 text-xs text-muted-foreground tabular-nums">
                    {formatDate(sj.date)}
                  </span>
                </div>
                <DoStatusBadge status={sj.status} />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {canReadInvoice && overdueInvoices.length > 0 ? (
        <Card className="border-red-200 bg-red-50/40">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-red-600" />
                Piutang Jatuh Tempo
              </CardTitle>
              <CardDescription>
                Invoice melewati tanggal jatuh tempo yang masih memiliki sisa tagihan.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              {canReportAr ? (
                <Button asChild size="sm" variant="outline">
                  <Link href="/laporan/piutang">Umur Piutang</Link>
                </Button>
              ) : null}
              <Button asChild size="sm" variant="outline">
                <Link href="/penjualan/invoice?status=overdue">Lihat Semua</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {overdueInvoices.map((inv) => {
              const rem = inv.total - inv.paidAmount;
              return (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/penjualan/invoice/${inv.id}`}
                      className="font-mono text-xs font-semibold text-primary hover:underline"
                    >
                      {inv.number}
                    </Link>
                    <span className="ml-2 font-medium">{inv.customer.name}</span>
                    <span className="ml-2 text-xs text-red-600 tabular-nums">
                      Jatuh tempo {formatDate(inv.dueDate)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="font-semibold text-sm">{formatRupiah(rem)}</span>
                    <InvoiceStatusBadge
                      status={inv.status}
                      dueDate={inv.dueDate}
                      todayIso={todayIso}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Akses Cepat</CardTitle>
            <CardDescription>
              Menu yang tersedia sesuai peran akun Anda.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {quickLinks.map((link) => {
              const Icon = link.icon;
              return (
                <Button
                  key={link.href}
                  asChild
                  variant="outline"
                  className="justify-between h-auto py-3 px-3.5"
                >
                  <Link href={link.href}>
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-primary" />
                      <span className="text-sm font-medium">{link.label}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                </Button>
              );
            })}
          </CardContent>
        </Card>

        {canReadPo && latePos.length > 0 ? (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-amber-600" />
                  PO Terlambat Datang
                </CardTitle>
                <CardDescription>
                  PO terbuka yang melewati perkiraan tanggal datang.
                </CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/pembelian/po">Semua PO</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {latePos.map((po) => (
                <div
                  key={po.id}
                  className="flex items-center justify-between border-b border-border pb-2 last:border-0 last:pb-0 text-sm"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/pembelian/po/${po.id}`}
                      className="font-mono text-xs font-semibold text-primary hover:underline"
                    >
                      {po.number}
                    </Link>
                    <div className="text-xs text-muted-foreground truncate">
                      {po.supplier.name}
                    </div>
                  </div>
                  <Badge variant="warning" className="tabular-nums shrink-0">
                    Est. {formatDate(po.expectedDate)}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : canReadStock && lowStockSummary && lowStockSummary.lowItems.length > 0 ? (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Peringatan Stok Minimum
                </CardTitle>
                <CardDescription>
                  Barang dengan saldo di bawah batas minimum gudang.
                </CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/gudang/stok?belowMin=1">Lihat Semua</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {lowStockSummary.lowItems.map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between border-b border-border pb-2 last:border-0 last:pb-0 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">
                      {row.sku} · {row.itemName}
                    </div>
                    <div className="text-xs text-muted-foreground">{row.warehouseName}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <Badge variant="warning" className="tabular-nums">
                      {formatQty(row.qty)} / min {formatQty(row.minStock)} {row.baseUnit}
                    </Badge>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : canReadAudit ? (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-primary" />
                  Aktivitas Audit Terbaru
                </CardTitle>
                <CardDescription>Perubahan terakhir pada data & dokumen.</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/pengaturan/audit-log">Lihat Semua</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {recentLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground">Belum ada aktivitas tercatat.</p>
              ) : (
                <div className="space-y-3">
                  {recentLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-start justify-between gap-3 border-b border-border pb-2.5 last:border-0 last:pb-0 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-foreground">
                          {log.action}{" "}
                          <span className="text-muted-foreground font-normal">
                            ({log.entity})
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Oleh {log.user?.name ?? "Sistem"}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Ringkasan Saldo Stok Gudang</CardTitle>
              <CardDescription>
                Saldo barang terbaru per gudang.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {topBalances.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Belum ada saldo stok tercatat.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {topBalances.map((row) => (
                    <div
                      key={`${row.itemId}-${row.warehouseName}`}
                      className="flex items-center justify-between border-b border-border pb-2 last:border-0 last:pb-0 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">
                          {row.sku} · {row.itemName}
                        </div>
                        <div className="text-xs text-muted-foreground">{row.warehouseName}</div>
                      </div>
                      <Badge variant="outline" className="tabular-nums shrink-0">
                        {formatQty(row.qty)} {row.baseUnit}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {canReadAudit && topBalances.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Ringkasan Saldo Stok</CardTitle>
              <CardDescription>
                Ditampilkan dalam satuan dasar masing-masing barang.
              </CardDescription>
            </div>
            {canReadStock ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/gudang/stok">Buka Stok Saat Ini</Link>
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {topBalances.map((row) => (
              <div
                key={`${row.itemId}-${row.warehouseName}`}
                className="rounded-md border border-border p-3 text-sm"
              >
                <div className="font-semibold text-foreground truncate">{row.sku}</div>
                <div className="text-xs text-muted-foreground truncate">{row.itemName}</div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">{row.warehouseName}</span>
                  <span className="font-semibold tabular-nums">
                    {formatQty(row.qty)} {row.baseUnit}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
