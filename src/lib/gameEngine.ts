import { db } from "./db";
import { DOODLE_PROMPTS, DOODLE_SECONDS, DRAW_SECONDS, DRAW_TOPICS, OUTLINE_TEMPLATES } from "./content";
import { systemMessage, addMemory, refreshSpark, broadcastState } from "./room";
import type { Room, User, Game } from "@prisma/client";

// ─────────────────────────────────────────────────────────────
// Server-authoritative inline game engine.
// Dual Doodle: live shared canvas — paint inside an outline together.
// Draw & Rate: 60-second sketch duel on the same topic, then stars.
// Music Room: one shared player — search a song, both of you hear it.
// ─────────────────────────────────────────────────────────────

const g = globalThis as unknown as { __sparkTimers?: Map<string, ReturnType<typeof setTimeout>>; __sparkLocks?: Map<string, Promise<unknown>> };
const timers = g.__sparkTimers ?? new Map();
g.__sparkTimers = timers;
const locks = g.__sparkLocks ?? new Map();
g.__sparkLocks = locks;

function later(key: string, ms: number, fn: () => void) {
  const prev = timers.get(key);
  if (prev) clearTimeout(prev);
  const t = setTimeout(() => {
    timers.delete(key);
    fn();
  }, ms);
  timers.set(key, t);
}

/** Kill a scheduled callback (used when a player ends a game early). */
function cancelTimer(key: string) {
  const t = timers.get(key);
  if (t) {
    clearTimeout(t);
    timers.delete(key);
  }
}

/** Serialize operations per key (prevents double-finalize races). */
async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  locks.set(
    key,
    run.catch(() => undefined)
  );
  try {
    return await run;
  } finally {
    if (locks.get(key) === run) locks.delete(key);
  }
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

async function loadGame(gameId: string) {
  return db.game.findUnique({ where: { id: gameId } });
}

export type GameScores = Record<string, unknown>;

const GAME_TYPES = ["dual_doodle", "draw_rate", "music_room"] as const;
export type GameType = (typeof GAME_TYPES)[number];
/** Games that need both sparks seated before they can start. */
export const NEEDS_BOTH: GameType[] = [];
export const GAME_META: Record<GameType, { title: string; live: boolean }> = {
  dual_doodle: { title: "Dual Doodle — paint the outline together", live: true },
  draw_rate: { title: "Draw & Rate — 60 seconds, one topic", live: true },
  music_room: { title: "Music Room — one queue, two listeners", live: true },
};

// ── shared sketch shapes ──────────────────────────────────────

type Stroke = { uid: string; pts: number[]; mode: "pen" | "erase"; w: number; c?: string };

function sanitizeColor(c: unknown): string | undefined {
  return typeof c === "string" && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : undefined;
}

// live strokes for the shared canvas live in memory (persisted on finalize)
const strokesByGame = new Map<string, Stroke[]>();

// ── Dual Doodle (live, shared canvas, outline template) ───────

type DoodleState = {
  phase: "waiting" | "live" | "done";
  template: string;
  prompt: string;
  seed: string;
  players: string[];
  startedAt: number | null;
  strokes?: Stroke[];
};

const Doodle = {
  state(game: Game): DoodleState {
    return JSON.parse(game.state) as DoodleState;
  },

  forgetStrokes(gameId: string) {
    strokesByGame.delete(gameId);
  },

  async create(room: Room, user: User): Promise<Game> {
    const def = DOODLE_PROMPTS[Math.floor(Math.random() * DOODLE_PROMPTS.length)];
    const tpl = OUTLINE_TEMPLATES[Math.floor(Math.random() * OUTLINE_TEMPLATES.length)];
    const state: DoodleState = {
      phase: "waiting",
      template: tpl.id,
      prompt: def.prompt,
      seed: def.seed,
      players: [],
      startedAt: null,
    };
    const game = await db.game.create({
      data: { roomId: room.id, type: "dual_doodle", status: "open", state: JSON.stringify(state) },
    });
    strokesByGame.set(game.id, []);
    await Doodle.join(room, user, game);
    return game;
  },

  async join(room: Room, user: User, game: Game) {
    return withLock(`game:${game.id}`, async () => {
      const fresh = await loadGame(game.id);
      if (!fresh) return;
      const state = Doodle.state(fresh);
      if (state.phase !== "waiting") return;
      if (!strokesByGame.has(fresh.id)) strokesByGame.set(fresh.id, []);
      if (!state.players.includes(user.id)) state.players.push(user.id);
      const both = state.players.length >= 2;
      if (both) {
        state.phase = "live";
        state.startedAt = Date.now();
        await db.game.update({ where: { id: fresh.id }, data: { state: JSON.stringify(state), status: "live" } });
        later(`${fresh.id}:doodle`, (DOODLE_SECONDS + 3) * 1000, () => {
          void Doodle.finalize(room.id, fresh.id);
        });
      } else {
        await db.game.update({ where: { id: fresh.id }, data: { state: JSON.stringify(state) } });
        await broadcastState(room.id);
      }
    });
  },

  async action(room: Room, user: User, game: Game, action: string, payload: Record<string, unknown>) {
    if (action === "join") return Doodle.join(room, user, game);
    if (action === "cancel") {
      return withLock(`game:${game.id}`, async () => {
        const fresh = await loadGame(game.id);
        if (!fresh) return;
        const state = Doodle.state(fresh);
        if (state.phase === "waiting" && state.players.includes(user.id)) {
          state.phase = "done";
          Doodle.forgetStrokes(fresh.id);
          await db.game.update({ where: { id: fresh.id }, data: { status: "closed", state: JSON.stringify(state) } });
          await broadcastState(room.id);
        }
      });
    }
    if (action === "stroke") {
      const state = Doodle.state(game);
      if (state.phase !== "live") return;
      const pts = Array.isArray(payload.pts) ? (payload.pts as number[]).slice(0, 96).map((n) => Math.round(clamp(Number(n) || 0, 0, 1) * 1000) / 1000) : [];
      if (pts.length < 2) return;
      const list = strokesByGame.get(game.id);
      if (!list || list.length > 500) return;
      const stroke: Stroke = {
        uid: user.id,
        pts,
        mode: payload.mode === "erase" ? "erase" : "pen",
        w: clamp(Number(payload.w) || 4, 2, 18),
        c: sanitizeColor(payload.c),
      };
      list.push(stroke);
      return;
    }
    if (action === "undo") {
      const list = strokesByGame.get(game.id);
      if (!list) return;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].uid === user.id) {
          list.splice(i, 1);
          break;
        }
      }
      return;
    }
    throw new Error("unknown-action");
  },

  async finalize(roomId: string, gameId: string) {
    return withLock(`game:${gameId}`, async () => {
      const fresh = await loadGame(gameId);
      if (!fresh) return;
      const state = Doodle.state(fresh);
      if (state.phase !== "live") return;
      const strokes = strokesByGame.get(gameId) ?? [];
      state.phase = "done";
      const scores = { prompt: state.prompt, template: state.template, strokeCount: strokes.length, seconds: DOODLE_SECONDS };
      await db.game.update({
        where: { id: gameId },
        data: { status: "done", state: JSON.stringify({ ...state, strokes: strokes.slice(-400) }), scores: JSON.stringify(scores) },
      });
      strokesByGame.delete(gameId);
      await db.room.update({ where: { id: roomId }, data: { gamesDone: { increment: 1 }, lastActivityAt: new Date() } });
      await refreshSpark(roomId);
      const verdict =
        strokes.length > 120 ? "A full mural happened. Frame it." : strokes.length > 40 ? "Co-authored chaos. Keep it." : "Minimalism. Very tasteful.";
      await systemMessage(roomId, `Dual Doodle framed — “${state.prompt}” ${verdict}`);
      await addMemory(roomId, "art", "palette", `Dual Doodle · ${state.seed} ${state.prompt}`, `Two brushes, one outline, ${strokes.length} strokes, zero plan.`);
      await checkUnlocks(roomId);
      await broadcastState(roomId);
    });
  },

  /** Player pressed "end game" — stop the clock, close the canvas, no drama. */
  async endGame(room: Room, game: Game) {
    return withLock(`game:${game.id}`, async () => {
      const fresh = await loadGame(game.id);
      if (!fresh || fresh.status === "done" || fresh.status === "closed") return;
      cancelTimer(`${game.id}:doodle`);
      const state = Doodle.state(fresh);
      state.phase = "done";
      const strokes = strokesByGame.get(game.id) ?? [];
      if (strokes.length) {
        state.strokes = strokes.slice(-400);
      }
      Doodle.forgetStrokes(game.id);
      await db.game.update({ where: { id: game.id }, data: { status: "closed", state: JSON.stringify(state) } });
      await systemMessage(room.id, "🛑 Dual Doodle ended — the canvas goes back in the drawer.");
      await broadcastState(room.id);
    });
  },
};

// ── Draw & Rate (60-second sketch duel + stars) ───────────────

type DrawRateState = {
  phase: "drawing" | "rating" | "done";
  topic: string;
  startedAt: number;
  drawings: Record<string, Stroke[]>; // userId → private strokes until reveal
  submitted: string[];
  ratings: Record<string, number>; // raterId → stars for the other (sealed until done)
  ratedBy: string[];
};

function sanitizeStrokeIncoming(payload: Record<string, unknown>): Stroke | null {
  const pts = Array.isArray(payload.pts)
    ? (payload.pts as number[]).slice(0, 160).map((n) => Math.round(clamp(Number(n) || 0, 0, 1) * 1000) / 1000)
    : [];
  if (pts.length < 2) return null;
  return {
    uid: "",
    pts,
    mode: payload.mode === "erase" ? "erase" : "pen",
    w: clamp(Number(payload.w) || 5, 2, 18),
    c: sanitizeColor(payload.c),
  };
}

const DrawRate = {
  state(game: Game): DrawRateState {
    return JSON.parse(game.state) as DrawRateState;
  },

  async create(room: Room, user: User): Promise<Game> {
    const topic = DRAW_TOPICS[Math.floor(Math.random() * DRAW_TOPICS.length)];
    const state: DrawRateState = {
      phase: "drawing",
      topic,
      startedAt: Date.now(),
      drawings: { [user.id]: [] },
      submitted: [],
      ratings: {},
      ratedBy: [],
    };
    const game = await db.game.create({
      data: { roomId: room.id, type: "draw_rate", status: "live", state: JSON.stringify(state) },
    });
    // the timer runs even if the partner hasn't shown up yet — the duel is
    // async-friendly: whoever opens it later can still sketch + rate
    later(`${game.id}:draw_to_rating`, (DRAW_SECONDS + 4) * 1000, () => {
      void DrawRate.toRating(room.id, game.id);
    });
    await systemMessage(room.id, `Draw & Rate — 60 seconds on “${topic}”. Finish the line, then trade stars.`);
    await broadcastState(room.id);
    return game;
  },

  async toRating(roomId: string, gameId: string) {
    return withLock(`game:${gameId}`, async () => {
      const fresh = await loadGame(gameId);
      if (!fresh || fresh.status === "done" || fresh.status === "closed") return;
      const state = DrawRate.state(fresh);
      if (state.phase !== "drawing") return;
      state.phase = "rating";
      await db.game.update({ where: { id: gameId }, data: { state: JSON.stringify(state) } });
      await systemMessage(roomId, "Time! Pencils down — swap your sketches and rate each other.");
      await broadcastState(roomId);
      later(`${gameId}:draw_force_done`, 10 * 60_000, () => {
        void DrawRate.finalize(roomId, gameId);
      });
    });
  },

  async action(room: Room, user: User, game: Game, action: string, payload: Record<string, unknown>) {
    if (action === "stroke") {
      const state = DrawRate.state(game);
      if (state.phase !== "drawing") return;
      const s = sanitizeStrokeIncoming(payload);
      if (!s) return;
      const mine = state.drawings[user.id] ?? [];
      if (mine.length > 220) return;
      s.uid = user.id;
      mine.push(s);
      state.drawings[user.id] = mine;
      await db.game.update({ where: { id: game.id }, data: { state: JSON.stringify(state) } });
      return;
    }
    if (action === "undo") {
      const state = DrawRate.state(game);
      if (state.phase !== "drawing") return;
      const mine = state.drawings[user.id] ?? [];
      mine.pop();
      state.drawings[user.id] = mine;
      await db.game.update({ where: { id: game.id }, data: { state: JSON.stringify(state) } });
      return;
    }
    if (action === "submit") {
      return withLock(`game:${game.id}`, async () => {
        const fresh = await loadGame(game.id);
        if (!fresh) return;
        const state = DrawRate.state(fresh);
        if (state.phase !== "drawing" || state.submitted.includes(user.id)) return;
        if (!(state.drawings[user.id] ?? []).length) return;
        state.submitted.push(user.id);
        await db.game.update({ where: { id: fresh.id }, data: { state: JSON.stringify(state) } });
        const other = state.submitted.length >= 2;
        if (other) {
          state.phase = "rating";
          await db.game.update({ where: { id: fresh.id }, data: { state: JSON.stringify(state) } });
          await systemMessage(room.id, "Both sketches are in — trade your stars.");
          later(`${fresh.id}:draw_force_done`, 10 * 60_000, () => {
            void DrawRate.finalize(room.id, fresh.id);
          });
        }
        await broadcastState(room.id);
      });
    }
    if (action === "rate") {
      return withLock(`game:${game.id}`, async () => {
        const fresh = await loadGame(game.id);
        if (!fresh) return;
        const state = DrawRate.state(fresh);
        if (state.phase !== "rating" || state.ratedBy.includes(user.id)) return;
        const stars = clamp(Math.round(Number(payload.stars) || 0), 1, 5);
        state.ratings[user.id] = stars;
        state.ratedBy.push(user.id);
        const both = state.ratedBy.length >= 2;
        if (both) {
          state.phase = "done";
          await db.game.update({
            where: { id: fresh.id },
            data: { status: "done", state: JSON.stringify(state), scores: JSON.stringify({ topic: state.topic, ratings: state.ratings }) },
          });
          await db.room.update({ where: { id: room.id }, data: { gamesDone: { increment: 1 }, lastActivityAt: new Date() } });
          await refreshSpark(room.id);
          await systemMessage(room.id, `Draw & Rate complete — the stars are in. “${state.topic}” lives in the Memory Capsule.`);
          await addMemory(
            room.id,
            "art",
            "palette",
            `Sketch duel · ${state.topic}`,
            Object.entries(state.ratings)
              .map(([rater, n]) => `${"★".repeat(n)}${"☆".repeat(5 - n)}`)
              .join("   ·   ")
          );
          await checkUnlocks(room.id);
          await broadcastState(room.id);
        } else {
          await db.game.update({ where: { id: fresh.id }, data: { state: JSON.stringify(state) } });
          await broadcastState(room.id);
        }
      });
    }
    if (action === "cancel") {
      const state = DrawRate.state(game);
      if (state.phase === "drawing" && state.submitted.length === 0) {
        await db.game.update({ where: { id: game.id }, data: { status: "closed" } });
        await broadcastState(room.id);
      }
      return;
    }
    throw new Error("unknown-action");
  },

  async finalize(roomId: string, gameId: string) {
    return withLock(`game:${gameId}`, async () => {
      const fresh = await loadGame(gameId);
      if (!fresh || fresh.status === "done" || fresh.status === "closed") return;
      const state = DrawRate.state(fresh);
      if (state.phase === "drawing") await DrawRate.toRating(roomId, gameId);
      const fresh2 = await loadGame(gameId);
      if (!fresh2 || fresh2.status === "done" || fresh2.status === "closed") return;
      const s2 = DrawRate.state(fresh2);
      s2.phase = "done";
      await db.game.update({
        where: { id: gameId },
        data: { status: "done", state: JSON.stringify(s2), scores: JSON.stringify({ topic: s2.topic, ratings: s2.ratings }) },
      });
      await db.room.update({ where: { id: roomId }, data: { gamesDone: { increment: 1 }, lastActivityAt: new Date() } });
      await refreshSpark(roomId);
      await systemMessage(roomId, `Draw & Rate complete — “${s2.topic}”.`);
      await addMemory(roomId, "art", "palette", `Sketch duel · ${s2.topic}`, `Two sketches, ${Object.keys(s2.ratings).length} star rating(s).`);
      await checkUnlocks(roomId);
      await broadcastState(roomId);
    });
  },

  /** Player pressed "end game" — pencils down, close the duel. */
  async endGame(room: Room, game: Game) {
    return withLock(`game:${game.id}`, async () => {
      const fresh = await loadGame(game.id);
      if (!fresh || fresh.status === "done" || fresh.status === "closed") return;
      cancelTimer(`${game.id}:draw_to_rating`);
      cancelTimer(`${game.id}:draw_force_done`);
      const state = DrawRate.state(fresh);
      state.phase = "done";
      await db.game.update({ where: { id: game.id }, data: { status: "closed", state: JSON.stringify(state) } });
      await systemMessage(room.id, `🛑 Draw & Rate ended early — “${state.topic}” stays in the capsule.`);
      await addMemory(room.id, "art", "palette", `Sketch duel (ended) · ${state.topic}`, "Ended before the stars landed — the sketches live on.");
      await broadcastState(room.id);
    });
  },
};

// ── Music Room (shared queue — full songs, two listeners) ─────

type MusicTrack = {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  preview: string; // 30s mp3 fallback — plays when YouTube can't
  videoId?: string; // YouTube video — the FULL song
  durationMs?: number; // full duration when known
};

type MusicState = {
  now: MusicTrack | null;
  playing: boolean;
  startedAt: number | null; // server epoch ms the current playback started (or resumed)
  posMs: number; // position when paused
  updatedBy: string | null;
  updatedAt: number;
  queue: MusicTrack[]; // up next — rolls on automatically
};

function trackDurationMs(t: MusicTrack | null | undefined): number {
  const d = t?.durationMs ?? 0;
  return d >= 5_000 ? d : 30_000; // previews and unknown lengths cap at 30s
}

function sanitizeTrack(raw: Record<string, unknown>): MusicTrack | null {
  const preview = String(raw.preview ?? "");
  const videoId = String(raw.videoId ?? "");
  const hasPreview = /^https:\/\/[^\s]+$/.test(preview) && preview.length <= 500;
  const hasVideo = /^[A-Za-z0-9_-]{6,20}$/.test(videoId);
  // a track must have at least one playable source
  if (!hasPreview && !hasVideo) return null;
  const artwork = String(raw.artwork ?? "");
  const durationMs = Math.round(Number(raw.durationMs ?? 0));
  const track: MusicTrack = {
    id: String(raw.id ?? "").slice(0, 80) || `t${Date.now()}`,
    title: String(raw.title ?? "Untitled").slice(0, 140),
    artist: String(raw.artist ?? "Unknown artist").slice(0, 140),
    artwork: /^https:\/\/[^\s]+$/.test(artwork) && artwork.length <= 500 ? artwork : "",
    preview: hasPreview ? preview : "",
  };
  if (hasVideo) track.videoId = videoId;
  if (durationMs >= 5_000 && durationMs <= 30 * 60_000) track.durationMs = durationMs;
  return track;
}

const MusicRoom = {
  state(game: Game): MusicState {
    const s = JSON.parse(game.state) as MusicState;
    if (!Array.isArray(s.queue)) s.queue = []; // rooms created before the queue existed
    return s;
  },

  async create(room: Room, user: User): Promise<Game> {
    const state: MusicState = { now: null, playing: false, startedAt: null, posMs: 0, updatedBy: user.id, updatedAt: Date.now(), queue: [] };
    const game = await db.game.create({
      data: { roomId: room.id, type: "music_room", status: "live", state: JSON.stringify(state) },
    });
    await systemMessage(room.id, "Music Room is open — search any song and hit play. Full songs, one shared queue, both of you hear the same beat.");
    await broadcastState(room.id);
    return game;
  },

  async action(room: Room, user: User, game: Game, action: string, payload: Record<string, unknown>) {
    const state = MusicRoom.state(game);
    if (action === "play") {
      const track = sanitizeTrack((payload.track as Record<string, unknown>) ?? {});
      if (!track) throw new Error("bad-track");
      state.now = track;
      state.playing = true;
      state.startedAt = Date.now();
      state.posMs = 0;
      state.updatedBy = user.id;
      state.updatedAt = Date.now();
      await db.game.update({ where: { id: game.id }, data: { state: JSON.stringify(state) } });
      await systemMessage(room.id, `🎵 Now playing for both of you: “${track.title}” — ${track.artist}`);
      await broadcastState(room.id);
      return;
    }
    if (action === "queue") {
      const track = sanitizeTrack((payload.track as Record<string, unknown>) ?? {});
      if (!track) throw new Error("bad-track");
      if (state.queue.length >= 40) throw new Error("queue-full");
      state.queue.push(track);
      state.updatedBy = user.id;
      state.updatedAt = Date.now();
      await db.game.update({ where: { id: game.id }, data: { state: JSON.stringify(state) } });
      await systemMessage(room.id, `🎧 Added to the queue: “${track.title}” — ${track.artist}`);
      await broadcastState(room.id);
      return;
    }
    if (action === "unqueue") {
      const idx = Math.round(Number(payload.index ?? -1));
      if (idx >= 0 && idx < state.queue.length) {
        const [gone] = state.queue.splice(idx, 1);
        state.updatedBy = user.id;
        state.updatedAt = Date.now();
        await db.game.update({ where: { id: game.id }, data: { state: JSON.stringify(state) } });
        await broadcastState(room.id);
        void gone;
      }
      return;
    }
    if (action === "jump") {
      // pull a queued track to the front of the party right now
      const idx = Math.round(Number(payload.index ?? -1));
      if (idx < 0 || idx >= state.queue.length) return;
      const [track] = state.queue.splice(idx, 1);
      state.now = track;
      state.playing = true;
      state.startedAt = Date.now();
      state.posMs = 0;
      state.updatedBy = user.id;
      state.updatedAt = Date.now();
      await db.game.update({ where: { id: game.id }, data: { state: JSON.stringify(state) } });
      await systemMessage(room.id, `🎵 Now playing for both of you: “${track.title}” — ${track.artist}`);
      await broadcastState(room.id);
      return;
    }
    if (action === "next") {
      // track finished (or someone skipped) — roll the queue. Guarded by
      // fromTrackId so two clients firing the auto-advance don't double-skip.
      const fromTrackId = String(payload.fromTrackId ?? "");
      if (state.now && fromTrackId && state.now.id !== fromTrackId) return;
      const next = state.queue.shift() ?? null;
      if (next) {
        state.now = next;
        state.playing = true;
        state.startedAt = Date.now();
        state.posMs = 0;
        await systemMessage(room.id, `🎵 Up next: “${next.title}” — ${next.artist}`);
      } else {
        state.now = null;
        state.playing = false;
        state.startedAt = null;
        state.posMs = 0;
        await systemMessage(room.id, "⏹ The queue ran dry — search another song whenever you like.");
      }
      state.updatedBy = user.id;
      state.updatedAt = Date.now();
      await db.game.update({ where: { id: game.id }, data: { state: JSON.stringify(state) } });
      await broadcastState(room.id);
      return;
    }
    if (action === "toggle") {
      if (!state.now) return;
      if (state.playing) {
        state.posMs = clamp(Date.now() - (state.startedAt ?? Date.now()), 0, trackDurationMs(state.now));
        state.playing = false;
      } else {
        state.startedAt = Date.now() - state.posMs;
        state.playing = true;
      }
      state.updatedBy = user.id;
      state.updatedAt = Date.now();
      await db.game.update({ where: { id: game.id }, data: { state: JSON.stringify(state) } });
      await broadcastState(room.id);
      return;
    }
    if (action === "stop") {
      state.now = null;
      state.playing = false;
      state.startedAt = null;
      state.posMs = 0;
      state.updatedBy = user.id;
      state.updatedAt = Date.now();
      await db.game.update({ where: { id: game.id }, data: { state: JSON.stringify(state) } });
      await systemMessage(room.id, "⏹ The music stopped — the queue is still there whenever you're ready.");
      await broadcastState(room.id);
      return;
    }
    if (action === "close" || action === "end") {
      return MusicRoom.endGame(room, game);
    }
    throw new Error("unknown-action");
  },

  /** "End game" — silence the room, close the bubble, headphones on the hook. */
  async endGame(room: Room, game: Game) {
    return withLock(`game:${game.id}`, async () => {
      const fresh = await loadGame(game.id);
      if (!fresh || fresh.status === "done" || fresh.status === "closed") return;
      const state = MusicRoom.state(fresh);
      state.playing = false;
      state.now = null;
      state.startedAt = null;
      state.posMs = 0;
      state.updatedAt = Date.now();
      await db.game.update({ where: { id: game.id }, data: { status: "closed", state: JSON.stringify(state) } });
      await systemMessage(room.id, "🛑 Music Room closed — the headphones are back on the hook.");
      await broadcastState(room.id);
    });
  },
};

// ── dispatcher ────────────────────────────────────────────────

export const GameEngine = {
  async create(room: Room, user: User, type: GameType): Promise<Game> {
    if (type === "dual_doodle") return Doodle.create(room, user);
    if (type === "draw_rate") return DrawRate.create(room, user);
    return MusicRoom.create(room, user);
  },

  /** Any player can end any live game — both clients drop to the quiet state. */
  async endGame(room: Room, user: User, game: Game): Promise<void> {
    void user;
    if (game.type === "dual_doodle") return Doodle.endGame(room, game);
    if (game.type === "draw_rate") return DrawRate.endGame(room, game);
    if (game.type === "music_room") return MusicRoom.endGame(room, game);
  },

  async recover(room: Room) {
    const games = await db.game.findMany({ where: { roomId: room.id, status: { in: ["open", "live"] } } });
    for (const game of games) {
      // games retired from the suite — close them quietly
      if (!GAME_TYPES.includes(game.type as GameType)) {
        await db.game.update({ where: { id: game.id }, data: { status: "closed" } });
        continue;
      }
      if (game.type === "dual_doodle") {
        const state = JSON.parse(game.state) as DoodleState;
        if (state.phase === "live" && state.startedAt && Date.now() > state.startedAt + (DOODLE_SECONDS + 3) * 1000) {
          await Doodle.finalize(room.id, game.id);
          continue;
        }
        if (state.phase === "waiting" && Date.now() - game.createdAt.getTime() > 10 * 60_000) {
          Doodle.forgetStrokes(game.id);
          await db.game.update({ where: { id: game.id }, data: { status: "closed", state: JSON.stringify({ ...state, phase: "done" }) } });
          continue;
        }
      }
      if (game.type === "draw_rate") {
        const state = JSON.parse(game.state) as DrawRateState;
        if (state.phase === "drawing" && Date.now() > state.startedAt + (DRAW_SECONDS + 6) * 1000) {
          await DrawRate.toRating(room.id, game.id);
          continue;
        }
        if (state.phase === "rating" && Date.now() - game.createdAt.getTime() > 12 * 60_000) {
          await DrawRate.finalize(room.id, game.id);
          continue;
        }
      }
    }
  },

  async handleAction(room: Room, user: User, game: Game, action: string, payload: Record<string, unknown>) {
    if (action === "end") return GameEngine.endGame(room, user, game);
    if (game.type === "dual_doodle") return Doodle.action(room, user, game, action, payload);
    if (game.type === "draw_rate") return DrawRate.action(room, user, game, action, payload);
    if (game.type === "music_room") return MusicRoom.action(room, user, game, action, payload);
    throw new Error("unknown-game");
  },
};

// ── unlock announcements ──────────────────────────────────────

export async function checkUnlocks(roomId: string) {
  const room = await db.room.findUnique({ where: { id: roomId } });
  if (!room) return;
  if (room.gamesDone === 1) {
    await systemMessage(roomId, "Voice notes unlocked — the mic button is live in your composer.");
  }
  if (room.gamesDone === 3) {
    await systemMessage(roomId, "Reaction bursts unlocked — double-tap any message to make it rain.");
  }
}
