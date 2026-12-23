import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessRoom, broadcastState, systemMessage } from "@/lib/room";
import { GameEngine, NEEDS_BOTH, GAME_META, type GameType } from "@/lib/gameEngine";
import { botConsider } from "@/lib/kittenBot";
import { rememberOrigin } from "@/lib/telegram";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  rememberOrigin(req);
  const { code } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });
  const { room, user } = access;
  if (room.status !== "active") {
    return NextResponse.json({ error: "Games unlock after the vibe deck." }, { status: 409 });
  }

  const body = (await req.json().catch(() => ({}))) as { type?: string };
  const type = body.type as GameType;
  if (!type || !(type in GAME_META)) {
    return NextResponse.json({ error: "unknown-game" }, { status: 400 });
  }

  const open = await db.game.findFirst({
    where: { roomId: room.id, type, status: { in: ["open", "live"] } },
  });
  if (open) {
    // The game is already live — instead of a dead "already open" error,
    // drop a fresh anchor at the newest end of the thread so its bubble
    // shows up where the chat is looking right now.
    await systemMessage(room.id, GAME_META[type].title, "game", { gameId: open.id, type });
    await broadcastState(room.id);
    return NextResponse.json({ ok: true, gameId: open.id, reanchored: true });
  }

  if (NEEDS_BOTH.includes(type) && !room.inviteeId) {
    return NextResponse.json({ error: "This game needs both sparks in the room." }, { status: 409 });
  }

  const game = await GameEngine.create(room, user, type);
  await systemMessage(room.id, GAME_META[type].title, "game", { gameId: game.id, type });
  await broadcastState(room.id);

  // demo kitten joins the table and plays
  if (room.demo) void botConsider(room.id, game.id);

  return NextResponse.json({ ok: true, gameId: game.id });
}
