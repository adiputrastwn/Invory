import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { auth } from "./auth";
import {
  hasAnyPermission,
  hasPermission,
  isValidRole,
  type Permission,
  type Role,
} from "./rbac";

export type AuthenticatedUser = {
  id: string;
  name: string;
  email: string;
  roles: Role[];
  active: boolean;
};

export class UnauthorizedError extends Error {
  constructor(message = "Sesi login tidak valid atau berakhir. Silakan masuk kembali.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Anda tidak memiliki hak akses untuk tindakan ini.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user?.id) {
    return null;
  }

  const dbUser = await db.query.users.findFirst({
    where: eq(users.id, session.user.id),
    columns: {
      id: true,
      name: true,
      email: true,
      roles: true,
      active: true,
    },
  });

  if (!dbUser || !dbUser.active) {
    return null;
  }

  return {
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    roles: dbUser.roles.filter(isValidRole),
    active: dbUser.active,
  };
}

export async function requireAuth(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}

export async function requirePageAuth(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

export async function requirePermission(
  permission: Permission
): Promise<AuthenticatedUser> {
  const user = await requireAuth();
  if (!hasPermission(user.roles, permission)) {
    throw new ForbiddenError();
  }
  return user;
}

export async function requireAnyPermission(
  permissions: readonly Permission[]
): Promise<AuthenticatedUser> {
  const user = await requireAuth();
  if (!hasAnyPermission(user.roles, permissions)) {
    throw new ForbiddenError();
  }
  return user;
}

export async function checkPagePermission(
  permission: Permission
): Promise<{ user: AuthenticatedUser; allowed: boolean }> {
  const user = await requirePageAuth();
  return {
    user,
    allowed: hasPermission(user.roles, permission),
  };
}

export async function checkPageAnyPermission(
  permissions: readonly Permission[]
): Promise<{ user: AuthenticatedUser; allowed: boolean }> {
  const user = await requirePageAuth();
  return {
    user,
    allowed: hasAnyPermission(user.roles, permissions),
  };
}

export type ActionResult<T = void> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string };

export function toActionError(err: unknown): { ok: false; error: string } {
  if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
    return { ok: false, error: err.message };
  }
  if (err instanceof Error) {
    return { ok: false, error: err.message };
  }
  return { ok: false, error: "Terjadi kesalahan yang tidak terduga." };
}
