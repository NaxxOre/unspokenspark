import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { popClaim, rememberOrigin } from "@/lib/telegram";
import { createSessionFor } from "@/lib/session";

// One-time "open the sealed room" link from the bot: /r/<code>?claim=<token>
// Exchanges the claim for a session bound to the Telegram account that
// messaged the bot — then the room's whitelist check takes over.
export async function POST(req: NextRequest) {
  rememberOrigin(req);
  const body = (await req.json().catch(() => ({}))) as { token?: string };
  const claim = body.token ? await popClaim(body.token) : null;
  if (!claim) return NextResponse.json({ error: "That link burned out — ask for a fresh invite." }, { status: 400 });

  // the Telegram account is the identity — by user id first, handle second
  let user = claim.tgUserId ? await db.user.findUnique({ where: { telegramUserId: claim.tgUserId } }) : null;
  if (!user) {
    const handle = claim.username?.trim().toLowerCase();
    if (handle) user = await db.user.findUnique({ where: { telegramUsername: handle } });
  }
  if (!user) {
    const handle = claim.username?.trim().toLowerCase() || `tg${claim.tgUserId ?? Date.now()}`;
    user = await db.user.create({
      data: {
        telegramUsername: handle,
        telegramUserId: claim.tgUserId ?? null,
        telegramVerified: !!claim.tgUserId,
        displayName: claim.displayName || handle,
      },
    });
  }

  const room = await db.room.findUnique({ where: { code: claim.roomCode.toUpperCase() } });
  if (!room) return NextResponse.json({ error: "That room is gone." }, { status: 404 });

  await createSessionFor(user.id);
  return NextResponse.json({ ok: true, redirect: `/r/${room.code}` });
}
