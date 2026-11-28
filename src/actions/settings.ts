"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import {
  companySettingsSchema,
  taxSettingsSchema,
} from "@/lib/validations/settings";

export async function updateCompanySettingsAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("settings.company.write");
    const parsed = companySettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data perusahaan tidak valid.",
      };
    }

    const data = parsed.data;
    if (
      data.logo &&
      !data.logo.startsWith("data:image/")
    ) {
      return {
        ok: false,
        error: "Format logo tidak valid. Gunakan gambar PNG, JPG, SVG, atau WebP.",
      };
    }

    await db.transaction(async (tx) => {
      const before = await tx.query.companySettings.findFirst({
        where: eq(companySettings.id, 1),
      });

      const payload = {
        name: data.name,
        address: data.address,
        npwp: data.npwp?.trim() ? data.npwp.trim() : null,
        logo: data.logo ?? null,
        phone: data.phone?.trim() ? data.phone.trim() : null,
        email: data.email?.trim() ? data.email.trim() : null,
        bankAccounts: data.bankAccounts,
        defaultTermDays: data.defaultTermDays,
        signerName: data.signerName,
        updatedAt: new Date(),
      };

      if (before) {
        await tx
          .update(companySettings)
          .set(payload)
          .where(eq(companySettings.id, 1));
      } else {
        await tx.insert(companySettings).values({ id: 1, ...payload });
      }

      await recordAudit(tx, {
        userId: actor.id,
        action: "update_company_settings",
        entity: "company_settings",
        entityId: "1",
        data: {
          name: data.name,
          npwp: payload.npwp,
          defaultTermDays: data.defaultTermDays,
          bankCount: data.bankAccounts.length,
        },
      });
    });

    revalidatePath("/pengaturan/perusahaan");
    revalidatePath("/");
    return {
      ok: true,
      data: undefined,
      message: "Profil perusahaan berhasil disimpan.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateTaxSettingsAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("settings.tax.write");
    const parsed = taxSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Pengaturan pajak tidak valid.",
      };
    }

    const data = parsed.data;
    const normalizedRate = Number(data.taxRate).toFixed(2);

    await db.transaction(async (tx) => {
      const before = await tx.query.companySettings.findFirst({
        where: eq(companySettings.id, 1),
      });

      const payload = {
        taxEnabled: data.taxEnabled,
        taxRate: normalizedRate,
        dppNum: data.dppNum,
        dppDen: data.dppDen,
        priceIncludesTax: data.priceIncludesTax,
        updatedAt: new Date(),
      };

      if (before) {
        await tx
          .update(companySettings)
          .set(payload)
          .where(eq(companySettings.id, 1));
      } else {
        await tx.insert(companySettings).values({
          id: 1,
          name: "PT Invory",
          ...payload,
        });
      }

      await recordAudit(tx, {
        userId: actor.id,
        action: "update_tax_settings",
        entity: "company_settings",
        entityId: "1",
        data: {
          before: before
            ? {
                taxEnabled: before.taxEnabled,
                taxRate: before.taxRate,
                dppNum: before.dppNum,
                dppDen: before.dppDen,
                priceIncludesTax: before.priceIncludesTax,
              }
            : null,
          after: {
            taxEnabled: data.taxEnabled,
            taxRate: normalizedRate,
            dppNum: data.dppNum,
            dppDen: data.dppDen,
            priceIncludesTax: data.priceIncludesTax,
          },
        },
      });
    });

    revalidatePath("/pengaturan/pajak");
    revalidatePath("/");
    return {
      ok: true,
      data: undefined,
      message: "Pengaturan pajak berhasil diperbarui.",
    };
  } catch (err) {
    return toActionError(err);
  }
}
