import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { createRoomFor } from "@/lib/room";
import { botUsername, rememberOrigin } from "@/lib/telegram";
import type { WildcardInput } from "@/lib/content";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "no-session" }, { status: 401 });
  const created = await db.room.findMany({
    where: { creatorId: user.id },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const joined = await db.room.findMany({
    where: { inviteeId: user.id },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const shape = (r: (typeof created)[number], role: "creator" | "invitee") => ({
    code: r.code,
    role,
    status: r.status,
    theme: r.theme,
    sparkLevel: r.sparkLevel,
    inviteeName: r.inviteeName,
    createdAt: r.createdAt.toISOString(),
  });
  return NextResponse.json({
    rooms: [
      ...created.map((r) => shape(r, "creator")),
      ...joined.map((r) => shape(r, "invitee")),
    ],
  });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "no-session" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as {
    // the exact Telegram username the second seat is reserved for
    inviteeHandle?: string;
    inviteeName?: string; // legacy field name, treated as the handle too
    wildcards?: WildcardInput[];
    deckAnswers?: string[]; // legacy — creators no longer answer their own deck
  };
  try {
    const handle = body.inviteeHandle ?? body.inviteeName ?? "";
    const room = await createRoomFor(user, handle, body.wildcards ?? []);
    rememberOrigin(req);

    // Deep link for forwarding by hand — one tap seats them.
    const botJoinLink = `https://t.me/${await botUsername()}?start=join_${room.code}`;

    return NextResponse.json({ ok: true, code: room.code, inviteSent: false, botJoinLink });
  } catch (e) {
    console.error("[rooms.create] failed:", e);
    const msg = e instanceof Error ? e.message : "error";
    if (msg === "handle-required")
      return NextResponse.json(
        { error: "That doesn't look like a Telegram username — 4-32 letters, digits or underscores, exactly what Telegram shows on their profile." },
        { status: 400 }
      );
    return NextResponse.json({ error: "Could not create the room." }, { status: 500 });
  }
}
