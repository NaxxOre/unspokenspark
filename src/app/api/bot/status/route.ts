import { NextResponse } from "next/server";
import { telegramStatus } from "@/lib/telegram";

// Public bot status: is a real bot connected, and what's its username?
// Used by the connect page and the invite screen to build deep links.
export async function GET() {
  const status = await telegramStatus();
  return NextResponse.json({
    configured: status.configured,
    username: status.bot?.username ?? status.savedUsername ?? null,
    polling: status.polling,
    botName: status.bot?.first_name ?? null,
  });
}
