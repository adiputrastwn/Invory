import { and, eq, ne, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { notifications, users } from "@/db/schema";

type TxOrDb = Pick<Database, "insert" | "select">;

export async function findApproverUserIds(
  dbOrTx: TxOrDb,
  excludeUserId?: string | null
): Promise<string[]> {
  const condition = excludeUserId
    ? and(
        eq(users.active, true),
        sql`${users.roles} && ARRAY['owner', 'admin']::text[]`,
        ne(users.id, excludeUserId)
      )
    : and(
        eq(users.active, true),
        sql`${users.roles} && ARRAY['owner', 'admin']::text[]`
      );

  const rows = await dbOrTx
    .select({ id: users.id })
    .from(users)
    .where(condition);

  return rows.map((r) => r.id);
}

export async function notifyUsers(
  dbOrTx: TxOrDb,
  userIds: readonly string[],
  message: string,
  link?: string | null
): Promise<void> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  await dbOrTx.insert(notifications).values(
    uniqueIds.map((userId) => ({
      userId,
      message,
      link: link ?? null,
    }))
  );
}
