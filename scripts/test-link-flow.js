// End-to-end test of the real Telegram device-link flow, without a real
// bot token: simulate the bot's side by posting an update to the webhook.
const BASE = "http://localhost:3000";

async function j(method, path, body, headers) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(headers ?? {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null), cookies: res.headers.getSetCookie?.() ?? [] };
}

(async () => {
  // 1. garbage token must be rejected
  const bad = await j("POST", "/api/bot/setup", { token: "garbage" });
  console.log("1. bad token ->", bad.status, JSON.stringify(bad.data));

  // 2. link start without a bot -> 503 bot-not-configured
  const link = await j("POST", "/api/auth/link");
  console.log("2. link w/o bot ->", link.status, JSON.stringify(link.data));

  // 3. simulate the whole device link: create a LinkRequest row, pretend the
  //    user pressed START in the bot (webhook update), then poll.
  const { PrismaClient } = require("@prisma/client");
  const p = new PrismaClient();
  const lr = await p.linkRequest.create({ data: { code: "77700011", expiresAt: new Date(Date.now() + 600000) } });
  console.log("3. link request created:", lr.code);

  const update = {
    update_id: 1,
    message: {
      chat: { id: 555000111, type: "private" },
      from: { id: 555000111, first_name: "Astro", username: "AsTrO_505" },
      text: "/start bind_77700011",
    },
  };
  const wh = await j("POST", "/api/telegram/webhook", update);
  console.log("4. webhook ->", wh.status, JSON.stringify(wh.data));

  const bound = await p.linkRequest.findUnique({ where: { code: "77700011" } });
  console.log("5. link request claimed:", bound.claimed, "| userId:", bound.userId, "| tg:", bound.tgUsername, bound.displayName);
  const user = bound.userId ? await p.user.findUnique({ where: { id: bound.userId } }) : null;
  console.log("6. user after bind:", user && { handle: user.telegramUsername, display: user.displayName, tgUserId: user.telegramUserId, verified: user.telegramVerified, chatId: user.telegramChatId });

  // 7. poll as the browser would
  const poll = await j("GET", "/api/auth/poll?bind=77700011");
  console.log("7. poll ->", poll.status, JSON.stringify(poll.data), "cookies:", poll.cookies.length > 0 ? "session set" : "none");

  // 8. re-press START with the same code (idempotency) + plain /start reply path
  await j("POST", "/api/telegram/webhook", update);
  await j("POST", "/api/telegram/webhook", { update_id: 2, message: { chat: { id: 555000111, type: "private" }, from: { id: 555000111, first_name: "Astro" }, text: "/start" } });
  const again = await p.linkRequest.findUnique({ where: { code: "77700011" } });
  console.log("8. after re-press + plain /start -> still userId:", again.userId, "(tg sends fail without token, DB state is what matters)");

  // 9. expired code path
  const lr2 = await p.linkRequest.create({ data: { code: "77700022", expiresAt: new Date(Date.now() - 1000) } });
  await j("POST", "/api/telegram/webhook", { update_id: 3, message: { chat: { id: 555000111, type: "private" }, from: { id: 555000111, first_name: "Astro" }, text: "/start bind_77700022" } });
  const exp = await p.linkRequest.findUnique({ where: { code: "77700022" } });
  console.log("9. expired code stays unclaimed:", !exp.claimed);

  // cleanup
  await p.linkRequest.deleteMany({});
  await p.user.deleteMany({ where: { telegramUserId: "555000111" } });
  await p.$disconnect();
  console.log("done");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
