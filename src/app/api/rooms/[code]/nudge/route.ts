import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessRoom, broadcastState, systemMessage } from "@/lib/room";
import { NUDGE_COOLDOWN_MS } from "@/lib/content";
import { createClaimTokenForUser, getOrigin, rememberOrigin, sendNudge } from "@/lib/telegram";

// The paw button — The Unknown Kitten flies to their Telegram and asks
// "are u free?". Works in-app even if Telegram isn't linked yet.
export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  rememberOrigin(req);
  const { code } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });
  const { room, user, role } = access;
  if (room.status !== "active") {
    return NextResponse.json({ error: "Nudges start once the room is open." }, { status: 409 });
  }

  // one kitten per minute
  const since = room.nudgeAt ? Date.now() - room.nudgeAt.getTime() : Infinity;
  if (since < NUDGE_COOLDOWN_MS) {
    return NextResponse.json({ ok: false, waitMs: NUDGE_COOLDOWN_MS - since }, { status: 429 });
  }

  const partnerId = role === "creator" ? room.inviteeId : room.creatorId;
  const partner = partnerId ? await db.user.findUnique({ where: { id: partnerId } }) : null;

  let delivered = false;
  if (partner?.telegramChatId) {
    const origin = getOrigin();
    const claim = await createClaimTokenForUser(room.code, partner.telegramUserId ?? undefined, partner.telegramUsername, partner.displayName);
    const url = claim ? `${origin}/r/${room.code}?claim=${claim}` : `${origin}/r/${room.code}`;
    const res = await sendNudge(partner.telegramChatId, room.code, url);
    delivered = res.ok === true;
  }

  await db.room.update({ where: { id: room.id }, data: { nudgeAt: new Date(), lastActivityAt: new Date() } });

  // anonymity: the in-chat nudge line NEVER names the other account —
  // identities stay "Spark A / Spark B" until the reveal, even here.
  const catLine = delivered
    ? `🐾 The Unknown Kitten flew to your spark with a nudge — “are u free?”`
    : `🐾 You nudged your spark — the kitten is on it. (Their Telegram isn't linked yet, so the nudge waits here.)`;

  const msg = await systemMessage(room.id, catLine, "nudge", { delivered });
  await broadcastState(room.id);
  return NextResponse.json({ ok: true, delivered, messageId: msg.id });
}
