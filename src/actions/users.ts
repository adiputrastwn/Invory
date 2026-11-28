"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { hashPassword } from "better-auth/crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, sessions, users } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import {
  adminResetPasswordSchema,
  createUserSchema,
  updateUserSchema,
} from "@/lib/validations/users";

export async function createUserAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("settings.users.write");
    const parsed = createUserSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data pengguna tidak valid.",
      };
    }

    const data = parsed.data;
    const email = data.email.toLowerCase();
    const existing = await db.query.users.findFirst({
      where: eq(users.email, email),
      columns: { id: true },
    });
    if (existing) {
      return { ok: false, error: `Email "${email}" sudah digunakan.` };
    }

    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(data.password);
    const uniqueRoles = Array.from(new Set(data.roles));

    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: userId,
        name: data.name,
        email,
        emailVerified: true,
        roles: uniqueRoles,
        active: data.active,
      });

      await tx.insert(accounts).values({
        id: crypto.randomUUID(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: passwordHash,
      });

      await recordAudit(tx, {
        userId: actor.id,
        action: "create_user",
        entity: "users",
        entityId: userId,
        data: { name: data.name, email, roles: uniqueRoles, active: data.active },
      });
    });

    revalidatePath("/pengaturan/pengguna");
    return {
      ok: true,
      data: { id: userId },
      message: "Pengguna baru berhasil ditambahkan.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateUserAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("settings.users.write");
    const parsed = updateUserSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data pengguna tidak valid.",
      };
    }

    const data = parsed.data;
    const email = data.email.toLowerCase();
    const uniqueRoles = Array.from(new Set(data.roles));

    if (data.id === actor.id && !data.active) {
      return {
        ok: false,
        error: "Anda tidak dapat menonaktifkan akun Anda sendiri.",
      };
    }

    const errorMessage = await db.transaction(async (tx) => {
      const target = await tx.query.users.findFirst({
        where: eq(users.id, data.id),
      });
      if (!target) {
        return "Pengguna tidak ditemukan.";
      }

      if (target.email !== email) {
        const duplicate = await tx.query.users.findFirst({
          where: eq(users.email, email),
          columns: { id: true },
        });
        if (duplicate && duplicate.id !== data.id) {
          return `Email "${email}" sudah dipakai oleh pengguna lain.`;
        }
      }

      const wasActiveAdmin = target.active && target.roles.includes("admin");
      const staysActiveAdmin = data.active && uniqueRoles.includes("admin");

      if (wasActiveAdmin && !staysActiveAdmin) {
        const otherAdmins = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.active, true),
              sql`${users.roles} @> ARRAY['admin']::text[]`,
              sql`${users.id} <> ${data.id}`
            )
          );
        if (otherAdmins.length === 0) {
          return "Minimal harus ada satu Admin aktif di sistem.";
        }
      }

      await tx
        .update(users)
        .set({
          name: data.name,
          email,
          roles: uniqueRoles,
          active: data.active,
          updatedAt: new Date(),
        })
        .where(eq(users.id, data.id));

      if (!data.active) {
        await tx.delete(sessions).where(eq(sessions.userId, data.id));
      }

      await recordAudit(tx, {
        userId: actor.id,
        action: "update_user",
        entity: "users",
        entityId: data.id,
        data: {
          before: {
            name: target.name,
            email: target.email,
            roles: target.roles,
            active: target.active,
          },
          after: {
            name: data.name,
            email,
            roles: uniqueRoles,
            active: data.active,
          },
        },
      });

      return null;
    });

    if (errorMessage) {
      return { ok: false, error: errorMessage };
    }

    revalidatePath("/pengaturan/pengguna");
    return {
      ok: true,
      data: undefined,
      message: "Data pengguna berhasil diperbarui.",
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function adminResetPasswordAction(
  input: unknown
): Promise<ActionResult<void>> {
  try {
    const actor = await requirePermission("settings.users.write");
    const parsed = adminResetPasswordSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Password baru tidak valid.",
      };
    }

    const { id, newPassword } = parsed.data;
    const passwordHash = await hashPassword(newPassword);

    const errorMessage = await db.transaction(async (tx) => {
      const target = await tx.query.users.findFirst({
        where: eq(users.id, id),
        columns: { id: true, email: true },
      });
      if (!target) {
        return "Pengguna tidak ditemukan.";
      }

      const credAccount = await tx.query.accounts.findFirst({
        where: and(
          eq(accounts.userId, id),
          eq(accounts.providerId, "credential")
        ),
        columns: { id: true },
      });

      if (credAccount) {
        await tx
          .update(accounts)
          .set({ password: passwordHash, updatedAt: new Date() })
          .where(eq(accounts.id, credAccount.id));
      } else {
        await tx.insert(accounts).values({
          id: crypto.randomUUID(),
          accountId: id,
          providerId: "credential",
          userId: id,
          password: passwordHash,
        });
      }

      await tx.delete(sessions).where(eq(sessions.userId, id));

      await recordAudit(tx, {
        userId: actor.id,
        action: "admin_reset_password",
        entity: "users",
        entityId: id,
        data: { email: target.email },
      });

      return null;
    });

    if (errorMessage) {
      return { ok: false, error: errorMessage };
    }

    revalidatePath("/pengaturan/pengguna");
    return {
      ok: true,
      data: undefined,
      message: "Password pengguna berhasil direset.",
    };
  } catch (err) {
    return toActionError(err);
  }
}
