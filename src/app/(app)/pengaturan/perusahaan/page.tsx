import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { CompanySettingsForm } from "./company-settings-form";

export const dynamic = "force-dynamic";

export default async function CompanySettingsPage() {
  const { user, allowed } = await checkPagePermission("settings.company.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const settings = await db.query.companySettings.findFirst({
    where: eq(companySettings.id, 1),
  });

  const canEdit = hasPermission(user.roles, "settings.company.write");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Perusahaan"
        description="Kelola profil perusahaan, kop dokumen, termin default, dan rekening bank."
      />
      <CompanySettingsForm
        canEdit={canEdit}
        initial={{
          name: settings?.name ?? "PT Invory Demo",
          address: settings?.address ?? "",
          npwp: settings?.npwp ?? "",
          logo: settings?.logo ?? null,
          phone: settings?.phone ?? "",
          email: settings?.email ?? "",
          bankAccounts: settings?.bankAccounts ?? [],
          defaultTermDays: settings?.defaultTermDays ?? 30,
          signerName: settings?.signerName ?? "",
        }}
      />
    </div>
  );
}
