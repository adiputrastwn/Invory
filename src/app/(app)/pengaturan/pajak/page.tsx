import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { TaxSettingsForm } from "./tax-settings-form";

export const dynamic = "force-dynamic";

export default async function TaxSettingsPage() {
  const { user, allowed } = await checkPagePermission("settings.tax.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const settings = await db.query.companySettings.findFirst({
    where: eq(companySettings.id, 1),
  });

  const canEdit = hasPermission(user.roles, "settings.tax.write");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Pajak (PPN)"
        description="Atur status PKP, tarif PPN, faktor DPP pecahan, dan mode harga termasuk/belum termasuk PPN."
      />
      <TaxSettingsForm
        canEdit={canEdit}
        initial={{
          taxEnabled: settings?.taxEnabled ?? true,
          taxRate: settings?.taxRate ?? "12.00",
          dppNum: settings?.dppNum ?? 11,
          dppDen: settings?.dppDen ?? 12,
          priceIncludesTax: settings?.priceIncludesTax ?? false,
        }}
      />
    </div>
  );
}
