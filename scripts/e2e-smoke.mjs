// End-to-end smoke test for unspokenspark (runs against localhost:3000).
// Covers: room create (username whitelist), seat claim, text message,
// reaction toggle, reply, delete tombstone, music room actions,
// draw_rate game, sticker/gif search API, music search API.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const BASE = "http://localhost:3000";

function cookieFor(token) {
  return { Cookie: `spark_session=${token}` };
}

async function j(method, path, body, headers = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  const report = [];
  const ok = (name, cond, extra = "") => {
    report.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
    if (!cond) process.exitCode = 1;
  };

  // seed two users + sessions (clear previous runs first)
  const oldNames = ["smoketest_a", "smoketest_b", "smoketest_c"];
  const olds = await db.user.findMany({ where: { telegramUsername: { in: oldNames } } });
  const oldIds = olds.map((u) => u.id);
  if (oldIds.length) {
    await db.room.deleteMany({ where: { OR: [{ creatorId: { in: oldIds } }, { inviteeId: { in: oldIds } }] } });
    await db.user.deleteMany({ where: { id: { in: oldIds } } });
  }
  const a = await db.user.create({ data: { telegramUsername: "smoketest_a", displayName: "Smoke A" } });
  const b = await db.user.create({ data: { telegramUsername: "smoketest_b", displayName: "Smoke B" } });
  const sessA = await db.authSession.create({ data: { userId: a.id, token: "sess_a_" + Date.now() } });
  const sessB = await db.authSession.create({ data: { userId: b.id, token: "sess_b_" + Date.now() } });
  const hA = cookieFor(sessA.token);
  const hB = cookieFor(sessB.token);

  // 1. create room reserved for @smoketest_b
  const roomRes = await j("POST", "/api/rooms", { inviteeHandle: "smoketest_b", inviteeName: "smoketest_b", wildcards: [] }, hA);
  ok("create room", roomRes.status === 200 && !!roomRes.data.code, JSON.stringify(roomRes.data).slice(0, 120));
  const code = roomRes.data.code;

  // 2. whitelist: third user must be blocked
  const c = await db.user.create({ data: { telegramUsername: "smoketest_c", displayName: "Smoke C" } });
  const sessC = await db.authSession.create({ data: { userId: c.id, token: "sess_c_" + Date.now() } });
  const intruder = await j("GET", `/api/rooms/${code}`, null, cookieFor(sessC.token));
  ok("whitelist blocks third account", intruder.status === 403, String(intruder.status));

  // 3. invitee claims the seat
  const joinRes = await j("GET", `/api/rooms/${code}`, null, hB);
  ok("invitee joins", joinRes.status === 200 && joinRes.data.room.inviteeJoined === true, String(joinRes.status));

  // 3b. invitee answers the whole deck, then unlocks the room
  for (const card of joinRes.data.cards) {
    await j("POST", `/api/rooms/${code}/answers`, { cardId: card.id, value: card.kind === "wildtext" ? "wild answer" : "answer" }, hB);
  }
  const compRes = await j("POST", `/api/rooms/${code}/complete`, null, hB);
  ok("deck complete → room active", compRes.status === 200, String(compRes.status));

  // 4. text message
  const msgRes = await j("POST", `/api/rooms/${code}/messages`, { kind: "text", content: "hello from A" }, hA);
  ok("send text", msgRes.status === 200 && msgRes.data.message.mine === true);
  const msgId = msgRes.data?.message?.id;

  // 5. reaction toggle (B reacts ❤️ then removes it)
  const r1 = await j("POST", `/api/rooms/${code}/messages`, { kind: "reaction", messageId: msgId, emoji: "❤️" }, hB);
  ok("reaction add", r1.status === 200 && r1.data.reactions?.["❤️"] === 1, JSON.stringify(r1.data));
  const r2 = await j("POST", `/api/rooms/${code}/messages`, { kind: "reaction", messageId: msgId, emoji: "❤️" }, hB);
  ok("reaction toggle-off", r2.status === 200 && (r2.data.reactions?.["❤️"] ?? 0) === 0, JSON.stringify(r2.data));

  // 6. reply + delete tombstone
  const repRes = await j("POST", `/api/rooms/${code}/messages`, { kind: "text", content: "replying!", replyTo: { id: msgId, snippet: "hello from A", anonName: "Spark A" } }, hB);
  ok("reply stores snapshot", repRes.status === 200 && repRes.data.message.meta?.replyTo?.id === msgId);
  const delRes = await j("DELETE", `/api/rooms/${code}/messages/${msgId}`, null, hA);
  ok("delete own message", delRes.status === 200);
  const delOther = await j("DELETE", `/api/rooms/${code}/messages/${repRes.data.message.id}`, null, hA);
  ok("cannot delete someone else's", delOther.status === 403, String(delOther.status));

  // 7. music room: create + play + queue + skip + end
  const mRes = await j("POST", `/api/rooms/${code}/games`, { type: "music_room" }, hA);
  ok("create music room", mRes.status === 200 && !!mRes.data.gameId, JSON.stringify(mRes.data).slice(0, 140));
  const mId = mRes.data.gameId;
  const reanchor = await j("POST", `/api/rooms/${code}/games`, { type: "music_room" }, hA);
  ok("re-anchor same music room (no parallel)", reanchor.data.gameId === mId, `same=${reanchor.data.gameId === mId}`);
  const track = { id: "yt:smoke1", title: "Smoke Song", artist: "Smoketest", artwork: "", preview: "", videoId: "smoke1", durationMs: 180000, source: "youtube" };
  const playRes = await j("POST", `/api/rooms/${code}/games/${mId}`, { action: "play", payload: { track } }, hA);
  ok("music play", playRes.status === 200, JSON.stringify(playRes.data).slice(0, 120));
  const queueRes = await j("POST", `/api/rooms/${code}/games/${mId}`, { action: "queue", payload: { track: { ...track, id: "yt:smoke2", videoId: "smoke2" } } }, hB);
  ok("music queue", queueRes.status === 200);
  const stateRes = await j("GET", `/api/rooms/${code}`, null, hB);
  const musicGame = stateRes.data.games.find((g) => g.id === mId);
  ok("music state synced (now + queue)", musicGame?.state?.now?.videoId === "smoke1" && musicGame?.state?.queue?.length === 1, JSON.stringify(musicGame?.state ?? {}).slice(0, 160));
  const endRes = await j("POST", `/api/rooms/${code}/games/${mId}`, { action: "end" }, hA);
  ok("end music game", endRes.status === 200);

  // 8. draw_rate: create + stroke + submit + rate
  const dRes = await j("POST", `/api/rooms/${code}/games`, { type: "draw_rate" }, hA);
  ok("create draw_rate", dRes.status === 200, JSON.stringify(dRes.data).slice(0, 120));
  const dId = dRes.data.gameId;
  await j("POST", `/api/rooms/${code}/games/${dId}`, { action: "stroke", payload: { pts: [0.1, 0.1, 0.5, 0.5], mode: "pen", w: 6, c: "#FF5C8A" } }, hA);
  await j("POST", `/api/rooms/${code}/games/${dId}`, { action: "submit" }, hA);
  await j("POST", `/api/rooms/${code}/games/${dId}`, { action: "submit" }, hB);
  const rateRes = await j("POST", `/api/rooms/${code}/games/${dId}`, { action: "rate", payload: { stars: 5 } }, hB);
  ok("draw_rate rate", rateRes.status === 200, JSON.stringify(rateRes.data).slice(0, 120));
  const endDraw = await j("POST", `/api/rooms/${code}/games/${dId}`, { action: "end" }, hA);
  ok("end draw game", endDraw.status === 200);

  // 9. sticker/gif search (network-dependent, report only)
  const s1 = await j("GET", "/api/stickers/search?mode=sticker&q=hug", null);
  const s2 = await j("GET", "/api/stickers/search?mode=gif&q=lol", null);
  ok("sticker search returns items", s1.status === 200 && (s1.data.items?.length ?? 0) > 0, `${s1.data.items?.length ?? 0} items · ${JSON.stringify(s1.data).slice(0, 80)}`);
  ok("gif search returns items", s2.status === 200 && (s2.data.items?.length ?? 0) > 0, `${s2.data.items?.length ?? 0} items`);
  const proxied = s1.data.items?.[0]?.url ?? "";
  ok("sticker urls proxied", proxied.startsWith("/api/stickers/media?u="), proxied.slice(0, 60));
  if (proxied) {
    const media = await fetch(BASE + proxied);
    ok("media proxy streams bytes", media.status === 200 && (media.headers.get("content-type") ?? "").includes("image"), `${media.status} ${media.headers.get("content-type")}`);
  }

  // 10. music search (network-dependent, report only)
  const mm = await j("GET", `/api/music/search?q=coldplay%20yellow`, null);
  const full = (mm.data.results ?? []).filter((t) => t.videoId).length;
  ok("music search has full-song results", mm.status === 200 && full > 0, `source=${mm.data.source} full=${full}/${mm.data.results?.length ?? 0}`);

  console.log(report.join("\n"));
}

main()
  .catch((e) => { console.error("SMOKE CRASH:", e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
