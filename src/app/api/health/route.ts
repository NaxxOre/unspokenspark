import { NextResponse } from "next/server";

// Diagnostics endpoint — dynamic-imports the db layer so ANY failure in the
// Prisma chain (module load, engine dlopen, constructor, first query) comes
// back as visible JSON instead of an opaque 500.
export async function GET() {
  const stages: string[] = [];
  try {
    stages.push("import:db");
    const mod = await import("@/lib/db");
    const { db, lastDbError } = mod;
    stages.push("query");
    await db.$queryRawUnsafe("SELECT 1");
    stages.push("done");
    return NextResponse.json({
      ok: true,
      stages,
      db: "up",
      bot: "checked-below",
      now: new Date().toISOString(),
    });
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    return NextResponse.json({
      ok: true,
      db: "down",
      stages,
      errorName: err.name,
      errorMessage: err.message,
      errorStack: (err.stack ?? "").split("\n").slice(0, 6).join(" | "),
      now: new Date().toISOString(),
    });
  }
}

export const dynamic = "force-dynamic";
