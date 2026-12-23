import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessRoom, broadcastState, systemMessage, addMemory, cardDef } from "@/lib/room";
import { compareAnswers, computeSpark } from "@/lib/content";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });
  const { room } = access;
  if (room.status !== "active") {
    return NextResponse.json({ error: "not-active" }, { status: 409 });
  }

  // Eligibility: the reveal unlocks at a 4+ card match or spark >= 80.
  const [cards, answers, msgCount] = await Promise.all([
    db.deckCard.findMany({ where: { roomId: room.id } }),
    db.cardAnswer.findMany({ where: { roomId: room.id } }),
    db.message.count({ where: { roomId: room.id, kind: "text" } }),
  ]);
  const byCard = new Map<string, { mine?: string; theirs?: string }>();
  for (const a of answers) {
    const slot = byCard.get(a.cardId) ?? {};
    if (a.userId === room.creatorId) slot.mine = a.value;
    else slot.theirs = a.value;
    byCard.set(a.cardId, slot);
  }
  const matched = cards.filter((c) => {
    const s = byCard.get(c.id);
    if (!s?.mine || !s?.theirs) return false;
    return compareAnswers(cardDef(c), s.mine, s.theirs).matched;
  }).length;
  const spark = computeSpark(matched, room.gamesDone, msgCount);
  if (!spark.revealAvailable) {
    return NextResponse.json({ error: "locked", hint: "Match more cards or play more games to unlock the reveal." }, { status: 403 });
  }

  if (!room.revealShown) {
    const [creator, invitee] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { id: room.creatorId } }),
      room.inviteeId
        ? db.user.findUniqueOrThrow({ where: { id: room.inviteeId } })
        : Promise.resolve(null),
    ]);
    await db.room.update({ where: { id: room.id }, data: { revealShown: true } });
    await systemMessage(room.id, "The big reveal is here — masks off.", "reveal", {
      creator: { displayName: creator.displayName, handle: creator.telegramUsername },
      invitee: invitee
        ? { displayName: invitee.displayName, handle: invitee.telegramUsername }
        : null,
    });
    await addMemory(room.id, "reveal", "gift", "The big reveal", "Masks off — real names shown.");
    await broadcastState(room.id);
  }
  return NextResponse.json({ ok: true });
}
