// Verifies the serverless-safe realtime path: typing + presence ride the
// state poll (RoomPresence table), and the state payload exposes them.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const BASE = "http://localhost:3000";
const cookieFor = (token) => ({ Cookie: `spark_session=${token}` });

async function j(method, path, body, headers = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function main() {
  const room = await db.room.findFirst({ orderBy: { createdAt: "desc" } });
  if (!room) throw new Error("no room");
  const creator = await db.user.findUniqueOrThrow({ where: { id: room.creatorId } });
  const invitee = room.inviteeId ? await db.user.findUniqueOrThrow({ where: { id: room.inviteeId } }) : null;
  if (!invitee) throw new Error("no invitee");

  const sC = await db.authSession.create({ data: { userId: creator.id, token: `t${Date.now()}c` } });
  const sI = await db.authSession.create({ data: { userId: invitee.id, token: `t${Date.now()}i` } });

  const out = [];
  const ok = (name, cond, extra = "") => {
    out.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
    if (!cond) process.exitCode = 1;
  };

  // creator types → invitee's poll must show typing + creator online
  const t = await j("POST", `/api/rooms/${room.code}/typing`, {}, cookieFor(sC.token));
  ok("typing ping accepted", t.status === 200);

  const st = await j("GET", `/api/rooms/${room.code}`, null, cookieFor(sI.token));
  ok("invitee poll 200", st.status === 200);
  ok("peer.typing visible", st.data?.peer?.typing === true, JSON.stringify(st.data?.peer));
  ok("creator in presence", (st.data?.presence ?? []).includes(creator.id));
  ok("peer.present true", st.data?.peer?.present === true);

  // heartbeat only (no typing) → typing expires after the window
  await new Promise((r) => setTimeout(r, 3700));
  const st2 = await j("GET", `/api/rooms/${room.code}`, null, cookieFor(sI.token));
  ok("typing auto-expired", st2.data?.peer?.typing === false);

  await db.authSession.deleteMany({ where: { token: { in: [sC.token, sI.token] } } });
  console.log(out.join("\n"));
  await db.$disconnect();
}

main().catch((e) => {
  console.error("E2E error", e);
  process.exit(1);
});
