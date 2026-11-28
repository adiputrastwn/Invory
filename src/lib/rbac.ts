export const ROLES = [
  "admin",
  "purchasing",
  "sales",
  "warehouse",
  "finance",
  "owner",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  purchasing: "Pembelian",
  sales: "Penjualan",
  warehouse: "Gudang",
  finance: "Finance",
  owner: "Owner",
};

export const PERMISSIONS = [
  // Master data
  "master.items.read",
  "master.items.write",
  "master.warehouses.read",
  "master.warehouses.write",
  "master.suppliers.read",
  "master.suppliers.write",
  "master.customers.read",
  "master.customers.write",
  "master.customer_prices.read",
  "master.customer_prices.write",
  "master.import_csv",
  // Settings & System
  "settings.company.read",
  "settings.company.write",
  "settings.tax.read",
  "settings.tax.write",
  "settings.users.read",
  "settings.users.write",
  "settings.audit.read",
  // Future Phase 2-6 modules (aligned with PRD §2)
  "po.read",
  "po.write",
  "po.approve",
  "stock.read",
  "stock.write",
  "do.read",
  "do.write",
  "do.deliver",
  "invoice.read",
  "invoice.write",
  "invoice.cancel",
  "payment.read",
  "payment.write",
  "report.sales",
  "report.purchasing",
  "report.stock",
  "report.ar",
  "report.tax",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: PERMISSIONS,
  purchasing: [
    "master.items.read",
    "master.warehouses.read",
    "master.suppliers.read",
    "master.suppliers.write",
    "po.read",
    "po.write",
    "stock.read",
    "report.purchasing",
  ],
  sales: [
    "master.items.read",
    "master.warehouses.read",
    "master.customers.read",
    "master.customers.write",
    "master.customer_prices.read",
    "master.customer_prices.write",
    "stock.read",
    "do.read",
    "do.write",
    "invoice.read",
    "invoice.write",
    "report.sales",
  ],
  warehouse: [
    "master.items.read",
    "master.warehouses.read",
    "po.read",
    "stock.read",
    "stock.write",
    "do.read",
    "do.deliver",
    "report.stock",
  ],
  finance: [
    "master.items.read",
    "master.warehouses.read",
    "master.suppliers.read",
    "master.customers.read",
    "master.customer_prices.read",
    "settings.tax.read",
    "settings.tax.write",
    "po.read",
    "do.read",
    "invoice.read",
    "invoice.cancel",
    "payment.read",
    "payment.write",
    "report.sales",
    "report.ar",
    "report.tax",
  ],
  owner: [
    "master.items.read",
    "master.warehouses.read",
    "master.suppliers.read",
    "master.customers.read",
    "master.customer_prices.read",
    "settings.company.read",
    "settings.tax.read",
    "settings.users.read",
    "settings.audit.read",
    "po.read",
    "po.approve",
    "stock.read",
    "do.read",
    "invoice.read",
    "payment.read",
    "report.sales",
    "report.purchasing",
    "report.stock",
    "report.ar",
    "report.tax",
  ],
};

export function isValidRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

export function hasPermission(
  userRoles: readonly string[] | null | undefined,
  permission: Permission
): boolean {
  if (!userRoles || userRoles.length === 0) return false;
  for (const role of userRoles) {
    if (isValidRole(role) && ROLE_PERMISSIONS[role].includes(permission)) {
      return true;
    }
  }
  return false;
}

export function hasAnyPermission(
  userRoles: readonly string[] | null | undefined,
  permissions: readonly Permission[]
): boolean {
  return permissions.some((permission) => hasPermission(userRoles, permission));
}

const ROUTE_PERMISSION_MAP: Array<{ prefix: string; anyOf: readonly Permission[] }> = [
  { prefix: "/master/barang", anyOf: ["master.items.read"] },
  { prefix: "/master/gudang", anyOf: ["master.warehouses.read"] },
  { prefix: "/master/pelanggan", anyOf: ["master.customers.read"] },
  { prefix: "/master/pemasok", anyOf: ["master.suppliers.read"] },
  {
    prefix: "/master/impor",
    anyOf: ["master.import_csv", "master.customer_prices.write"],
  },
  { prefix: "/pembelian/po", anyOf: ["po.read"] },
  { prefix: "/pembelian/persetujuan", anyOf: ["po.approve"] },
  { prefix: "/pembelian/penerimaan", anyOf: ["stock.read"] },
  { prefix: "/gudang/stok", anyOf: ["stock.read"] },
  { prefix: "/gudang/barang-masuk", anyOf: ["stock.read"] },
  { prefix: "/gudang/transfer", anyOf: ["stock.read"] },
  { prefix: "/gudang/opname", anyOf: ["stock.read"] },
  { prefix: "/gudang/kartu-stok", anyOf: ["stock.read"] },
  { prefix: "/penjualan/surat-jalan", anyOf: ["do.read"] },
  { prefix: "/penjualan/invoice", anyOf: ["invoice.read"] },
  { prefix: "/penjualan/pembayaran", anyOf: ["payment.read"] },
  { prefix: "/laporan/penjualan", anyOf: ["report.sales"] },
  { prefix: "/laporan/pembelian", anyOf: ["report.purchasing"] },
  { prefix: "/laporan/piutang", anyOf: ["report.ar"] },
  { prefix: "/laporan/sj-belum-ditagih", anyOf: ["report.sales", "report.ar"] },
  { prefix: "/laporan/rekap-ppn", anyOf: ["report.tax"] },
  { prefix: "/pengaturan/perusahaan", anyOf: ["settings.company.read"] },
  { prefix: "/pengaturan/pajak", anyOf: ["settings.tax.read"] },
  { prefix: "/pengaturan/pengguna", anyOf: ["settings.users.read"] },
  { prefix: "/pengaturan/audit-log", anyOf: ["settings.audit.read"] },
];

export function canAccessRoute(
  userRoles: readonly string[] | null | undefined,
  pathname: string
): boolean {
  const rule = ROUTE_PERMISSION_MAP.find((entry) => pathname.startsWith(entry.prefix));
  if (!rule) return Boolean(userRoles && userRoles.length > 0);
  return hasAnyPermission(userRoles, rule.anyOf);
}
