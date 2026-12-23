import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessRoom, buildRoomState, broadcastState } from "@/lib/room";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) {
    return NextResponse.json({ error: access.reason, blocked: access.blocked ?? false }, { status: access.code });
  }
  let { room } = access;
  const { user, role } = access;

  // Claim the designated seat as soon as the right person walks in.
  if (role === "invitee" && !room.inviteeId) {
    room = await db.room.update({ where: { id: room.id }, data: { inviteeId: user.id } });
    await broadcastState(room.id);
  }

  const state = await buildRoomState(room, user, role);
  return NextResponse.json(state);
}
