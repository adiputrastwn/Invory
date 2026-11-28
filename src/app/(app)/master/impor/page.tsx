import { checkPageAnyPermission } from "@/lib/auth-guard";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { CsvImporterClient } from "./csv-importer-client";

export const dynamic = "force-dynamic";

export default async function CsvImportPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { user, allowed } = await checkPageAnyPermission([
    "master.import_csv",
    "master.customer_prices.write",
  ]);
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;
  const canImportMaster = hasPermission(user.roles, "master.import_csv");
  const canImportCustomerPrices =
    canImportMaster || hasPermission(user.roles, "master.customer_prices.write");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Impor Data CSV"
        description="Impor massal barang & satuan, saldo awal stok, serta harga khusus pelanggan dengan pratinjau validasi."
      />
      <CsvImporterClient
        canImportMaster={canImportMaster}
        canImportCustomerPrices={canImportCustomerPrices}
        initialTab={sp.tab ?? "items"}
      />
    </div>
  );
}
