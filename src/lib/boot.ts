import { db } from "./db";

// ─────────────────────────────────────────────────────────────
// Boot-time schema guard + one-shot data migrations.
// The SQLite file may pre-date schema changes (deployments from
// before User.telegramUserId existed, etc.). Prisma can't ALTER on
// its own in this setup, so we add missing columns/tables by hand —
// a no-op when the db is already current.
// ─────────────────────────────────────────────────────────────

async function tableExists(name: string): Promise<boolean> {
  const rows = (await db.$queryRawUnsafe<{ name: string }[]>(
    "SELECT name FROM sqlite_master WHERE type='table' AND name = ?",
    name
  )) ?? [];
  return rows.length > 0;
}

function quote(v: string): string {
  return `'${v.replace(/'/g, "''")}'`;
}

export async function ensureSchema(): Promise<void> {
  // The raw migrations below are SQLite dialect (PRAGMA …). On Postgres
  // (Vercel deployments) `prisma db push` in the build already guarantees
  // the schema — running SQLite SQL there would just throw.
  if ((process.env.DATABASE_URL ?? "").startsWith("postgres")) return;

  // ── User columns ──────────────────────────────────────────
  const userCols = (await db.$queryRawUnsafe<{ name: string }[]>("PRAGMA table_info(User)")) ?? [];
  const uNames = new Set(userCols.map((c) => c.name));
  if (uNames.size) {
    if (!uNames.has("telegramUserId")) {
      await db.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "telegramUserId" TEXT`);
      try {
        await db.$executeRawUnsafe(
          `CREATE UNIQUE INDEX IF NOT EXISTS "User_telegramUserId_key" ON "User"("telegramUserId")`
        );
      } catch (e) {
        console.warn("[spark] telegramUserId index skipped:", e instanceof Error ? e.message : e);
      }
      console.log("[spark] migrated User.telegramUserId onto an older database");
    }
    if (!uNames.has("telegramVerified")) {
      await db.$executeRawUnsafe(
        `ALTER TABLE "User" ADD COLUMN "telegramVerified" BOOLEAN NOT NULL DEFAULT false`
      );
    }
  }

  // ── Setting table (runtime config, e.g. the bot token) ────
  if (!(await tableExists("Setting"))) {
    await db.$executeRawUnsafe(`CREATE TABLE "Setting" ("key" TEXT NOT NULL PRIMARY KEY, "value" TEXT NOT NULL)`);
    console.log("[spark] created Setting table");
  }

  // ── LinkRequest table (browser ↔ telegram device links) ───
  if (!(await tableExists("LinkRequest"))) {
    await db.$executeRawUnsafe(`CREATE TABLE "LinkRequest" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "code" TEXT NOT NULL,
      "claimed" BOOLEAN NOT NULL DEFAULT false,
      "userId" TEXT,
      "tgUserId" TEXT,
      "tgChatId" TEXT,
      "tgUsername" TEXT,
      "displayName" TEXT,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "expiresAt" DATETIME NOT NULL
    )`);
    await db.$executeRawUnsafe(`CREATE UNIQUE INDEX "LinkRequest_code_key" ON "LinkRequest"("code")`);
    console.log("[spark] created LinkRequest table");
  }

  // ── RoomPresence table (DB-backed presence/typing for serverless) ─
  if (!(await tableExists("RoomPresence"))) {
    await db.$executeRawUnsafe(`CREATE TABLE "RoomPresence" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "roomId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "typingUntil" DATETIME,
      CONSTRAINT "RoomPresence_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`);
    await db.$executeRawUnsafe(`CREATE UNIQUE INDEX "RoomPresence_roomId_userId_key" ON "RoomPresence"("roomId", "userId")`);
    console.log("[spark] created RoomPresence table");
  }

  // ── ClaimToken table (DB-backed one-time room-open links) ──
  if (!(await tableExists("ClaimToken"))) {
    await db.$executeRawUnsafe(`CREATE TABLE "ClaimToken" (
      "token" TEXT NOT NULL PRIMARY KEY,
      "roomCode" TEXT NOT NULL,
      "tgUserId" TEXT,
      "username" TEXT NOT NULL,
      "displayName" TEXT NOT NULL,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "expiresAt" DATETIME NOT NULL
    )`);
    console.log("[spark] created ClaimToken table");
  }

  // ── Room columns (older deployments) ──────────────────────
  const roomCols = (await db.$queryRawUnsafe<{ name: string }[]>("PRAGMA table_info(Room)")) ?? [];
  const rNames = new Set(roomCols.map((c) => c.name));
  if (rNames.size) {
    if (!rNames.has("inviteeName")) {
      await db.$executeRawUnsafe(`ALTER TABLE "Room" ADD COLUMN "inviteeName" TEXT NOT NULL DEFAULT ''`);
      console.log("[spark] migrated Room.inviteeName onto an older database");
    }
    if (!rNames.has("inviteeHandle")) {
      await db.$executeRawUnsafe(`ALTER TABLE "Room" ADD COLUMN "inviteeHandle" TEXT NOT NULL DEFAULT ''`);
    }
  }

  await migrateLegacyDeck();
}

// ─────────────────────────────────────────────────────────────
// Legacy deck purge. Rooms created by the first build still carry
// the shallow cards ("Pick your kind of night" / kind "vibe") in
// their DeckCard rows — content.ts swapped to the Aron-style
// intimacy ladder, but stored rows don't update themselves.
// This rebuilds every affected room's deck in place:
//   · base cards → the current ladder (playful → vulnerable → flirty)
//   · custom wildcard cards the creator wrote are preserved
//   · old answers are cleared (they referenced dead cards)
// ─────────────────────────────────────────────────────────────

const LEGACY_PROMPTS = ["Pick your kind of night", "Pick your kind of evening"];

async function migrateLegacyDeck(): Promise<void> {
  // cheap scan on every boot — one query on a fresh db, and it keeps working
  // if a legacy room ever resurfaces (restored db, imported rows, …)
  const stale = await db.deckCard
    .findMany({
      where: { OR: [{ kind: "vibe" }, { prompt: { in: LEGACY_PROMPTS } }] },
      select: { roomId: true },
      distinct: ["roomId"],
    })
    .catch(() => []);

  for (const { roomId } of stale) {
    try {
      await rebuildRoomDeck(roomId);
      console.log(`[spark] rebuilt legacy deck for room ${roomId}`);
    } catch (e) {
      console.error(`[spark] legacy deck rebuild failed for ${roomId}:`, e instanceof Error ? e.message : e);
    }
  }
  if (stale.length) console.log(`[spark] legacy deck migration done — ${stale.length} room(s) rebuilt`);
}

async function rebuildRoomDeck(roomId: string): Promise<void> {
  const old = await db.deckCard.findMany({ where: { roomId }, orderBy: { index: "asc" } });

  // keep the creator's custom wildcards — they're personal, not legacy content
  const wildcards: {
    prompt: string;
    options: string[];
    mode: "chips" | "text";
  }[] = [];
  for (const c of old) {
    if (!c.custom) continue;
    if (c.kind === "wildtext") {
      wildcards.push({ prompt: c.prompt, options: [], mode: "text" });
      continue;
    }
    if (c.kind === "wildcard") {
      let labels: string[] = [];
      try {
        const parsed = JSON.parse(c.options ?? "[]") as unknown;
        labels = Array.isArray(parsed)
          ? parsed.map((v) => (typeof v === "string" ? v : ((v as { label?: string })?.label ?? ""))).filter(Boolean)
          : [];
      } catch {
        labels = [];
      }
      wildcards.push({ prompt: c.prompt, options: labels, mode: "chips" });
    }
  }

  // fresh deck from the current content engine (defaults included)
  const { buildDeck } = await import("./content");
  const deck = buildDeck(wildcards.filter((w) => w.prompt.trim().length >= 4));

  await db.$executeRawUnsafe(`DELETE FROM "CardAnswer" WHERE "roomId" = ${quote(roomId)}`);
  await db.$executeRawUnsafe(`DELETE FROM "DeckCard" WHERE "roomId" = ${quote(roomId)}`);

  let idx = 0;
  for (const def of deck) {
    await db.deckCard.create({
      data: {
        roomId,
        index: idx++,
        kind: def.kind,
        prompt: def.prompt,
        options: JSON.stringify(def.kind === "thisorthat" ? def.pairs : def.options ?? null),
        custom: def.kind === "wildcard" || def.kind === "wildtext",
      },
    });
  }

  // waiting rooms go back to the deck step with a clean slate; active rooms
  // keep their status (the chat is already open — the deck lives in history)
  await db.room.update({ where: { id: roomId }, data: { sparkLevel: 0 } });
}
