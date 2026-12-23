import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createSessionFor } from "@/lib/session";
import { verifyWebAppInitData } from "@/lib/telegram";

// Connect when the site is opened INSIDE Telegram (WebApp): the SDK hands
// us signed initData — verify it, bind the account by telegram user id,
// and log in. No typing anywhere.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { initData?: string };
  if (!body.initData) return NextResponse.json({ error: "No Telegram payload." }, { status: 400 });

  const parsed = await verifyWebAppInitData(body.initData);
  if (!parsed.ok || !parsed.tgUserId) {
    return NextResponse.json({ error: "Couldn't verify Telegram. Connect through the bot instead." }, { status: 401 });
  }

  const displayName = parsed.displayName?.trim() || parsed.username || `tg${parsed.tgUserId}`;
  const handle = parsed.username || `tg${parsed.tgUserId}`;

  let user = await db.user.findUnique({ where: { telegramUserId: parsed.tgUserId } });
  if (!user) {
    const byHandle = await db.user.findUnique({ where: { telegramUsername: handle } });
    if (byHandle && !byHandle.telegramUserId) {
      user = await db.user.update({
        where: { id: byHandle.id },
        data: {
          telegramUserId: parsed.tgUserId,
          telegramChatId: parsed.chatId ?? byHandle.telegramChatId,
          telegramVerified: parsed.verified,
        },
      });
    } else {
      user = await db.user.create({
        data: {
          telegramUsername: handle,
          telegramUserId: parsed.tgUserId,
          telegramChatId: parsed.chatId ?? null,
          telegramVerified: parsed.verified,
          displayName,
        },
      });
    }
  } else if (parsed.chatId && user.telegramChatId !== parsed.chatId) {
    user = await db.user.update({ where: { id: user.id }, data: { telegramChatId: parsed.chatId } });
  }

  await createSessionFor(user.id);
  return NextResponse.json({
    ok: true,
    user: { id: user.id, telegramUsername: user.telegramUsername, displayName: user.displayName },
    detected: true,
  });
}
