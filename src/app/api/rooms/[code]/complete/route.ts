import { NextRequest, NextResponse } from "next/server";
import { accessRoom, completeRoom } from "@/lib/room";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });
  if (access.role !== "invitee") {
    return NextResponse.json({ error: "Only the invited spark can unlock the room." }, { status: 403 });
  }
  await completeRoom(access.room);
  return NextResponse.json({ ok: true });
}
