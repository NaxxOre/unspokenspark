// ─────────────────────────────────────────────────────────────
// unspokenspark · Telegram bot core (REAL bot linking)
//
// How linking actually works now — like device linking:
//   1. the browser creates a LinkRequest row (a one-time bind code)
//   2. the user taps "Link my Telegram" → t.me/<their_bot>?start=bind_<code>
//   3. pressing START in the bot hits this server (polling or webhook)
//   4. the bot binds that Telegram account (by telegram user id —
//      no @username required) and replies "✅ linked" in the chat
//   5. the browser poll sees the claim, mints a session, redirects
//
// The bot token comes from the environment OR from the Setting table
// (pasted once into the in-app setup panel). Bot username is whatever
// getMe reports — deep links always use the real bot.
// ─────────────────────────────────────────────────────────────

import crypto from "crypto";
import { db } from "./db";
import { normalizeHandle } from "./session";

// Valid public host (optionally with port) — keeps garbage multi-hop header
// values like "http, https://…" out of every deep link the bot sends.
function cleanHost(raw: string): string {
  const first = (raw || "").split(",")[0].trim().toLowerCase();
  return /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{2,5})?$/.test(first) ? first : "";
}

export const BOT_USERNAME = "unspokenspark_bot"; // fallback until getMe tells us the real one

type G = typeof globalThis & {
  __sparkTg?: {
    cfg: { token: string; username: string; loaded: boolean; origin: string };
    pollStarted?: boolean;
    offset?: number;
    origin?: string;
  };
};

const gt = globalThis as G;
const st: NonNullable<G["__sparkTg"]> =
  gt.__sparkTg ??
  (gt.__sparkTg = {
    cfg: { token: "", username: "", loaded: false, origin: "" },
  });

// ── bot token resolution (env → Setting table) ───────────────

export async function ensureBotConfig(): Promise<{ token: string; username: string }> {
  if (st.cfg.loaded) return { token: st.cfg.token, username: st.cfg.username };
  st.cfg.loaded = true;
  let token = process.env.TELEGRAM_BOT_TOKEN ?? "";
  if (!token) {
    try {
      const row = await db.setting.findUnique({ where: { key: "bot_token" } });
      token = row?.value ?? "";
    } catch {
      token = "";
    }
  }
  let username = "";
  try {
    const row = await db.setting.findUnique({ where: { key: "bot_username" } });
    username = row?.value ?? "";
  } catch {
    username = "";
  }
  // a saved app origin (seeded at build time) is a hard fallback for deep links
  if (!st.cfg.origin) {
    try {
      const row = await db.setting.findUnique({ where: { key: "app_origin" } });
      if (row?.value) st.cfg.origin = row.value;
    } catch {
      // ignore
    }
  }
  st.cfg.token = token;
  st.cfg.username = username;
  return { token: st.cfg.token, username: st.cfg.username };
}

export function reloadBotConfig() {
  st.cfg.loaded = false;
  return ensureBotConfig();
}

/** Sync env-only check (kept for the boot guard). */
export function botConfigured(): boolean {
  return (process.env.TELEGRAM_BOT_TOKEN ?? "").length > 20 || (process.env.APP_URL ?? "").startsWith("https://");
}

/** Real availability: env token or a saved token, cached after first read. */
export async function botReady(): Promise<boolean> {
  const { token } = await ensureBotConfig();
  return token.length > 20;
}

export async function botUsername(): Promise<string> {
  const { username } = await ensureBotConfig();
  return username || BOT_USERNAME;
}

/** Public info for the UI — never includes the token. */
export async function botInfo(): Promise<{ configured: boolean; username: string }> {
  const ready = await botReady();
  return { configured: ready, username: await botUsername() };
}

/** Save a token pasted into the setup panel; validate it via getMe first. */
export async function saveBotToken(tokenRaw: string): Promise<{ ok: boolean; username?: string; error?: string }> {
  const token = tokenRaw.trim();
  if (!/^\d{5,}:[\w-]{20,}$/.test(token)) {
    return { ok: false, error: "That doesn't look like a bot token. In @BotFather it arrives as 123456789:AA… — paste the whole thing." };
  }
  let username: string;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(15_000) });
    const data = (await res.json()) as { ok: boolean; result?: { username?: string }; description?: string };
    if (!data.ok || !data.result?.username) {
      return { ok: false, error: `Telegram rejected that token (${data.description ?? "unknown error"}). Double-check it in @BotFather → /mybots → API Token.` };
    }
    username = data.result.username;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `Couldn't reach Telegram: ${e.message}` : "Couldn't reach Telegram." };
  }
  try {
    await db.setting.upsert({ where: { key: "bot_token" }, create: { key: "bot_token", value: token }, update: { value: token } });
    await db.setting.upsert({ where: { key: "bot_username" }, create: { key: "bot_username", value: username }, update: { value: username } });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `Database error: ${e.message}` : "Database error." };
  }
  st.cfg.token = token;
  st.cfg.username = username;
  st.cfg.loaded = true;
  ensurePolling();
  return { ok: true, username };
}

// ── low-level API call (never throws) ────────────────────────

async function tg(method: string, body?: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { token } = await ensureBotConfig();
  if (token.length <= 20) return { ok: false, error_code: 0, description: "bot-token-missing" };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(40_000),
    });
    return (await res.json()) as Record<string, unknown>;
  } catch (e) {
    console.error(`[tg] ${method} failed`, e instanceof Error ? e.message : e);
    return { ok: false };
  }
}

// ── origin capture (so bot buttons can link back to the app) ─

// Multi-hop proxies comma-join these headers ("http, https") — take the
// client-facing host and force https for any public host. A bad origin
// once poisoned EVERY link the bot sent; this stays defensive forever.
export function rememberOrigin(req: Request) {
  try {
    const host = cleanHost(req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "");
    if (!host) return;
    const isLocal = host.startsWith("localhost") || host.startsWith("127.");
    const origin = `${isLocal ? "http" : "https"}://${host}`;
    // keep the most recent non-localhost origin; fall back to localhost
    if (!st.origin || !origin.includes("localhost")) st.origin = origin;
  } catch {
    // headerless context — ignore
  }
}

export function getOrigin(): string {
  if (st.origin && /^https?:\/\//.test(st.origin)) return st.origin;
  if (st.cfg.origin && /^https?:\/\//.test(st.cfg.origin)) return st.cfg.origin;
  const envUrl = (process.env.APP_URL ?? "").trim();
  if (/^https?:\/\//.test(envUrl)) return envUrl.replace(/\/$/, "");
  return `http://localhost:${process.env.PORT ?? 3000}`;
}

// ── link requests (browser ↔ telegram device link) ───────────

export async function createLinkRequest(): Promise<string> {
  // opportunistically clear expired rows
  await db.linkRequest.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {});
  const code = crypto.randomUUID().replace(/\D/g, "").padEnd(8, "7").slice(0, 8);
  // 30 minutes — people get distracted between tapping the link and START
  await db.linkRequest.create({
    data: { code, claimed: false, expiresAt: new Date(Date.now() + 30 * 60_000) },
  });
  return code;
}

export async function getLinkRequest(code: string) {
  if (!code) return null;
  const lr = await db.linkRequest.findUnique({ where: { code } }).catch(() => null);
  if (!lr || lr.expiresAt.getTime() < Date.now()) return null;
  return lr;
}

// ── claim tokens (one-time room open links from the bot) ─────

// Stored in the DATABASE (not process memory): on serverless hosts the
// request that mints the claim and the request that redeems it usually run
// on different instances, so memory-only tokens would silently vanish.
async function createClaimToken(roomCode: string, tgUserId: string | undefined, username: string, displayName: string): Promise<string> {
  const token = crypto.randomUUID().replace(/-/g, "");
  await db.claimToken.create({
    data: {
      token,
      roomCode: roomCode.toUpperCase(),
      tgUserId: tgUserId ?? null,
      username,
      displayName,
      expiresAt: new Date(Date.now() + 15 * 60_000),
    },
  });
  // opportunistic sweep of expired rows
  await db.claimToken.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {});
  return token;
}

export async function popClaim(token: string) {
  if (!token) return null;
  const row = await db.claimToken.findUnique({ where: { token } }).catch(() => null);
  if (!row || row.expiresAt.getTime() < Date.now()) return null;
  await db.claimToken.delete({ where: { token } }).catch(() => {}); // one-time use
  return {
    roomCode: row.roomCode,
    tgUserId: row.tgUserId ?? undefined,
    username: row.username,
    displayName: row.displayName,
  };
}

/** Claim token for a KNOWN app user (nudges/invites) — one tap logs them in. */
export async function createClaimTokenForUser(roomCode: string, tgUserId: string | undefined, username: string, displayName: string): Promise<string> {
  return createClaimToken(roomCode.toUpperCase(), tgUserId, username, displayName);
}

// ── The Unknown Kitten copy bank ─────────────────────────────

const NUDGES = [
  `are u free?`,
  `hey… are u free right now?`,
  `are u free? the room feels empty.`,
  `psst — are u free?`,
];

const NUDGE_TAILS = [
  `the vibe misses you`,
  `your half of the room is cold`,
  `the candles are still lit`,
  `someone re-read your last message`,
  `the spark is flickering, not dying`,
];

export function roomLabel(code: string): string {
  return `SPARK-${code.toUpperCase()}`;
}

// ── outbound notifications ───────────────────────────────────

export async function sendNudge(chatId: string, roomCode: string, roomUrl: string) {
  const ask = NUDGES[Math.floor(Math.random() * NUDGES.length)];
  const tail = NUDGE_TAILS[Math.floor(Math.random() * NUDGE_TAILS.length)];
  return tg("sendMessage", {
    chat_id: chatId,
    text: `🐈‍⬛ The Unknown Kitten taps your shoulder…\n\n“${ask}”\n\n${tail} — room ${roomLabel(roomCode)}.`,
    reply_markup: {
      inline_keyboard: [[{ text: "🐾 Open the room", url: roomUrl }]],
    },
  });
}

/** Fired the moment the invited person claims the second seat — the private chat just went live. */
export async function sendSeatFilled(chatId: string, roomCode: string, roomUrl: string) {
  return tg("sendMessage", {
    chat_id: chatId,
    text: `🎉 Someone just stepped into your private chat!\n\nThe spark you sent out went live — room ${roomLabel(
      roomCode
    )} now has both seats filled. Their deck answers are landing on the other side, and only you two will ever see this room.`,
    reply_markup: {
      inline_keyboard: [[{ text: "🐾 Enter the private chat", url: roomUrl }]],
    },
  });
}

async function sendRoomClaim(chatId: string, from: TgUser, roomCode: string, seatOpen: boolean) {
  const claim = await createClaimToken(
    roomCode,
    String(from.id),
    normalizeHandle(from.username ?? "") || `tg${from.id}`,
    (from.first_name ?? "").trim() || normalizeHandle(from.username ?? "") || "spark"
  );
  const origin = getOrigin();
  const url = `${origin}/r/${roomCode.toUpperCase()}?claim=${claim}`;
  const label = roomLabel(roomCode);
  const text = seatOpen
    ? `🐈‍⬛ Found it. Room ${label} is waiting — the second seat is still open.\n\nTap below and it's yours: the room seals around you two, and nobody else gets in.`
    : `🐈‍⬛ Room ${label} exists — but its second seat was already claimed. Two seats only, no exceptions. Ask the creator for a fresh spark.`;
  return tg("sendMessage", {
    chat_id: chatId,
    text,
    reply_markup: {
      inline_keyboard: seatOpen ? [[{ text: `🐾 Claim the seat in ${label}`, url }]] : [],
    },
  });
}

// ── identity resolution (by telegram user id, @username optional) ──

type TgUser = { id: number; username?: string; first_name?: string; last_name?: string };
type TgUpdate = {
  update_id: number;
  message?: { chat: { id: number; type: string }; from?: TgUser; text?: string };
};

async function upsertTelegramUser(from: TgUser, chatId: string) {
  const tgUserId = String(from.id);
  const username = normalizeHandle(from.username ?? "");
  const displayName = [from.first_name, from.last_name].filter(Boolean).join(" ").trim() || username || `tg${from.id}`;

  let user = await db.user.findUnique({ where: { telegramUserId: tgUserId } });
  if (user) {
    // keep the profile fresh, keep their chosen display name if they edited it in-app
    const patch: Record<string, unknown> = { telegramChatId: chatId, telegramVerified: true };
    if (!user.displayName || user.displayName === user.telegramUsername || user.telegramUsername.startsWith("tg")) {
      patch.displayName = displayName;
    }
    if (username && user.telegramUsername !== username) patch.telegramUsername = username;
    user = await db.user.update({ where: { id: user.id }, data: patch });
    return user;
  }

  // no user row for this Telegram account yet — adopt an earlier unverified
  // row created by name-only connecting when the handles line up, else create
  if (username) {
    const existing = await db.user.findUnique({ where: { telegramUsername: username } });
    if (existing && !existing.telegramUserId) {
      return db.user.update({
        where: { id: existing.id },
        data: { telegramUserId: tgUserId, telegramChatId: chatId, telegramVerified: true, displayName: existing.displayName || displayName },
      });
    }
  }

  const handle = username || `tg${from.id}`;
  return db.user.create({
    data: {
      telegramUsername: handle,
      telegramUserId: tgUserId,
      telegramChatId: chatId,
      telegramVerified: true,
      displayName,
    },
  });
}

// ── update processing (shared by polling + webhook) ──────────

export async function handleUpdate(update: TgUpdate): Promise<void> {
  const msg = update.message;
  if (!msg || !msg.from) return;
  const chatId = String(msg.chat.id);
  const from = msg.from;
  const text = (msg.text ?? "").trim();

  if (!text.startsWith("/")) {
    await tg("sendMessage", {
      chat_id: chatId,
      text: `🐈‍⬛ meow. I'm the Unknown Kitten of unspokenspark.\n\nI carry sealed rooms, nudges and account links — I don't do small talk either.\n\nOpen the site to send your first vibe deck: ${getOrigin()}`,
    });
    return;
  }

  const [cmd, ...rest] = text.split(/\s+/);
  const payload = rest.join(" ").trim();

  if (cmd === "/start") {
    // ── device link: /start bind_<code> ──────────────────────
    if (payload.startsWith("bind_")) {
      const code = payload.slice(5);
      const lr = await getLinkRequest(code);
      if (!lr) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: `🐾 That link code expired or never existed. Go back to the site and tap "Link my Telegram" again — it takes 20 seconds.`,
        });
        return;
      }
      const user = await upsertTelegramUser(from, chatId);
      await db.linkRequest.update({
        where: { code },
        data: {
          claimed: true,
          userId: user.id,
          tgUserId: String(from.id),
          tgChatId: chatId,
          tgUsername: normalizeHandle(from.username ?? ""),
          displayName: user.displayName,
        },
      }).catch(() => {});
      await tg("sendMessage", {
        chat_id: chatId,
        text: `✅ Linked, ${user.displayName}.\n\nThis Telegram account is now bound to your spark account — like a trusted device. Room invites, nudges and “are u free?” pings land right here.\n\nTap the button below — the site completes the connection by itself, in ANY tab or window. No back-and-forth needed.`,
        reply_markup: {
          inline_keyboard: [[{ text: "🐾 Finish connecting on unspokenspark", url: `${getOrigin()}/connect?bind=${code}` }]],
        },
      });
      return;
    }

    // ── room invite: /start join_<code> ──────────────────────
    if (payload.startsWith("join_")) {
      const code = payload.slice(5).toUpperCase();
      const room = await db.room.findUnique({ where: { code } });
      if (!room) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: `🐾 I sniffed around — no room called ${roomLabel(code)} exists. Double-check the invite.`,
        });
        return;
      }
      const seatOpen = !room.inviteeId && room.status === "waiting";
      // The seat can be reserved for ONE Telegram username — nobody else.
      if (seatOpen && room.inviteeHandle && normalizeHandle(from.username ?? "") !== room.inviteeHandle) {
        const mine = normalizeHandle(from.username ?? "");
        await tg("sendMessage", {
          chat_id: chatId,
          text: `🐾 Room ${roomLabel(code)} is reserved for @${room.inviteeHandle} only.${
            mine
              ? ` You're @${mine} — close, but not the spark.`
              : " Your Telegram account doesn't carry a username, so I can't verify you — set one in Telegram → Settings → Username and try again."
          }`,
        });
        return;
      }
      await sendRoomClaim(chatId, from, room.code, seatOpen);
      return;
    }

    // ── plain /start — always answer, and make it useful ─────
    const linked = await db.user.findFirst({ where: { OR: [{ telegramChatId: chatId }, { telegramUserId: String(from.id) }] } });
    await tg("sendMessage", {
      chat_id: chatId,
      text: linked
        ? `🐈‍⬛ You're linked as ${linked.displayName} — rooms, nudges and invites all land here.\n\nOpen the site: ${getOrigin()}`
        : `🐈‍⬛ Hey ${from.first_name ?? "there"} — I'm the Unknown Kitten of unspokenspark.\n\nI haven't linked you to a spark account yet. Open the site, tap “Link my Telegram”, and press START here again — one tap, done.`,
      reply_markup: {
        inline_keyboard: [[{ text: "🐾 Open unspokenspark", url: getOrigin() }]],
      },
    });
    return;
  }

  if (cmd === "/help") {
    await tg("sendMessage", {
      chat_id: chatId,
      text: `🐈‍⬛ Things I do:\n\n• link your Telegram account to the site (device-linking, one tap)\n• carry sealed room invites\n• nudge you when a spark misses you (“are u free?”)\n\nThat's it. I keep the rest unspoken.`,
    });
    return;
  }

  await tg("sendMessage", {
    chat_id: chatId,
    text: `🐈‍⬛ unspoken words only, please. Try /help.`,
  });
}

// ── Telegram WebApp initData (auto-detect inside Telegram) ───

type WebAppUser = { id: number; username?: string; first_name?: string; last_name?: string };
type WebAppPayload = Record<string, string> & { user?: string; hash?: string };

/**
 * Verify Telegram WebApp initData per spec: secret = HMAC_SHA256("WebAppData", botToken),
 * hash = HMAC_SHA256(secret, sorted data-check-string).
 * When no bot token is configured the signature cannot be checked — we then
 * accept the payload but flag verified=false.
 */
export async function verifyWebAppInitData(initData: string): Promise<{
  ok: boolean;
  verified: boolean;
  username?: string;
  displayName?: string;
  chatId?: string;
  tgUserId?: string;
}> {
  try {
    const params = Object.fromEntries(new URLSearchParams(initData).entries()) as WebAppPayload;
    const { token } = await ensureBotConfig();
    let verified = false;
    if (token.length > 20 && params.hash) {
      const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
      const checkString = Object.keys(params)
        .filter((k) => k !== "hash")
        .sort()
        .map((k) => `${k}=${params[k]}`)
        .join("\n");
      const hash = crypto.createHmac("sha256", secret).update(checkString).digest("hex");
      verified = hash === params.hash;
      if (!verified) return { ok: false, verified: false };
    }
    const u = params.user ? (JSON.parse(params.user) as WebAppUser) : null;
    if (!u) return { ok: false, verified };
    const username = normalizeHandle(u.username ?? "");
    const displayName = [u.first_name, u.last_name].filter(Boolean).join(" ").trim();
    return { ok: true, verified, username: username || undefined, displayName, chatId: String(u.id), tgUserId: String(u.id) };
  } catch {
    return { ok: false, verified: false };
  }
}

// ── long-polling worker (works without a public webhook URL) ─

export function startTelegramPolling() {
  if (st.pollStarted) return;
  st.pollStarted = true;
  console.log("[tg] long-polling worker started");

  const loop = async () => {
    // small delay so the dev server finishes booting first
    await new Promise((r) => setTimeout(r, 1500));
    while (st.pollStarted) {
      try {
        const { token } = await ensureBotConfig();
        if (token.length <= 20) {
          await new Promise((r) => setTimeout(r, 4_000)); // no token yet — idle
          continue;
        }
        // If a webhook is registered, Telegram is already delivering updates —
        // long-polling would just 409-loop against it. Stand down.
        if (st.offset === undefined) {
          const hook = await tg("getWebhookInfo");
          const hookUrl = String((hook.result as { url?: string } | undefined)?.url ?? "");
          if (hook.ok && hookUrl) {
            console.log(`[tg] webhook active (${hookUrl}) — polling standing down`);
            st.pollStarted = false;
            return;
          }
        }
        const res = await tg("getUpdates", {
          offset: st.offset ?? 0,
          timeout: 25,
          allowed_updates: ["message"],
        });
        if (res.ok) {
          const updates = (res.result ?? []) as TgUpdate[];
          for (const u of updates) {
            st.offset = (u.update_id ?? 0) + 1;
            try {
              await handleUpdate(u);
            } catch (e) {
              console.error("[tg] update handling failed", e);
            }
          }
        } else {
          const desc = String(res.description ?? "");
          if (desc.includes("Conflict")) {
            console.warn("[tg] webhook conflict — sleeping 30s (switch to webhook mode or delete the webhook)");
            await new Promise((r) => setTimeout(r, 30_000));
          } else if (desc.includes("Terminated")) {
            await new Promise((r) => setTimeout(r, 3_000));
          } else if (desc.includes("Unauthorized")) {
            console.warn("[tg] token rejected — waiting for a fresh one");
            st.cfg.loaded = false;
            await new Promise((r) => setTimeout(r, 8_000));
          } else {
            console.warn("[tg] getUpdates error:", desc || res);
            await new Promise((r) => setTimeout(r, 5_000));
          }
        }
      } catch {
        await new Promise((r) => setTimeout(r, 3_000));
      }
    }
  };
  void loop();
}

/** Start polling iff a token is available (boot + after setup). */
export async function ensurePolling(): Promise<boolean> {
  if (process.env.VERCEL) return false;
  if (st.pollStarted) return true;
  const ready = await botReady();
  if (!ready) return false;
  startTelegramPolling();
  return true;
}

export function stopTelegramPolling() {
  st.pollStarted = false;
}

export async function telegramStatus() {
  const { token, username } = await ensureBotConfig();
  const me = token ? await tg("getMe") : { ok: false };
  const hook = token ? await tg("getWebhookInfo") : { ok: false };
  return {
    configured: token.length > 20,
    bot: me.ok ? (me.result as { username?: string; first_name?: string }) : null,
    savedUsername: username || null,
    polling: st.pollStarted,
    webhook: hook.ok ? (hook.result as Record<string, unknown>) : null,
    origin: getOrigin(),
  };
}

export async function setWebhookMode(url: string, secret?: string) {
  const res = await tg("setWebhook", {
    url,
    secret_token: secret || undefined,
    allowed_updates: ["message"],
    drop_pending_updates: false,
  });
  if (res.ok) stopTelegramPolling();
  return res;
}

export async function setPollMode() {
  const res = await tg("deleteWebhook", { drop_pending_updates: false });
  setTimeout(() => {
    stopTelegramPolling();
    startTelegramPolling();
  }, 100);
  return res;
}

// typed helper for the routes that need an update shape
export type { TgUpdate, TgUser };
