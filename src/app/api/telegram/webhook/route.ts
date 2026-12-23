import { NextRequest, NextResponse } from "next/server";
import { handleUpdate, rememberOrigin, telegramStatus, setWebhookMode, setPollMode, type TgUpdate } from "@/lib/telegram";

// Telegram pushes updates here when webhook mode is active.
export async function POST(req: NextRequest) {
  rememberOrigin(req);
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret) {
    const got = req.headers.get("x-telegram-bot-api-secret-token");
    if (got !== secret) return NextResponse.json({ ok: false }, { status: 401 });
  }
  const update = (await req.json().catch(() => null)) as TgUpdate | null;
  if (!update) return NextResponse.json({ ok: true });
  try {
    await handleUpdate(update);
  } catch (e) {
    console.error("[tg webhook]", e);
  }
  return NextResponse.json({ ok: true });
}

// Status / mode switching (handy for testing and for going public later).
export async function GET(req: NextRequest) {
  rememberOrigin(req);
  return NextResponse.json(await telegramStatus());
}

export async function PUT(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { mode?: string; url?: string };
  if (body.mode === "webhook" && body.url) {
    const res = await setWebhookMode(body.url, process.env.TELEGRAM_WEBHOOK_SECRET);
    return NextResponse.json({ ok: res.ok, result: res.result, description: res.description ?? null });
  }
  if (body.mode === "poll") {
    const res = await setPollMode();
    return NextResponse.json({ ok: res.ok, polling: true });
  }
  return NextResponse.json({ error: "mode must be webhook(+url) or poll" }, { status: 400 });
}
