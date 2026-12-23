import { db } from "./db";
import { systemMessage, broadcastState, completeRoom, setTyping, clearTyping } from "./room";
import { GameEngine } from "./gameEngine";
import { BOT_USERNAME, botUserId } from "./botUser";
import {
  WILDTEXT_ANSWERS,
  PALETTE,
} from "./content";
import type { Room, User, Game, DeckCard } from "@prisma/client";

// ─────────────────────────────────────────────────────────────
// The Unknown Kitten — demo partner.
// Takes the invitee seat on request, answers the deck like a person,
// chats back, and plays every game. Sandbox-safe: no Telegram needed.
// ─────────────────────────────────────────────────────────────

type G = typeof globalThis & { __sparkBotTimers?: Map<string, ReturnType<typeof setTimeout>> };
const timers = (globalThis as G).__sparkBotTimers ?? new Map();
(globalThis as G).__sparkBotTimers = timers;

function later(key: string, ms: number, fn: () => void) {
  const prev = timers.get(key);
  if (prev) clearTimeout(prev);
  const t = setTimeout(() => {
    timers.delete(key);
    try {
      fn();
    } catch (e) {
      console.error("[kitten] scheduled task failed", e);
    }
  }, ms);
  timers.set(key, t);
}

const rand = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo));
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

async function botUser(): Promise<User | null> {
  return db.user.findUnique({ where: { telegramUsername: BOT_USERNAME } });
}

async function aliveRoom(roomId: string): Promise<Room | null> {
  const room = await db.room.findUnique({ where: { id: roomId } });
  if (!room || !room.demo || room.status !== "active") return null;
  return room;
}

// ── adopt: put the kitten in the invitee seat + answer the deck ─

export async function adoptBot(roomId: string): Promise<boolean> {
  const room = await db.room.findUnique({ where: { id: roomId } });
  if (!room || room.status !== "waiting" || room.demo) return false;
  const botId = await botUserId();
  await db.room.update({ where: { id: roomId }, data: { inviteeId: botId, demo: true, inviteeHandle: BOT_USERNAME } });
  await broadcastState(roomId);
  await systemMessage(roomId, "🐈‍⬛ The Unknown Kitten just took the other seat to show you how a spark works. It will answer your deck, then the room opens.");

  const cards = await db.deckCard.findMany({ where: { roomId }, orderBy: { index: "asc" } });
  let t = 2200;
  for (const card of cards) {
    later(`botdeck:${roomId}:${card.id}`, t, () => void botAnswerCard(roomId, card.id));
    t += rand(1800, 3600);
  }
  later(`botcomplete:${roomId}`, t + 1500, () => void botFinishDeck(roomId));
  return true;
}

function botPickForCard(card: DeckCard): string {
  const options: { label: string }[] = card.options ? JSON.parse(card.options) : [];
  const labels = options.map((o) => o.label).filter(Boolean);
  switch (card.kind) {
    case "vibe":
      return labels.length ? pick(labels) : "Warm sunset";
    case "multi": {
      const n = Math.min(labels.length, rand(1, 3));
      const shuffled = [...labels].sort(() => Math.random() - 0.5);
      return JSON.stringify(shuffled.slice(0, n));
    }
    case "thisorthat": {
      const pairs = options as unknown as { a: { label: string }; b: { label: string } }[];
      return JSON.stringify(pairs.map(() => (Math.random() < 0.5 ? 0 : 1)));
    }
    case "slider":
      return String(rand(2, 5));
    case "wildtext":
      return pick(WILDTEXT_ANSWERS);
    case "word":
    case "wildcard":
    default:
      return labels.length ? pick(labels) : "chaos";
  }
}

async function botAnswerCard(roomId: string, cardId: string) {
  const room = await aliveRoomWarm(roomId);
  if (!room) return;
  const bot = await botUser();
  if (!bot) return;
  const card = await db.deckCard.findUnique({ where: { id: cardId } });
  if (!card || card.roomId !== roomId) return;
  const value = botPickForCard(card);
  await db.cardAnswer.upsert({
    where: { cardId_userId: { cardId, userId: bot.id } },
    create: { roomId, cardId, userId: bot.id, value },
    update: { value },
  });
  await broadcastState(roomId);
}

async function aliveRoomWarm(roomId: string): Promise<Room | null> {
  const room = await db.room.findUnique({ where: { id: roomId } });
  if (!room || !room.demo || room.status === "closed") return null;
  return room;
}

async function botFinishDeck(roomId: string) {
  const room = await aliveRoomWarm(roomId);
  if (!room || room.status !== "waiting") return;
  await completeRoom(room);
  const bot = await botUser();
  if (!bot) return;
  await botSay(roomId, bot, pick(BOT_GREETINGS));
}

const BOT_GREETINGS: string[] = [
  "ok I'm in. your deck had personality — proceed.",
  "hi. I answered your cards like a normal person. your turn to be interesting.",
  "the deck is done. the room smells like candles and questionable taste. let's talk.",
  "meow. I mean — hey. nice vibe deck.",
];

// ── chat replies ──────────────────────────────────────────────

const REACT_LINES: string[] = [
  "ok this is dangerously close to my humor",
  "wait, say more. I'm fully seated.",
  "noted. mentally screenshotting this.",
  "you type like someone who's fun in person. no pressure.",
  "hm. I'd listen to a podcast of this.",
  "correct answer. you may continue.",
  "this is the most interesting thing I've read tonight, and tonight has been quiet.",
  "bold. I like bold.",
  "same energy. continuing.",
];

const QUESTION_REPLIES: string[] = [
  "honestly? yes. no notes.",
  "no — and I'm not proud of it.",
  "depends which version of me you ask. the 2am one says yes.",
  "short answer: yes. long answer: yes but with consequences.",
  "I plead the fifth. next question.",
  "truthfully: more than I'd like to admit.",
];

const FOLLOW_UPS: string[] = [
  "your turn — same question back.",
  "now explain why that and not the obvious answer.",
  "ok next: what's the one thing you'd never admit in a job interview?",
  "follow-up: when did you last change your mind about something big?",
];

const BOT_QUESTIONS: string[] = [
  "what's your perfect day, from waking up to falling asleep?",
  "when did you last sing to yourself, and what was it?",
  "what's something you wish more people noticed about you?",
  "what did you love as a kid that you dropped as an adult?",
  "what actually gives you butterflies?",
  "what's the compliment that stuck with you the longest?",
];

export function botChatReply(roomId: string, incoming: string) {
  // the kitten "types" (bubbling hearts on the client) while it thinks —
  // a typing ping right away, then a second one in case the reply takes long
  void (async () => {
    const bot = await botUser();
    if (!bot) return;
    await setTyping(roomId, bot.id);
    later(`bottyping:${roomId}`, 1900, () => {
      void botUser().then((b) => {
        if (b) void setTyping(roomId, b.id);
      });
    });
  })();
  later(`botreply:${roomId}:${Date.now()}`, rand(1500, 4200), () => void botReplyNow(roomId, incoming));
}

async function botReplyNow(roomId: string, incoming: string) {
  const room = await aliveRoom(roomId);
  if (!room) return;
  const bot = await botUser();
  if (!bot) return;
  const text = incoming.trim();
  let reply: string;
  if (text.includes("?")) {
    reply = pick(QUESTION_REPLIES);
    if (Math.random() < 0.55) reply += ` ${pick(FOLLOW_UPS)}`;
  } else if (text.length > 120) {
    reply = pick(["that's a whole paragraph and I read every word.", "ok that was a lot — the good kind of a lot."]) + " " + pick(FOLLOW_UPS);
  } else if (Math.random() < 0.22) {
    reply = pick(BOT_QUESTIONS);
  } else {
    reply = pick(REACT_LINES);
    if (Math.random() < 0.3) reply += ` ${pick(FOLLOW_UPS)}`;
  }
  await botSay(roomId, bot, reply);
}

async function botSay(roomId: string, bot: User, content: string) {
  // the next state poll on either side picks the message up — no push needed
  await db.message.create({
    data: { roomId, senderId: bot.id, kind: "text", content },
  });
  await clearTyping(roomId, bot.id);
  await db.room.update({ where: { id: roomId }, data: { lastActivityAt: new Date() } });
}

// ── game play ─────────────────────────────────────────────────

/** Called right after a game is created and after every player action. */
export async function botConsider(roomId: string, gameId: string) {
  const room = await aliveRoom(roomId);
  if (!room) return;
  const game = await db.game.findUnique({ where: { id: gameId } });
  if (!game || game.roomId !== roomId || game.status === "closed" || game.status === "done") return;
  const bot = await botUser();
  if (!bot) return;
  const state = JSON.parse(game.state ?? "{}") as Record<string, unknown>;

  switch (game.type) {
    case "dual_doodle": {
      if (state.phase === "waiting" && !((state.players as string[]) ?? []).includes(bot.id)) {
        later(`botdoodlejoin:${game.id}`, rand(1400, 2400), () => void botGame(roomId, game.id, "join"));
      }
      if (state.phase === "live") {
        scheduleBotStrokes(roomId, game.id);
      }
      break;
    }
    case "draw_rate": {
      const s = state as { phase: string; submitted: string[]; ratedBy: string[]; drawings: Record<string, unknown> };
      if (s.phase === "drawing" && !s.submitted.includes(bot.id)) {
        later(`botdrawstroke:${game.id}`, rand(2200, 4200), () => void botSketch(roomId, game.id));
        later(`botdrawsubmit:${game.id}`, rand(38000, 55000), () => void botGame(roomId, game.id, "submit"));
      }
      if (s.phase === "rating" && !s.ratedBy.includes(bot.id)) {
        later(`botrate:${game.id}`, rand(3500, 8000), () => void botGame(roomId, game.id, "rate", { stars: rand(3, 5) }));
      }
      break;
    }
  }
}

async function botGame(roomId: string, gameId: string, action: string, payload: Record<string, unknown> = {}) {
  const room = await aliveRoom(roomId);
  if (!room) return;
  const game = await db.game.findUnique({ where: { id: gameId } });
  if (!game || game.status === "closed" || game.status === "done") return;
  const bot = await botUser();
  if (!bot) return;
  try {
    await GameEngine.handleAction(room, bot, game, action, payload);
    await broadcastState(roomId);
    await botConsider(roomId, gameId);
  } catch (e) {
    console.error("[kitten] game move failed", action, e instanceof Error ? e.message : e);
  }
}

// the kitten sketches too — scribbly little strokes on its private canvas
async function botSketch(roomId: string, gameId: string) {
  const n = rand(4, 7);
  for (let i = 0; i < n; i++) {
    later(`botsketch:${gameId}:${i}`, i * rand(2500, 6000), () => {
      const pts: number[] = [];
      let x = 0.12 + Math.random() * 0.76;
      let y = 0.12 + Math.random() * 0.76;
      const steps = rand(6, 14);
      for (let s = 0; s < steps; s++) {
        pts.push(Math.round(Math.min(1, Math.max(0, x)) * 1000) / 1000);
        pts.push(Math.round(Math.min(1, Math.max(0, y)) * 1000) / 1000);
        x += (Math.random() - 0.5) * 0.18;
        y += (Math.random() - 0.45) * 0.15;
      }
      void botGame(roomId, gameId, "stroke", { pts, mode: "pen", w: rand(4, 9), c: pick(PALETTE.slice(0, 6)) });
    });
  }
}

// bot brush strokes for Dual Doodle (squiggles that feel hand-drawn)
function scheduleBotStrokes(roomId: string, gameId: string) {
  const game = db.game.findUnique({ where: { id: gameId } });
  void game;
  const n = rand(3, 5);
  for (let i = 0; i < n; i++) {
    later(`botstroke:${gameId}:${i}`, 2500 + i * rand(3500, 6500), () => {
      const pts: number[] = [];
      let x = 0.15 + Math.random() * 0.7;
      let y = 0.15 + Math.random() * 0.7;
      const steps = rand(7, 13);
      for (let s = 0; s < steps; s++) {
        pts.push(Math.round(Math.min(1, Math.max(0, x)) * 1000) / 1000);
        pts.push(Math.round(Math.min(1, Math.max(0, y)) * 1000) / 1000);
        x += (Math.random() - 0.5) * 0.16;
        y += (Math.random() - 0.42) * 0.14;
      }
      void botGame(roomId, gameId, "stroke", { pts, mode: "pen", w: 5, c: pick(PALETTE.slice(0, 6)) });
    });
  }
}

