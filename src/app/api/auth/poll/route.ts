import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getLinkRequest, rememberOrigin } from "@/lib/telegram";
import { createSessionFor } from "@/lib/session";

// The connect page polls this while the user presses START in the bot.
// Once the bot confirmed the device link, we mint a session for the same
// browser and tell it who just linked.
export async function GET(req: NextRequest) {
  rememberOrigin(req);
  const code = (req.nextUrl.searchParams.get("bind") ?? "").trim();
  const lr = await getLinkRequest(code);
  if (!lr || !lr.claimed || !lr.userId) return NextResponse.json({ ok: false });

  const user = await db.user.findUnique({ where: { id: lr.userId } });
  if (!user) return NextResponse.json({ ok: false });

  await createSessionFor(user.id);
  return NextResponse.json({
    ok: true,
    user: { displayName: user.displayName, telegramUsername: user.telegramUsername },
    redirect: "/",
  });
}
