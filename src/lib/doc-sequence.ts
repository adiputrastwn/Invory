import { and, eq, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { docSequences } from "@/db/schema";
import { getJakartaDateParts } from "./format";

export type DocPrefix = "PO" | "GR" | "BM" | "TR" | "ADJ" | "SJ" | "INV" | "KW";

type DbOrTx = Pick<Database, "insert" | "select" | "update" | "execute">;

/**
 * Atomically generate next document number in format PREFIX/YYYY/MM/NNNN
 * locked via SELECT ... FOR UPDATE inside the caller's DB transaction.
 */
export async function nextDocNumber(
  tx: DbOrTx,
  prefix: DocPrefix,
  docDate: Date | string = new Date()
): Promise<string> {
  let year: number;
  let month: number;

  if (typeof docDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(docDate.trim())) {
    const [y, m] = docDate.trim().split("-");
    year = Number(y);
    month = Number(m);
  } else {
    const parts = getJakartaDateParts(docDate);
    year = parts.year;
    month = parts.month;
  }

  await tx
    .insert(docSequences)
    .values({ prefix, year, month, lastNo: 0 })
    .onConflictDoNothing({
      target: [docSequences.prefix, docSequences.year, docSequences.month],
    });

  const locked = await tx.execute<{ last_no: number }>(sql`
    SELECT last_no
    FROM doc_sequences
    WHERE prefix = ${prefix} AND year = ${year} AND month = ${month}
    FOR UPDATE
  `);

  const currentLastNo = Number(locked.rows[0]?.last_no ?? 0);
  const nextNo = currentLastNo + 1;

  await tx
    .update(docSequences)
    .set({ lastNo: nextNo })
    .where(
      and(
        eq(docSequences.prefix, prefix),
        eq(docSequences.year, year),
        eq(docSequences.month, month)
      )
    );

  return `${prefix}/${year}/${String(month).padStart(2, "0")}/${String(nextNo).padStart(4, "0")}`;
}
