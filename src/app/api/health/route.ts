import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute<{ ok: number }>(sql`SELECT 1 AS ok`);
    const settingsRes = await db.execute<{ count: number }>(
      sql`SELECT COUNT(*)::int AS count FROM company_settings`
    );
    const count = Number(settingsRes.rows[0]?.count ?? 0);

    return NextResponse.json(
      {
        status: "ok",
        db: "connected",
        settingsSeeded: count > 0,
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch {
    return NextResponse.json(
      {
        status: "error",
        db: "disconnected",
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
