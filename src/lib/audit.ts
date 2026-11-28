import type { Database } from "@/db";
import { auditLogs } from "@/db/schema";

type AuditDb = Pick<Database, "insert">;

export type AuditEntryInput = {
  userId: string | null;
  action: string;
  entity: string;
  entityId: string;
  data?: Record<string, unknown> | null;
};

export async function recordAudit(
  dbOrTx: AuditDb,
  entry: AuditEntryInput
): Promise<void> {
  await dbOrTx.insert(auditLogs).values({
    userId: entry.userId,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    data: entry.data ?? null,
  });
}
