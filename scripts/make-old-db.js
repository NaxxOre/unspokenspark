// Simulate the OLD deployed database (schema from the previous build, with
// legacy rooms + users) so boot migrations can be tested against it.
const { PrismaClient } = require("@prisma/client");
const { execSync } = require("child_process");
const fs = require("fs");

const DB = process.argv[2] ?? "/tmp/old-schema.db";
try { fs.rmSync(DB, { force: true }); } catch {}

// old schema — no Setting, no LinkRequest, no User.telegramUserId/telegramVerified
execSync(`sqlite3 "${DB}" <<'SQL'
CREATE TABLE "User" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "telegramUsername" TEXT NOT NULL,
  "telegramChatId" TEXT,
  "displayName" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "User_telegramUsername_key" ON "User"("telegramUsername");
CREATE UNIQUE INDEX "User_telegramChatId_key" ON "User"("telegramChatId");
CREATE TABLE "AuthSession" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "token" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AuthSession_token_key" ON "AuthSession"("token");
CREATE TABLE "Room" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "inviteeHandle" TEXT NOT NULL DEFAULT '',
  "inviteeName" TEXT NOT NULL DEFAULT '',
  "inviteeId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'waiting',
  "theme" TEXT NOT NULL DEFAULT 'sunset',
  "demo" BOOLEAN NOT NULL DEFAULT false,
  "sparkLevel" INTEGER NOT NULL DEFAULT 0,
  "gamesDone" INTEGER NOT NULL DEFAULT 0,
  "revealShown" BOOLEAN NOT NULL DEFAULT false,
  "rescueAt" DATETIME,
  "nudgeAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastActivityAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Room_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Room_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Room_code_key" ON "Room"("code");
CREATE TABLE "DeckCard" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "roomId" TEXT NOT NULL,
  "index" INTEGER NOT NULL,
  "kind" TEXT NOT NULL,
  "prompt" TEXT NOT NULL,
  "options" TEXT,
  "custom" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "DeckCard_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "CardAnswer" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "roomId" TEXT NOT NULL,
  "cardId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CardAnswer_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CardAnswer_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "DeckCard" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "Message" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "roomId" TEXT NOT NULL,
  "senderId" TEXT,
  "kind" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "meta" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Message_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "Game" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "roomId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'open',
  "state" TEXT NOT NULL DEFAULT '{}',
  "scores" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "Game_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "MemoryItem" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "roomId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "icon" TEXT,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MemoryItem_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "User" ("id","telegramUsername","displayName") VALUES ('u1','johndoe','johndoe');
INSERT INTO "Room" ("id","code","creatorId","inviteeName","status","theme","lastActivityAt") VALUES ('r1','ENA6YZ','u1','Astro','waiting','sunset',CURRENT_TIMESTAMP);
INSERT INTO "DeckCard" ("id","roomId","index","kind","prompt","options") VALUES ('c1','r1',0,'vibe','Pick your kind of night','[{"label":"Warm sunset"},{"label":"Late-night neon"}]');
SQL
`, { stdio: "inherit" });

// prisma needs a schema-consistent client to open it — query via raw sqlite through prisma $queryRaw with a pushed db? Simpler: verify with sqlite3
console.log(execSync(`sqlite3 "${DB}" "SELECT count(*) FROM DeckCard WHERE kind='vibe'"`).toString().trim(), "legacy cards seeded");
