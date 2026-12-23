import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessRoom } from "@/lib/room";

// Creator-only: delete the chat. Rooms live forever until exactly this
// happens — the chat id dies with it (hard delete, cascade wipes
// messages, games, memories).
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });
  const { room, role } = access;
  if (role !== "creator") {
    return NextResponse.json({ error: "Only the spark who created this room can delete it." }, { status: 403 });
  }

  // hard delete — the other seat's next poll gets a 404 and shows the
  // "room was deleted" notice on its own
  await db.room.delete({ where: { id: room.id } });
  return NextResponse.json({ ok: true });
}
