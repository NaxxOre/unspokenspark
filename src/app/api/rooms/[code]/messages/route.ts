import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessRoom, clearTyping, refreshSpark } from "@/lib/room";
import { botUserId } from "@/lib/botUser";
import { botChatReply } from "@/lib/kittenBot";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const access = await accessRoom(code.toUpperCase());
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: access.code });
  const { room, user } = access;
  if (room.status !== "active") {
    return NextResponse.json({ error: "The room opens after the deck." }, { status: 409 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    kind?: string;
    content?: string;
    meta?: Record<string, unknown>;
    messageId?: string;
    emoji?: string;
    replyTo?: { id?: string; snippet?: string };
  };

  // ── reaction on an existing message (Telegram-style: tap to add, tap again to take back) ──
  if (body.kind === "reaction" && body.messageId && body.emoji) {
    const msg = await db.message.findUnique({ where: { id: body.messageId } });
    if (!msg || msg.roomId !== room.id) return NextResponse.json({ error: "bad-message" }, { status: 400 });
    const emoji = body.emoji.slice(0, 8);
    const meta = msg.meta ? JSON.parse(msg.meta) : {};
    const reactions = (meta.reactions ?? {}) as Record<string, number>;
    const reactionsBy = (meta.reactionsBy ?? {}) as Record<string, string[]>;
    const list = reactionsBy[emoji] ?? [];
    const had = list.includes(user.id);
    const nextList = had ? list.filter((u) => u !== user.id) : [...list, user.id];
    if (nextList.length === 0) {
      delete reactionsBy[emoji];
      delete reactions[emoji];
    } else {
      reactionsBy[emoji] = nextList;
      reactions[emoji] = nextList.length;
    }
    meta.reactions = reactions;
    meta.reactionsBy = reactionsBy;
    await db.message.update({ where: { id: msg.id }, data: { meta: JSON.stringify(meta) } });
    return NextResponse.json({ ok: true, reactions, reactionsBy });
  }

  // ── sticker / gif / text / voice ──
  let kind = "text";
  if (body.kind === "voice") kind = "voice";
  else if (body.kind === "sticker") kind = "sticker";
  else if (body.kind === "gif") kind = "gif";

  const content = (body.content ?? "").slice(0, 1000);
  if (kind === "text" && !content.trim()) {
    return NextResponse.json({ error: "empty" }, { status: 400 });
  }
  if (kind === "voice") {
    const audio = typeof body.meta?.audio === "string" ? body.meta.audio : "";
    if (!audio.startsWith("data:audio/") || audio.length > 1_600_000) {
      return NextResponse.json({ error: "bad-audio" }, { status: 400 });
    }
  }
  if (kind === "sticker" || kind === "gif") {
    const url = typeof body.meta?.url === "string" ? body.meta.url : "";
    // only our own media proxy is ever acceptable here
    if (!url.startsWith("/api/stickers/media?u=") || url.length > 600) {
      return NextResponse.json({ error: "bad-media" }, { status: 400 });
    }
  }

  const meta: Record<string, unknown> = {};
  if (body.meta && typeof body.meta === "object") {
    for (const [k, v] of Object.entries(body.meta).slice(0, 10)) {
      meta[k] = v;
    }
  }

  // reply-to: store a small snapshot so the thread stays readable even if
  // the original is deleted later
  if (body.replyTo && typeof body.replyTo.id === "string" && body.replyTo.id) {
    const target = await db.message.findUnique({ where: { id: body.replyTo.id } });
    if (target && target.roomId === room.id) {
      const snippet = (typeof body.replyTo.snippet === "string" ? body.replyTo.snippet : target.content || "media")
        .slice(0, 120);
      meta.replyTo = {
        id: target.id,
        snippet,
        kind: target.kind,
        anonName: target.senderId === room.creatorId ? "Spark A" : "Spark B",
      };
    }
  }

  const msg = await db.message.create({
    data: {
      roomId: room.id,
      senderId: user.id,
      kind,
      content,
      meta: Object.keys(meta).length ? JSON.stringify(meta) : null,
    },
  });
  await db.room.update({ where: { id: room.id }, data: { lastActivityAt: new Date() } });
  await clearTyping(room.id, user.id);
  await refreshSpark(room.id);

  // demo kitten: it texts back like a person, a beat later
  if (kind === "text" && room.demo && room.inviteeId === (await botUserId())) {
    botChatReply(room.id, content);
  }

  return NextResponse.json({
    ok: true,
    message: {
      id: msg.id,
      senderId: user.id,
      mine: true,
      kind: msg.kind,
      content: msg.content,
      meta,
      createdAt: msg.createdAt.toISOString(),
    },
  });
}
