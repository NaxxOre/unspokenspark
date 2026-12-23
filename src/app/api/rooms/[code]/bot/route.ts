import { NextRequest, NextResponse } from "next/server";
import { accessRoom, broadcastState } from "@/lib/room";
import { adoptBot } from "@/lib/kittenBot";

/** Creator-only: seat The Unknown Kitten as the demo partner (sandbox preview). */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });
  if (access.role !== "creator") {
    return NextResponse.json({ error: "Only the room creator can invite the kitten." }, { status: 403 });
  }
  const ok = await adoptBot(access.room.id);
  if (!ok) {
    return NextResponse.json({ error: "The kitten only seats empty, waiting rooms — and only once." }, { status: 409 });
  }
  await broadcastState(access.room.id);
  return NextResponse.json({ ok: true });
}
