"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  CheckCheck,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FileClock,
  FileSpreadsheet,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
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
  X,
} from "lucide-react";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/actions/notifications";
import { signOut } from "@/lib/auth-client";
import { formatDateTime } from "@/lib/format";
import { hasAnyPermission, ROLE_LABELS, type Permission, type Role } from "@/lib/rbac";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type NavItem = {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  anyOf?: readonly Permission[];
  badgeKey?: "pendingApproval";
};

type NavGroup = {
  title: string;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Utama",
    items: [
      {
        label: "Dashboard",
        href: "/",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    title: "Master Data",
    items: [
      {
        label: "Barang",
        href: "/master/barang",
        icon: Package,
        anyOf: ["master.items.read"],
      },
      {
        label: "Gudang",
        href: "/master/gudang",
        icon: Warehouse,
        anyOf: ["master.warehouses.read"],
      },
      {
        label: "Pelanggan",
        href: "/master/pelanggan",
        icon: UserCheck,
        anyOf: ["master.customers.read"],
      },
      {
        label: "Pemasok",
        href: "/master/pemasok",
        icon: Truck,
        anyOf: ["master.suppliers.read"],
      },
      {
        label: "Impor CSV",
        href: "/master/impor",
        icon: FileSpreadsheet,
        anyOf: ["master.import_csv", "master.customer_prices.write"],
      },
    ],
  },
  {
    title: "Pembelian",
    items: [
      {
        label: "Purchase Order",
        href: "/pembelian/po",
        icon: ShoppingCart,
        anyOf: ["po.read"],
      },
      {
        label: "Menunggu Persetujuan",
        href: "/pembelian/persetujuan",
        icon: FileCheck2,
        anyOf: ["po.approve"],
        badgeKey: "pendingApproval",
      },
      {
        label: "Penerimaan Barang",
        href: "/pembelian/penerimaan",
        icon: PackageCheck,
        anyOf: ["stock.read"],
      },
    ],
  },
  {
    title: "Gudang",
    items: [
      {
        label: "Stok Saat Ini",
        href: "/gudang/stok",
        icon: Boxes,
        anyOf: ["stock.read"],
      },
      {
        label: "Barang Masuk",
        href: "/gudang/barang-masuk",
        icon: PackagePlus,
        anyOf: ["stock.read"],
      },
      {
        label: "Transfer Gudang",
        href: "/gudang/transfer",
        icon: ArrowLeftRight,
        anyOf: ["stock.read"],
      },
      {
        label: "Stock Opname",
        href: "/gudang/opname",
        icon: ClipboardCheck,
        anyOf: ["stock.read"],
      },
      {
        label: "Kartu Stok",
        href: "/gudang/kartu-stok",
        icon: History,
        anyOf: ["stock.read"],
      },
    ],
  },
  {
    title: "Penjualan",
    items: [
      {
        label: "Surat Jalan",
        href: "/penjualan/surat-jalan",
        icon: FileText,
        anyOf: ["do.read"],
      },
      {
        label: "Invoice",
        href: "/penjualan/invoice",
        icon: Receipt,
        anyOf: ["invoice.read"],
      },
      {
        label: "Pembayaran",
        href: "/penjualan/pembayaran",
        icon: Banknote,
        anyOf: ["payment.read"],
      },
    ],
  },
  {
    title: "Laporan",
    items: [
      {
        label: "Penjualan",
        href: "/laporan/penjualan",
        icon: BarChart3,
        anyOf: ["report.sales"],
      },
      {
        label: "Pembelian & PO",
        href: "/laporan/pembelian",
        icon: ShoppingBag,
        anyOf: ["report.purchasing"],
      },
      {
        label: "Piutang & Umur",
        href: "/laporan/piutang",
        icon: Wallet,
        anyOf: ["report.ar"],
      },
      {
        label: "SJ Belum Ditagih",
        href: "/laporan/sj-belum-ditagih",
        icon: FileClock,
        anyOf: ["report.sales", "report.ar"],
      },
      {
        label: "Rekap PPN",
        href: "/laporan/rekap-ppn",
        icon: FileSpreadsheet,
        anyOf: ["report.tax"],
      },
    ],
  },
  {
    title: "Pengaturan",
    items: [
      {
        label: "Perusahaan",
        href: "/pengaturan/perusahaan",
        icon: Building2,
        anyOf: ["settings.company.read"],
      },
      {
        label: "Pajak (PPN)",
        href: "/pengaturan/pajak",
        icon: Percent,
        anyOf: ["settings.tax.read"],
      },
      {
        label: "Pengguna",
        href: "/pengaturan/pengguna",
        icon: Users,
        anyOf: ["settings.users.read"],
      },
      {
        label: "Audit Log",
        href: "/pengaturan/audit-log",
        icon: ClipboardList,
        anyOf: ["settings.audit.read"],
      },
    ],
  },
];

export type NotificationItem = {
  id: string;
  message: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

type AppShellProps = {
  user: {
    id: string;
    name: string;
    email: string;
    roles: Role[];
  };
  company: {
    name: string;
    logo: string | null;
  };
  notifications: NotificationItem[];
  unreadCount: number;
  pendingApprovalCount: number;
  children: ReactNode;
};

export function AppShell({
  user,
  company,
  notifications,
  unreadCount,
  pendingApprovalCount,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => !item.anyOf || hasAnyPermission(user.roles, item.anyOf)
    ),
  })).filter((group) => group.items.length > 0);

  async function handleLogout() {
    await signOut();
    router.push("/login");
    router.refresh();
  }

  async function handleNotificationClick(n: NotificationItem) {
    if (!n.readAt) {
      await markNotificationReadAction(n.id);
    }
    if (n.link) {
      router.push(n.link);
    }
    router.refresh();
  }

  async function handleMarkAllRead() {
    await markAllNotificationsReadAction();
    router.refresh();
  }

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={company.logo || "/icon.svg"}
          alt={company.name}
          className="h-8 w-8 rounded-md object-contain bg-slate-50 border border-border p-0.5"
        />
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-foreground">Invory</div>
          <div className="truncate text-xs text-muted-foreground">{company.name}</div>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {visibleGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                const badgeCount =
                  item.badgeKey === "pendingApproval" ? pendingApprovalCount : 0;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-primary/10 text-primary"
                        : "text-slate-700 hover:bg-slate-100 hover:text-foreground"
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-primary" : "text-slate-500"
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {badgeCount > 0 ? (
                      <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                        {badgeCount}
                      </Badge>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-border p-3 text-xs text-muted-foreground">
        <div>Invory Mini-ERP · v1.0 (MVP)</div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-border bg-card lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-card shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3.5 rounded-md p-1 text-muted-foreground hover:bg-slate-100 cursor-pointer"
              aria-label="Tutup menu"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card/95 px-4 backdrop-blur-xs lg:px-6">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <span className="text-sm font-medium text-muted-foreground hidden sm:inline">
              {company.name}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden md:flex items-center gap-1">
              {user.roles.map((role) => (
                <Badge key={role} variant="outline" className="text-[11px]">
                  {ROLE_LABELS[role]}
                </Badge>
              ))}
            </div>

            {/* Notification Bell */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative"
                  aria-label="Notifikasi"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 ? (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  ) : null}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <div className="flex items-center justify-between px-2.5 py-1.5">
                  <span className="text-xs font-semibold text-foreground">
                    Notifikasi
                  </span>
                  {unreadCount > 0 ? (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline cursor-pointer"
                    >
                      <CheckCheck className="h-3 w-3" />
                      Tandai semua dibaca
                    </button>
                  ) : null}
                </div>
                <DropdownMenuSeparator />
                {notifications.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                    Belum ada notifikasi.
                  </div>
                ) : (
                  <div className="max-h-80 overflow-y-auto">
                    {notifications.map((n) => (
                      <DropdownMenuItem
                        key={n.id}
                        onClick={() => handleNotificationClick(n)}
                        className={cn(
                          "flex flex-col items-start gap-1 py-2",
                          !n.readAt ? "bg-blue-50/70" : ""
                        )}
                      >
                        <div className="flex items-start gap-2 w-full">
                          {!n.readAt ? (
                            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600" />
                          ) : null}
                          <span className="text-xs leading-snug text-foreground">
                            {n.message}
                          </span>
                        </div>
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          {formatDateTime(n.createdAt)}
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </div>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2">
                  <span className="max-w-[140px] truncate">{user.name}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <div className="text-sm font-medium text-foreground">{user.name}</div>
                  <div className="text-xs font-normal text-muted-foreground truncate">
                    {user.email}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1 md:hidden">
                    {user.roles.map((role) => (
                      <Badge key={role} variant="secondary" className="text-[10px]">
                        {ROLE_LABELS[role]}
                      </Badge>
                    ))}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="text-red-600 focus:text-red-700"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Keluar</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
