import { db } from "./db";
import { getSessionUser, normalizeHandle } from "./session";
import {
  buildDeck,
  buildIcebreakers,
  computeSpark,
  compareAnswers,
  type CardDef,
  type WildcardInput,
  type AnswerValue,
  type SparkBreakdown,
} from "./content";
import type { Room, User, DeckCard, CardAnswer, Message, Game, MemoryItem } from "@prisma/client";
import { GameEngine } from "./gameEngine";
import { botUserId } from "./botUser";

// ── membership ────────────────────────────────────────────────

/**
 * The moment the invited person takes the second seat:
 *  · a Telegram push to the creator ("someone stepped into your private chat")
 *  · an anonymous system line in the thread (no handles — the reveal is sacred)
 * Fire-and-forget: never blocks the join response.
 */
async function announceSeatFilled(room: Room, invitee: User): Promise<void> {
  try {
    await systemMessage(room.id, "🐾 Your spark walked in — the private chat is live. Say hi.");
    const creator = await db.user.findUnique({ where: { id: room.creatorId } });
    if (!creator?.telegramChatId) return;
    const { sendSeatFilled, getOrigin } = await import("./telegram");
    await sendSeatFilled(creator.telegramChatId, room.code, `${getOrigin()}/r/${room.code}`);
  } catch (e) {
    console.error("[spark] seat-filled notification failed:", e instanceof Error ? e.message : e);
  }
}

export type RoomAccess =
  | { ok: true; room: Room; user: User; role: "creator" | "invitee" }
  | { ok: false; code: number; blocked?: boolean; reason: string };

export async function accessRoom(code: string): Promise<RoomAccess> {
  const user = await getSessionUser();
  if (!user) return { ok: false, code: 401, reason: "no-session" };
  const room = await db.room.findUnique({ where: { code } });
  if (!room) return { ok: false, code: 404, reason: "no-room" };
  if (room.creatorId === user.id) return { ok: true, room, user, role: "creator" };
  if (room.inviteeId && room.inviteeId === user.id) return { ok: true, room, user, role: "invitee" };
  // Open seat on a waiting room: only the account the room was RESERVED for
  // can take it — the creator pinned an exact Telegram username at create
  // time. The atomic updateMany guard keeps a third person from sneaking in.
  if (!room.inviteeId && room.status === "waiting") {
    if (room.inviteeHandle && normalizeHandle(user.telegramUsername) !== room.inviteeHandle) {
      return { ok: false, code: 403, blocked: true, reason: "reserved-for-other" };
    }
    const claimed = await db.room.updateMany({
      where: { id: room.id, inviteeId: null },
      data: { inviteeId: user.id },
    });
    if (claimed.count === 1) {
      const sealed = await db.room.findUniqueOrThrow({ where: { id: room.id } });
      // the private chat just went live — tell the creator (Telegram push +
      // an anonymous system line in the thread) without blocking the response
      void announceSeatFilled(sealed, user);
      return { ok: true, room: sealed, user, role: "invitee" };
    }
    return { ok: false, code: 403, blocked: true, reason: "seat-taken" };
  }
  // Sealed room, and this visitor is neither seat owner.
  return { ok: false, code: 403, blocked: true, reason: "seat-taken" };
}

// ── card parsing helpers ──────────────────────────────────────

export function cardDef(card: DeckCard): CardDef {
  return {
    kind: card.kind as CardDef["kind"],
    prompt: card.prompt,
    options: card.options ? (JSON.parse(card.options) as CardDef["options"]) : undefined,
    pairs: undefined,
  };
}

// NOTE: thisorthat pairs are rebuilt from the canonical template on the client;
// server stores thisorthat options as pairs JSON in options field.
export function cardPairs(card: DeckCard) {
  return card.options && card.kind === "thisorthat" ? (JSON.parse(card.options) as any) : undefined;
}

// ── room state assembly ───────────────────────────────────────

// Never leak game secrets to clients before reveal.
function sanitizeGameState(type: string, status: string, state: Record<string, unknown>, viewerId: string) {
  if (type === "draw_rate") {
    // private canvases: only your own strokes during the drawing window —
    // both sketches show at the reveal (rating) — stars stay sealed until done
    const s = state as { phase?: string; drawings?: Record<string, unknown>; ratings?: Record<string, number> };
    const phase = s.phase ?? "drawing";
    const out: Record<string, unknown> = { ...state };
    if (phase === "drawing" && s.drawings) {
      out.drawings = { [viewerId]: s.drawings[viewerId] ?? [] };
    }
    if (phase !== "done") delete out.ratings;
    return out;
  }
  return state;
}

// ── presence + typing (database-backed — works on serverless too) ──

export const ONLINE_WINDOW_MS = 12_000; // heartbeat older than this = away
export const TYPING_WINDOW_MS = 2_200; // how long a typing ping stays lit

/** Mark this user as seen in the room. Called from every state poll. */
export async function heartbeat(roomId: string, userId: string) {
  await db.roomPresence.upsert({
    where: { roomId_userId: { roomId, userId } },
    create: { roomId, userId },
    update: { lastSeenAt: new Date() },
  });
}

/** Light up "they're typing" for ~3.5s (used by the typing route + the kitten). */
export async function setTyping(roomId: string, userId: string) {
  await db.roomPresence.upsert({
    where: { roomId_userId: { roomId, userId } },
    create: { roomId, userId, typingUntil: new Date(Date.now() + TYPING_WINDOW_MS) },
    update: { typingUntil: new Date(Date.now() + TYPING_WINDOW_MS) },
  });
}

export async function clearTyping(roomId: string, userId: string) {
  await db.roomPresence.updateMany({
    where: { roomId, userId },
    data: { typingUntil: null },
  });
}

// ── room state assembly ───────────────────────────────────────

export async function buildRoomState(room: Room, user: User, role: "creator" | "invitee") {
  const [cards, answers, messages, games, memories, creator] = await Promise.all([
    db.deckCard.findMany({ where: { roomId: room.id }, orderBy: { index: "asc" } }),
    db.cardAnswer.findMany({ where: { roomId: room.id }, orderBy: { createdAt: "asc" } }),
    db.message.findMany({ where: { roomId: room.id }, orderBy: { createdAt: "asc" }, take: 200 }),
    db.game.findMany({ where: { roomId: room.id }, orderBy: { createdAt: "asc" } }),
    db.memoryItem.findMany({ where: { roomId: room.id }, orderBy: { createdAt: "asc" } }),
    db.user.findUniqueOrThrow({ where: { id: room.creatorId } }),
  ]);

  // this poll doubles as the heartbeat; stale rows (tab closed without
  // goodbye) age out of the window on their own, old rows get swept
  await heartbeat(room.id, user.id);
  const presenceCutoff = new Date(Date.now() - ONLINE_WINDOW_MS);
  const now = new Date();
  const [presences] = await Promise.all([
    db.roomPresence.findMany({ where: { roomId: room.id, lastSeenAt: { gt: presenceCutoff } } }),
    db.roomPresence.deleteMany({ where: { roomId: room.id, lastSeenAt: { lt: new Date(Date.now() - 10 * 60_000) } } }),
  ]);

  // Recover any live games stranded by a server restart.
  await GameEngine.recover(room);

  const otherRole = role === "creator" ? "invitee" : "creator";
  const otherId = role === "creator" ? room.inviteeId : room.creatorId;
  const isDemo = room.demo && otherId === (await botUserId());
  const anonName = role === "creator" ? "Spark A" : "Spark B";
  const otherAnon = isDemo ? "The Kitten (demo)" : role === "creator" ? "Spark B" : "Spark A";

  // answers visibility: you always see your own; you see the other's per card
  // only once they answered it. Arrays are ALIGNED BY CARD INDEX.
  const myAnswers: (string | null)[] = cards.map(() => null);
  const theirAnswers: ({ value: string } | null)[] = cards.map(() => null);
  const byCard = new Map<string, { mine?: string; theirs?: string }>();

  for (const a of answers) {
    const slot = byCard.get(a.cardId) ?? {};
    if (a.userId === user.id) slot.mine = a.value;
    else slot.theirs = a.value;
    byCard.set(a.cardId, slot);
  }

  const matchedCount = cards.filter((c) => {
    const s = byCard.get(c.id);
    if (!s?.mine || !s?.theirs) return false;
    return compareAnswers(cardDef(c), s.mine, s.theirs).matched;
  }).length;

  cards.forEach((c, i) => {
    const s = byCard.get(c.id);
    if (s?.mine) myAnswers[i] = s.mine;
    if (s?.theirs) theirAnswers[i] = { value: s.theirs };
  });

  const spark = computeSpark(matchedCount, room.gamesDone, messages.filter((m) => m.kind === "text").length);
  const unlocks = {
    voiceNotes: room.gamesDone >= 1,
    reactionBursts: room.gamesDone >= 3,
    reveal: spark.revealAvailable,
  };

  const deckDefs = cards.map((c) => ({ id: c.id, def: cardDef(c) }));
  const answersByCard: Record<string, Record<string, AnswerValue>> = {};
  for (const a of answers) {
    (answersByCard[a.cardId] ??= {})[a.userId] = a.value;
  }

  return {
    room: {
      id: room.id,
      code: room.code,
      status: room.status,
      theme: room.theme,
      demo: isDemo,
      spark: spark,
      gamesDone: room.gamesDone,
      revealShown: room.revealShown,
      inviteeHandle: room.inviteeHandle,
      inviteeName: room.inviteeName,
      inviteeJoined: !!room.inviteeId,
      lastActivityAt: room.lastActivityAt.toISOString(),
    },
    me: {
      id: user.id,
      role,
      anonName,
      handle: normalizeHandle(user.telegramUsername),
      displayName: user.displayName,
    },
    peer: {
      id: otherId ?? null,
      anonName: otherAnon,
      role: otherRole,
      present: otherId ? presences.some((p) => p.userId === otherId) : false,
      handle: role === "creator" ? room.inviteeHandle : normalizeHandle(creator.telegramUsername),
      typing: otherId
        ? presences.some((p) => p.userId === otherId && !!p.typingUntil && p.typingUntil.getTime() > now.getTime())
        : false,
      typingUntil:
        otherId
          ? (presences.find((p) => p.userId === otherId && !!p.typingUntil && p.typingUntil.getTime() > now.getTime())?.typingUntil?.toISOString() ?? null)
          : null,
    },
    presence: presences.map((p) => p.userId),
    cards: cards.map((c) => ({
      id: c.id,
      index: c.index,
      kind: c.kind,
      prompt: c.prompt,
      options: c.options ? JSON.parse(c.options) : null,
      custom: c.custom,
    })),
    myAnswers,
    theirAnswers,
    answersByCard,
    messages: messages.map((m) => ({
      id: m.id,
      senderId: m.senderId,
      mine: m.senderId === user.id,
      kind: m.kind,
      content: m.content,
      meta: m.meta ? JSON.parse(m.meta) : null,
      createdAt: m.createdAt.toISOString(),
    })),
    games: games.map((g) => ({
      id: g.id,
      type: g.type,
      status: g.status,
      state: sanitizeGameState(g.type, g.status, JSON.parse(g.state ?? "{}"), user.id),
      scores: g.scores ? JSON.parse(g.scores) : null,
    })),
    memories: memories.map((m) => ({
      id: m.id,
      kind: m.kind,
      icon: m.icon,
      title: m.title,
      body: m.body,
      createdAt: m.createdAt.toISOString(),
    })),
    icebreakers: room.status === "active" ? buildIcebreakers(deckDefs, answersByCard, "Spark A", "Spark B") : [],
    unlocks,
  };
}

// ── state changes ride the poll — serverless hosts have no shared memory,
//    so the old in-process broadcast is retired (kept as a no-op so the
//    many call sites stay untouched) ─────────────────────────────────

export async function broadcastState(_roomId: string): Promise<void> {
  void _roomId;
}

// ── room completion (shared by the invitee's last card + the demo kitten) ──

export async function completeRoom(room: Room): Promise<{ ok: boolean }> {
  if (room.status !== "waiting") return { ok: true };

  room = await db.room.update({ where: { id: room.id }, data: { status: "active" } });

  await systemMessage(room.id, "The deck is done and the room is open. Chat is minimal for now — play to unlock more.");

  // Pre-filled icebreakers so nobody stares at an empty text box.
  const cards = await db.deckCard.findMany({ where: { roomId: room.id }, orderBy: { index: "asc" } });
  const answers = await db.cardAnswer.findMany({ where: { roomId: room.id } });
  const answersByCard: Record<string, Record<string, AnswerValue>> = {};
  for (const a of answers) (answersByCard[a.cardId] ??= {})[a.userId] = a.value;
  const deckDefs = cards.map((c) => ({
    id: c.id,
    def: {
      kind: c.kind as CardDef["kind"],
      prompt: c.prompt,
      options: c.kind === "thisorthat" ? undefined : c.options ? JSON.parse(c.options) : undefined,
      pairs: c.kind === "thisorthat" && c.options ? JSON.parse(c.options) : undefined,
    } as CardDef,
  }));
  const items = buildIcebreakers(deckDefs, answersByCard, "Spark A", "Spark B");
  if (items.length) {
    await db.message.create({
      data: {
        roomId: room.id,
        senderId: null,
        kind: "icebreakers",
        content: "Conversation starters from your deck",
        meta: JSON.stringify({ items }),
      },
    });
  }

  await broadcastState(room.id);
  return { ok: true };
}

// ── spark / unlocks / memory helpers ──────────────────────────

export async function refreshSpark(roomId: string) {
  const room = await db.room.findUnique({ where: { id: roomId } });
  if (!room) return;
  const [cards, answers, msgCount] = await Promise.all([
    db.deckCard.findMany({ where: { roomId: room.id } }),
    db.cardAnswer.findMany({ where: { roomId: room.id } }),
    db.message.count({ where: { roomId: room.id, kind: "text" } }),
  ]);
  const byCard = new Map<string, { mine?: string; theirs?: string }>();
  for (const a of answers) {
    const slot = byCard.get(a.cardId) ?? {};
    if (a.userId === room.creatorId) slot.mine = a.value;
    else slot.theirs = a.value;
    byCard.set(a.cardId, slot);
  }
  const matched = cards.filter((c) => {
    const s = byCard.get(c.id);
    if (!s?.mine || !s?.theirs) return false;
    return compareAnswers(cardDef(c), s.mine, s.theirs).matched;
  }).length;
  const spark = computeSpark(matched, room.gamesDone, msgCount);
  await db.room.update({ where: { id: roomId }, data: { sparkLevel: spark.level } });
}

export async function systemMessage(roomId: string, content: string, kind = "system", meta?: unknown) {
  const msg = await db.message.create({
    data: {
      roomId,
      senderId: null,
      kind,
      content,
      meta: meta ? JSON.stringify(meta) : null,
    },
  });
  return msg;
}

export async function addMemory(roomId: string, kind: string, icon: string, title: string, body: string) {
  await db.memoryItem.create({ data: { roomId, kind, icon, title, body } });
}

// ── room creation ─────────────────────────────────────────────

function roomCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return s;
}

export async function createRoomFor(creator: User, inviteeHandleRaw: string, wildcards: WildcardInput[], inviteeNameRaw?: string) {
  // The seat is pinned to ONE Telegram username: only that account can take
  // it (see accessRoom). The display name is derived from the handle.
  const inviteeHandle = normalizeHandle(inviteeHandleRaw);
  if (!/^[a-z0-9_]{4,32}$/.test(inviteeHandle)) throw new Error("handle-required");
  const inviteeName = (inviteeNameRaw?.trim() || inviteeHandle).slice(0, 40);

  let code = roomCode();
  // ensure unique
  for (let i = 0; i < 5; i++) {
    const clash = await db.room.findUnique({ where: { code } });
    if (!clash) break;
    code = roomCode();
  }

  const deck = buildDeck(wildcards);

  const room = await db.room.create({
    data: {
      code,
      creatorId: creator.id,
      inviteeHandle,
      inviteeName,
      inviteeId: null,
      status: "waiting",
      theme: "sunset", // the cozy warm look — one theme, no mood switching
    },
  });

  let idx = 0;
  for (const def of deck) {
    await db.deckCard.create({
      data: {
        roomId: room.id,
        index: idx++,
        kind: def.kind,
        prompt: def.prompt,
        options: JSON.stringify(def.kind === "thisorthat" ? def.pairs : def.options ?? null),
        custom: def.kind === "wildcard" || def.kind === "wildtext",
      },
    });
  }

  return room;
}
