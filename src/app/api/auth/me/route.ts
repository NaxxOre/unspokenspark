import { NextResponse } from "next/server";
import { getSessionUser, normalizeHandle } from "@/lib/session";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ user: null });
  return NextResponse.json({
    user: {
      id: user.id,
      telegramUsername: normalizeHandle(user.telegramUsername),
      displayName: user.displayName,
    },
  });
}
