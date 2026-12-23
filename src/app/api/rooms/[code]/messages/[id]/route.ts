import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessRoom } from "@/lib/room";

// Delete a message — Telegram rules: you can only take back your own.
// The bubble becomes a tombstone ("This message was deleted") instead of
// vanishing, so replies to it still make sense.
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ code: string; id: string }> }) {
  const { code, id } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });
  const { room, user } = access;

  const msg = await db.message.findUnique({ where: { id } });
  if (!msg || msg.roomId !== room.id) return NextResponse.json({ error: "bad-message" }, { status: 404 });
  if (!msg.senderId || msg.senderId !== user.id) {
    return NextResponse.json({ error: "only-your-own" }, { status: 403 });
  }

  const meta = msg.meta ? JSON.parse(msg.meta) : {};
  meta.deleted = true;
  delete meta.reactions;
  delete meta.reactionsBy;

  await db.message.update({
    where: { id: msg.id },
    data: { content: "", meta: JSON.stringify(meta) },
  });

  return NextResponse.json({ ok: true });
}
