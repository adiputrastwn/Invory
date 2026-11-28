"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { requireAuth, toActionError, type ActionResult } from "@/lib/auth-guard";

export async function markNotificationReadAction(
  id: string
): Promise<ActionResult<void>> {
  try {
    const actor = await requireAuth();
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.id, id),
          eq(notifications.userId, actor.id),
          isNull(notifications.readAt)
        )
      );
    revalidatePath("/");
    return { ok: true, data: undefined };
  } catch (err) {
    return toActionError(err);
  }
}

export async function markAllNotificationsReadAction(): Promise<
  ActionResult<void>
> {
  try {
    const actor = await requireAuth();
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(eq(notifications.userId, actor.id), isNull(notifications.readAt))
      );
    revalidatePath("/");
    return { ok: true, data: undefined };
  } catch (err) {
    return toActionError(err);
  }
}
