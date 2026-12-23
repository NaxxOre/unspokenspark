// Vercel prebuild — makes one codebase run on BOTH runtimes:
//   · sandbox / VPS  → SQLite (file: DATABASE_URL)
//   · Vercel         → Postgres (postgres:// DATABASE_URL, e.g. Neon)
//
// Prisma's provider is static, so this script rewrites it to match the
// DATABASE_URL that's actually in the environment, regenerates the client,
// and (on Postgres) pushes the schema so the first deploy creates its tables.
// Idempotent: run it any number of times, locally or in CI.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const SCHEMA = "prisma/schema.prisma";
const url = (process.env.DATABASE_URL ?? "").trim();
const wantPg = url.startsWith("postgres") || url.startsWith("postgresql");

let src = readFileSync(SCHEMA, "utf8");
const m = src.match(/provider\s*=\s*"(sqlite|postgresql)"/);
const current = m?.[1] ?? "sqlite";

if (wantPg && current !== "postgresql") {
  writeFileSync(SCHEMA, src.replace(/provider\s*=\s*"sqlite"/, 'provider = "postgresql"'));
  console.log("[prebuild] prisma provider → postgresql (DATABASE_URL is a Postgres url)");
} else if (!wantPg && current !== "sqlite") {
  writeFileSync(SCHEMA, src.replace(/provider\s*=\s*"postgresql"/, 'provider = "sqlite"'));
  console.log("[prebuild] prisma provider → sqlite (DATABASE_URL is a file url)");
}
src = readFileSync(SCHEMA, "utf8");
const finalProvider = src.match(/provider\s*=\s*"(sqlite|postgresql)"/)?.[1];
console.log(`[prebuild] active provider: ${finalProvider}`);

// regenerate the client against the active provider
execSync("npx prisma generate", { stdio: "inherit" });

// on Postgres, sync the schema (creates tables on first deploy, no-op after)
if (finalProvider === "postgresql") {
  execSync("npx prisma db push --skip-generate", { stdio: "inherit" });
}
