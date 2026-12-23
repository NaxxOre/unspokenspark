import { PrismaClient } from "@prisma/client";

// ─────────────────────────────────────────────────────────────
// Lazy Prisma client. Constructing PrismaClient at module scope means one
// native-engine hiccup in a constrained runtime turns EVERY route that
// touches the db into an import-time crash (empty 500s with no diagnostics).
// Built lazily instead: the first query either works or throws a rich error
// that routes can catch and report (see /api/health).
// ─────────────────────────────────────────────────────────────

type G = typeof globalThis & {
  __sparkDb?: PrismaClient;
  __sparkDbError?: string;
};

const g = globalThis as G;

function makeClient(): PrismaClient {
  try {
    return new PrismaClient();
  } catch (e) {
    g.__sparkDbError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    throw e;
  }
}

function getClient(): PrismaClient {
  if (!g.__sparkDb) g.__sparkDb = makeClient();
  return g.__sparkDb;
}

export function lastDbError(): string | null {
  return g.__sparkDbError ?? null;
}

export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getClient() as unknown as Record<string | symbol, unknown>;
    const value = client[prop];
    if (typeof value === "function") return value.bind(client);
    return value;
  },
  set(_target, prop, value) {
    (getClient() as unknown as Record<string | symbol, unknown>)[prop] = value;
    return true;
  },
});
