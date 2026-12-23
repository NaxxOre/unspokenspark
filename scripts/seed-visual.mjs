// Seeds a room for VISUAL verification of the capsule + music dock fixes.
// Runs against localhost:3000 (stage server must be up).
const BASE = "http://localhost:3000";
const STAMP = Date.now().toString(36);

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
  return { status: res.status, data };
}

async function main() {
  // users via API-free direct creation is not possible without prisma here —
  // use the connect API? Simplest: reuse the same trick as e2e-smoke via prisma.
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();

  const old = await db.user.findMany({ where: { telegramUsername: { in: ["vis_a", "vis_b"] } } });
  const oldIds = old.map((u) => u.id);
  if (oldIds.length) {
    await db.room.deleteMany({ where: { OR: [{ creatorId: { in: oldIds } }, { inviteeId: { in: oldIds } }] } });
    await db.user.deleteMany({ where: { id: { in: oldIds } } });
  }
  const a = await db.user.create({ data: { telegramUsername: "vis_a", displayName: "Vis A" } });
  const b = await db.user.create({ data: { telegramUsername: "vis_b", displayName: "Vis B" } });
  const sessA = await db.authSession.create({ data: { userId: a.id, token: "vis_a_" + STAMP } });
  const sessB = await db.authSession.create({ data: { userId: b.id, token: "vis_b_" + STAMP } });
  await db.$disconnect();
  const hA = cookieFor(sessA.token);
  const hB = cookieFor(sessB.token);

  // room reserved for @vis_b, with two custom wildcard cards
  const roomRes = await j("POST", "/api/rooms", {
    inviteeHandle: "vis_b",
    inviteeName: "vis_b",
    wildcards: [
      { mode: "text", prompt: "In one sentence — what makes you lose track of time?" },
      { mode: "chips", prompt: "Pick the potion you'd actually drink", options: ["Truth serum", "Invisibility"] },
    ],
  }, hA);
  if (roomRes.status !== 200) throw new Error("create failed: " + JSON.stringify(roomRes.data));
  const code = roomRes.data.code;

  // creator answers all cards (distinct-flavored values)
  const creator = await j("GET", `/api/rooms/${code}`, null, hA);
  for (const card of creator.data.cards) {
    let v = "VisA answer";
    if (card.kind === "wildtext") v = "Painting tiny worlds on rice grains — hours vanish.";
    else if (card.kind === "wildcard") v = "Invisibility";
    else if (card.kind === "multi") v = JSON.stringify(["Lo-fi beats", "Rain sounds"]);
    else if (card.kind === "thisorthat") v = "0,0";
    else v = card.options?.[0]?.label ?? "VisA answer";
    const r = await j("POST", `/api/rooms/${code}/answers`, { cardId: card.id, value: v }, hA);
    if (r.status !== 200) throw new Error("creator answer failed " + JSON.stringify(r.data));
  }

  // invitee claims seat + answers + completes
  const join = await j("GET", `/api/rooms/${code}`, null, hB);
  if (join.status !== 200) throw new Error("join failed " + join.status);
  for (const card of join.data.cards) {
    let v = "VisB answer";
    if (card.kind === "wildtext") v = "Long train rides with no destination at all.";
    else if (card.kind === "wildcard") v = "Truth serum";
    else if (card.kind === "multi") v = JSON.stringify(["Lo-fi beats", "Rain sounds", "Bossa nova"]);
    else if (card.kind === "thisorthat") v = "1,1";
    else v = card.options?.[Math.min(1, (card.options?.length ?? 1) - 1)]?.label ?? "VisB answer";
    const r = await j("POST", `/api/rooms/${code}/answers`, { cardId: card.id, value: v }, hB);
    if (r.status !== 200) throw new Error("invitee answer failed " + JSON.stringify(r.data));
  }
  await j("POST", `/api/rooms/${code}/complete`, null, hB);

  // a couple of chat messages
  await j("POST", `/api/rooms/${code}/messages`, { kind: "text", content: "okay the deck was fun — hi!" }, hB);

  // music room with a long queue
  const m = await j("POST", `/api/rooms/${code}/games`, { type: "music_room" }, hA);
  const mId = m.data.gameId;
  const track = (i) => ({
    id: "yt:vis" + i,
    title: ["Midnight City", "Yellow", "Sunset Lover", "Weightless", "Coffee & Rain", "Starlight Theme", "Neon Streets", "Paper Planes"][i % 8] + " " + i,
    artist: ["M83", "Coldplay", "Petit Biscuit", "Marconi Union", "Chillhop", "Moonbeam", "Neon Trio", "M.I.A."][i % 8],
    artwork: "",
    preview: "",
    videoId: "visTrack" + String(i).padStart(2, "0"),
    durationMs: 200000,
    source: "youtube",
  });
  await j("POST", `/api/rooms/${code}/games/${mId}`, { action: "play", payload: { track: track(0) } }, hA);
  for (let i = 1; i <= 8; i++) {
    await j("POST", `/api/rooms/${code}/games/${mId}`, { action: "queue", payload: { track: track(i) } }, hB);
  }

  console.log(JSON.stringify({ code, sessA: sessA.token, sessB: sessB.token, mId }));
}

main().catch((e) => { console.error("VISUAL SEED CRASH:", e); process.exitCode = 1; });
