import { NextRequest, NextResponse } from "next/server";
import { accessRoom, clearTyping, setTyping } from "@/lib/room";

// Fire-and-forget typing ping — lights "they're typing" in the database for
// ~3.5s, so the other seat's next poll shows the bubbling hearts.
export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });

  const body = (await req.json().catch(() => ({}))) as { active?: boolean };
  if (body.active === false) await clearTyping(access.room.id, access.user.id);
  else await setTyping(access.room.id, access.user.id);
  return NextResponse.json({ ok: true });
}
