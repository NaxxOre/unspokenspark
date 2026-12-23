import { cookies } from "next/headers";
import crypto from "crypto";
import { db } from "./db";
import type { User } from "@prisma/client";

const COOKIE = "spark_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

export async function getSessionUser(): Promise<User | null> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return null;
  const sess = await db.authSession.findUnique({
    where: { token },
    include: { user: true },
  });
  return sess?.user ?? null;
}

export async function createSessionFor(userId: string): Promise<void> {
  const token = crypto.randomBytes(24).toString("hex");
  await db.authSession.create({ data: { token, userId } });
  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: MAX_AGE,
    path: "/",
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) {
    await db.authSession.deleteMany({ where: { token } });
  }
  store.delete(COOKIE);
}

/**
 * Telegram connect — sandbox build.
 *
 * The production flow uses the official Telegram Login Widget: the widget
 * posts a signed payload that the server verifies with the bot token via
 * HMAC-SHA256 over "hash=data_check_string" (see verifyTelegramPayload below).
 * In this sandbox there is no registered bot/domain, so we run a faithful
 * simulation of the same flow; the gating logic (exact-handle room lock) is
 * identical either way.
 */
export function verifyTelegramPayload(payload: Record<string, string>, botToken: string): boolean {
  const secret = crypto.createHash("sha256").update(botToken).digest();
  const checkString = Object.keys(payload)
    .filter((k) => k !== "hash")
    .sort()
    .map((k) => `${k}=${payload[k]}`)
    .join("\n");
  const hash = crypto.createHmac("sha256", secret).update(checkString).digest("hex");
  return hash === payload.hash;
}
