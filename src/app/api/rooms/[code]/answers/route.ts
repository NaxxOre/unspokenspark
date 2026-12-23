import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessRoom, cardDef, broadcastState, addMemory } from "@/lib/room";
import { compareAnswers, answerLabel, answerParts } from "@/lib/content";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });
  const { room, user, role } = access;
  // The invitee answers on the way in; the creator can (re)lock their side
  // while the second seat is still open — e.g. after a deck refresh.
  if (role === "creator" && (room.status !== "waiting" || room.inviteeId)) {
    return NextResponse.json({ error: "Your side is sealed — the room already has its two people." }, { status: 403 });
  }
  if (room.status !== "waiting") {
    return NextResponse.json({ error: "The deck is already locked." }, { status: 409 });
  }

  const body = (await req.json().catch(() => ({}))) as { cardId?: string; value?: string };
  const card = body.cardId ? await db.deckCard.findUnique({ where: { id: body.cardId } }) : null;
  if (!card || card.roomId !== room.id || typeof body.value !== "string") {
    return NextResponse.json({ error: "bad-card" }, { status: 400 });
  }

  const answer = await db.cardAnswer.upsert({
    where: { cardId_userId: { cardId: card.id, userId: user.id } },
    create: { roomId: room.id, cardId: card.id, userId: user.id, value: body.value },
    update: { value: body.value },
  });

  // Two-way reveal data: their side lands next to yours when both have answered.
  const partnerId = role === "invitee" ? room.creatorId : room.inviteeId;
  const partnerAnswer = partnerId
    ? await db.cardAnswer.findUnique({ where: { cardId_userId: { cardId: card.id, userId: partnerId } } })
    : null;
  let flip: {
    mine: string;
    theirs: string;
    mineLabel: string;
    theirsLabel: string;
  } | null = null;
  if (partnerAnswer) {
    flip = {
      mine: body.value,
      theirs: partnerAnswer.value,
      mineLabel: answerLabel(cardDef(card), body.value),
      theirsLabel: answerLabel(cardDef(card), partnerAnswer.value),
    };
    // discovery note for the capsule — a shared answer is worth remembering,
    // never a scored "match"
    const cmp = compareAnswers(cardDef(card), body.value, partnerAnswer.value);
    if (cmp.matched && card.kind !== "slider") {
      const mineParts = answerParts(cardDef(card), body.value);
      const theirParts = answerParts(cardDef(card), partnerAnswer.value);
      const shared = mineParts.find((p) => theirParts.includes(p));
      if (shared) {
        await addMemory(
          room.id,
          "same",
          "heart",
          `Same answer · ${card.prompt}`,
          `You both said “${shared}”`
        );
      }
    }
  }

  await broadcastState(room.id);
  return NextResponse.json({ ok: true, answerId: answer.id, flip });
}
