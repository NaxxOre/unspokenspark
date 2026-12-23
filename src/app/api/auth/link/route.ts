import { NextRequest, NextResponse } from "next/server";
import { botReady, botUsername, createLinkRequest, rememberOrigin } from "@/lib/telegram";

// ─────────────────────────────────────────────────────────────
// Start a device link: the browser gets a one-time code and the
// deep link that opens the real bot with it pre-loaded. No name
// typing, no @username hunting — the account is whatever presses
// START in the bot chat. Identity (display name, handle) comes
// straight from the Telegram profile afterwards.
// ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  rememberOrigin(req);
  const ready = await botReady();
  if (!ready) {
    return NextResponse.json(
      { error: "bot-not-configured", hint: "The Telegram bot isn't connected yet — set it up first (one-time)." },
      { status: 503 }
    );
  }
  const code = await createLinkRequest();
  const username = await botUsername();
  return NextResponse.json({
    ok: true,
    code,
    botUsername: username,
    tgLink: `https://t.me/${username}?start=bind_${code}`,
  });
}
