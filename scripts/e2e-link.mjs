// Device-link flow smoke: /api/auth/link → (bot would bind) → /api/auth/poll mints session.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const BASE = "http://localhost:3000";

async function j(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  const out = [];
  const ok = (n, c, x = "") => { out.push(`${c ? "PASS" : "FAIL"}  ${n}${x ? " — " + x : ""}`); if (!c) process.exitCode = 1; };

  // 1. start a link
  const link = await j("POST", "/api/auth/link");
  ok("link request created", link.status === 200 && !!link.data.code, `bot=${link.data.botUsername} code=${link.data.code}`);
  ok("tgLink is web fallback", (link.data.tgLink ?? "").startsWith("https://t.me/"), link.data.tgLink);

  // 2. poll BEFORE binding → ok:false (browser keeps waiting)
  const poll0 = await j("GET", `/api/auth/poll?bind=${link.data.code}`);
  ok("poll waits before START", poll0.status === 200 && poll0.data.ok === false);

  // 3. simulate the bot binding the account (what handleUpdate does)
  const code = link.data.code;
  const user = await db.user.upsert({
    where: { telegramUsername: "smoketest_b" },
    create: { telegramUsername: "smoketest_b", displayName: "Smoke B", telegramUserId: "900001", telegramChatId: "900001", telegramVerified: true },
    update: { telegramUserId: "900001", telegramChatId: "900001", telegramVerified: true },
  });
  await db.linkRequest.update({
    where: { code },
    data: { claimed: true, userId: user.id, tgUserId: "900001", tgChatId: "900001", tgUsername: "smoketest_b", displayName: "Smoke B" },
  });

  // 4. poll AFTER binding → session minted for the SAME browser
  const poll1 = await j("GET", `/api/auth/poll?bind=${code}`);
  ok("poll mints session browser-wide", poll1.status === 200 && poll1.data.ok === true, JSON.stringify(poll1.data));
  const setCookie = poll1.headers.get("set-cookie") ?? "";
  ok("session cookie issued", /spark_session|session/i.test(setCookie), setCookie.slice(0, 40));
  const cookie = setCookie.split(";")[0];

  // 5. that cookie now talks to the room API (no-session gone)
  const me = await fetch(BASE + "/api/auth/me", { headers: { Cookie: cookie } });
  const meData = await me.json();
  ok("cookie is a real session", me.status === 200 && !!meData.user?.id, JSON.stringify(meData).slice(0, 100));

  console.log(out.join("\n"));
}

main().catch((e) => { console.error("LINK CRASH:", e); process.exitCode = 1; }).finally(() => db.$disconnect());
