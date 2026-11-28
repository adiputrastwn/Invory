import { describe, expect, it } from "vitest";
import { canAccessRoute, hasAnyPermission, hasPermission } from "@/lib/rbac";

describe("RBAC & Multi-Peran (PRD §2, AB-16)", () => {
  it("admin memiliki seluruh hak akses", () => {
    expect(hasPermission(["admin"], "master.items.write")).toBe(true);
    expect(hasPermission(["admin"], "settings.users.write")).toBe(true);
    expect(hasPermission(["admin"], "settings.tax.write")).toBe(true);
    expect(hasPermission(["admin"], "master.import_csv")).toBe(true);
  });

  it("pembelian hanya CRUD pemasok & baca barang/gudang", () => {
    expect(hasPermission(["purchasing"], "master.suppliers.write")).toBe(true);
    expect(hasPermission(["purchasing"], "master.items.read")).toBe(true);
    expect(hasPermission(["purchasing"], "master.items.write")).toBe(false);
    expect(hasPermission(["purchasing"], "master.customers.write")).toBe(false);
    expect(hasPermission(["purchasing"], "settings.tax.write")).toBe(false);
  });

  it("penjualan hanya CRUD pelanggan & harga khusus", () => {
    expect(hasPermission(["sales"], "master.customers.write")).toBe(true);
    expect(hasPermission(["sales"], "master.customer_prices.write")).toBe(true);
    expect(hasPermission(["sales"], "master.suppliers.write")).toBe(false);
    expect(hasPermission(["sales"], "settings.users.read")).toBe(false);
  });

  it("finance dapat mengatur pajak namun tidak dapat mengelola pengguna atau master barang", () => {
    expect(hasPermission(["finance"], "settings.tax.read")).toBe(true);
    expect(hasPermission(["finance"], "settings.tax.write")).toBe(true);
    expect(hasPermission(["finance"], "settings.users.write")).toBe(false);
    expect(hasPermission(["finance"], "master.items.write")).toBe(false);
  });

  it("owner hanya baca di master data, pengaturan, pengguna, dan audit log", () => {
    expect(hasPermission(["owner"], "master.items.read")).toBe(true);
    expect(hasPermission(["owner"], "master.items.write")).toBe(false);
    expect(hasPermission(["owner"], "settings.company.read")).toBe(true);
    expect(hasPermission(["owner"], "settings.company.write")).toBe(false);
    expect(hasPermission(["owner"], "settings.audit.read")).toBe(true);
    expect(hasPermission(["owner"], "po.approve")).toBe(true);
  });

  it("multi-peran menggabungkan hak akses dari seluruh peran (AB-16)", () => {
    const roles = ["purchasing", "finance"];
    expect(hasPermission(roles, "master.suppliers.write")).toBe(true);
    expect(hasPermission(roles, "settings.tax.write")).toBe(true);
    expect(hasPermission(roles, "master.customers.write")).toBe(false);
    expect(
      hasAnyPermission(roles, ["master.customers.write", "settings.tax.write"])
    ).toBe(true);
  });

  it("memvalidasi akses rute sesuai peran termasuk modul gudang Fase 2", () => {
    expect(canAccessRoute(["warehouse"], "/master/barang")).toBe(true);
    expect(canAccessRoute(["warehouse"], "/gudang/stok")).toBe(true);
    expect(canAccessRoute(["warehouse"], "/gudang/opname")).toBe(true);
    expect(canAccessRoute(["finance"], "/gudang/stok")).toBe(false);
    expect(canAccessRoute(["finance"], "/gudang/barang-masuk")).toBe(false);
    expect(canAccessRoute(["purchasing"], "/gudang/kartu-stok")).toBe(true);
    expect(canAccessRoute(["purchasing"], "/pembelian/po")).toBe(true);
    expect(canAccessRoute(["purchasing"], "/pembelian/persetujuan")).toBe(false);
    expect(canAccessRoute(["owner"], "/pembelian/persetujuan")).toBe(true);
    expect(canAccessRoute(["warehouse"], "/pembelian/penerimaan")).toBe(true);
    expect(canAccessRoute(["sales"], "/pembelian/po")).toBe(false);
    expect(canAccessRoute(["sales"], "/penjualan/surat-jalan")).toBe(true);
    expect(canAccessRoute(["warehouse"], "/penjualan/surat-jalan")).toBe(true);
    expect(canAccessRoute(["finance"], "/penjualan/surat-jalan")).toBe(true);
    expect(canAccessRoute(["owner"], "/penjualan/surat-jalan")).toBe(true);
    expect(canAccessRoute(["admin"], "/penjualan/surat-jalan")).toBe(true);
    expect(canAccessRoute(["purchasing"], "/penjualan/surat-jalan")).toBe(false);
    expect(canAccessRoute(["sales"], "/penjualan/invoice")).toBe(true);
    expect(canAccessRoute(["finance"], "/penjualan/invoice")).toBe(true);
    expect(canAccessRoute(["owner"], "/penjualan/invoice")).toBe(true);
    expect(canAccessRoute(["warehouse"], "/penjualan/invoice")).toBe(false);
    expect(canAccessRoute(["finance"], "/penjualan/pembayaran")).toBe(true);
    expect(canAccessRoute(["owner"], "/penjualan/pembayaran")).toBe(true);
    expect(canAccessRoute(["sales"], "/penjualan/pembayaran")).toBe(false);
    expect(hasPermission(["sales"], "invoice.cancel")).toBe(false);
    expect(hasPermission(["finance"], "invoice.cancel")).toBe(true);
    expect(hasPermission(["finance"], "payment.write")).toBe(true);
    expect(canAccessRoute(["admin"], "/laporan/penjualan")).toBe(true);
    expect(canAccessRoute(["owner"], "/laporan/rekap-ppn")).toBe(true);
    expect(canAccessRoute(["sales"], "/laporan/penjualan")).toBe(true);
    expect(canAccessRoute(["sales"], "/laporan/sj-belum-ditagih")).toBe(true);
    expect(canAccessRoute(["sales"], "/laporan/pembelian")).toBe(false);
    expect(canAccessRoute(["sales"], "/laporan/rekap-ppn")).toBe(false);
    expect(canAccessRoute(["purchasing"], "/laporan/pembelian")).toBe(true);
    expect(canAccessRoute(["purchasing"], "/laporan/penjualan")).toBe(false);
    expect(canAccessRoute(["finance"], "/laporan/piutang")).toBe(true);
    expect(canAccessRoute(["finance"], "/laporan/sj-belum-ditagih")).toBe(true);
    expect(canAccessRoute(["finance"], "/laporan/rekap-ppn")).toBe(true);
    expect(canAccessRoute(["finance"], "/laporan/pembelian")).toBe(false);
    expect(canAccessRoute(["warehouse"], "/laporan/penjualan")).toBe(false);
    expect(canAccessRoute(["warehouse"], "/pengaturan/pengguna")).toBe(false);
    expect(canAccessRoute(["sales"], "/master/impor")).toBe(true);
    expect(canAccessRoute(["purchasing"], "/master/impor")).toBe(false);
    expect(canAccessRoute([], "/")).toBe(false);
  });
});
