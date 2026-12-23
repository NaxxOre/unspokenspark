import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { saveBotToken, telegramStatus, rememberOrigin, setWebhookMode } from "@/lib/telegram";

// POST — one-time bot setup: validate a token via getMe, store it in the
// Setting table (survives restarts), then start the receive path:
//   · sandbox / VPS → the long-polling worker boots on its own
//   · serverless (Vercel) → register the webhook for THIS deploy URL right
//     here, so the bot works the second the token is saved. No cron, no
//     worker process — exactly what a serverless host can run.
export async function POST(req: NextRequest) {
  rememberOrigin(req);
  const body = (await req.json().catch(() => ({}))) as { token?: string };
  if (!body.token?.trim()) {
    return NextResponse.json({ ok: false, error: "Paste the token from @BotFather first." }, { status: 400 });
  }
  const res = await saveBotToken(body.token);
  if (!res.ok) return NextResponse.json(res, { status: 400 });

  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const isPublic = !!host && !host.startsWith("localhost") && !host.startsWith("127.");
  if (isPublic && host) {
    const origin = `https://${host}`;
    // deep links (invite buttons, claim links) must point back to this origin
    await db.setting
      .upsert({ where: { key: "app_origin" }, create: { key: "app_origin", value: origin }, update: { value: origin } })
      .catch(() => {});
    if (process.env.VERCEL) {
      const hook = await setWebhookMode(`${origin}/api/telegram/webhook`, process.env.TELEGRAM_WEBHOOK_SECRET).catch(() => ({ ok: false }));
      if (!hook.ok) {
        console.warn("[tg] webhook registration failed on setup:", hook);
      }
    }
  }
  return NextResponse.json({ ok: true, username: res.username });
}

// GET — status for the connect page / waiting screen (never leaks the token).
export async function GET() {
  const status = await telegramStatus();
  return NextResponse.json({
    configured: status.configured,
    username: status.bot?.username ?? status.savedUsername ?? null,
    polling: status.polling,
    botName: status.bot?.first_name ?? null,
  });
}
