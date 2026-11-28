import { asc } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { hasPermission } from "@/lib/rbac";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { UsersManager } from "./users-manager";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const { user, allowed } = await checkPagePermission("settings.users.read");
  if (!allowed) {
    return <AccessDenied />;
  }

  const allUsers = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      roles: users.roles,
      active: users.active,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(asc(users.name));

  const canWrite = hasPermission(user.roles, "settings.users.write");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengguna & Hak Akses"
        description="Kelola akun pengguna, multi-peran, status aktif, dan reset password."
      />
      <UsersManager
        rows={allUsers.map((u) => ({
          ...u,
          createdAt: u.createdAt.toISOString(),
        }))}
        currentUserId={user.id}
        canWrite={canWrite}
      />
    </div>
  );
}
