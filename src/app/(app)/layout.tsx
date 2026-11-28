import type { ReactNode } from "react";
import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { companySettings, notifications, purchaseOrders } from "@/db/schema";
import { requirePageAuth } from "@/lib/auth-guard";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requirePageAuth();
  const canApprovePo = hasPermission(user.roles, "po.approve");

  const [settings, recentNotifications, [unreadRow], pendingPoRow] =
    await Promise.all([
      db.query.companySettings.findFirst({
        where: eq(companySettings.id, 1),
        columns: { name: true, logo: true },
      }),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, user.id))
        .orderBy(desc(notifications.createdAt))
        .limit(20),
      db
        .select({ total: count() })
        .from(notifications)
        .where(
          and(eq(notifications.userId, user.id), isNull(notifications.readAt))
        ),
      canApprovePo
        ? db
            .select({ total: count() })
            .from(purchaseOrders)
            .where(inArray(purchaseOrders.status, ["pending_approval"]))
            .then((r) => r[0])
        : Promise.resolve(null),
    ]);

  return (
    <AppShell
      user={user}
      company={{
        name: settings?.name ?? "Invory",
        logo: settings?.logo ?? null,
      }}
      notifications={recentNotifications.map((n) => ({
        id: n.id,
        message: n.message,
        link: n.link,
        readAt: n.readAt ? n.readAt.toISOString() : null,
        createdAt: n.createdAt.toISOString(),
      }))}
      unreadCount={Number(unreadRow?.total ?? 0)}
      pendingApprovalCount={Number(pendingPoRow?.total ?? 0)}
    >
      {children}
    </AppShell>
  );
}
