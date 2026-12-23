import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessRoom, broadcastState } from "@/lib/room";
import { GameEngine } from "@/lib/gameEngine";
import { botConsider } from "@/lib/kittenBot";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string; id: string }> }) {
  const { code, id } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });
  const { room, user } = access;

  const game = await db.game.findUnique({ where: { id } });
  if (!game || game.roomId !== room.id) return NextResponse.json({ error: "no-game" }, { status: 404 });
  if (game.status === "done" || game.status === "closed") {
    return NextResponse.json({ error: "game-over" }, { status: 409 });
  }

  const body = (await req.json().catch(() => ({}))) as { action?: string; payload?: Record<string, unknown> };
  if (!body.action) return NextResponse.json({ error: "no-action" }, { status: 400 });

  try {
    await GameEngine.handleAction(room, user, game, body.action, body.payload ?? {});
    await broadcastState(room.id);
    // demo kitten reacts to whatever just happened
    if (room.demo) void botConsider(room.id, game.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "error";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
