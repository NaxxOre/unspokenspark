// Seeds the Telegram bot token + username into a spark.db Setting table.
// Used by build-stage.sh so the DEPLOYED app boots with a working bot
// (env files are never packaged by the site deployer — the Setting table is
// the app's designed runtime store for exactly this).
// Usage: DATABASE_URL="file:/tmp/seed-spark.db" node scripts/seed-bot-setting.mjs
//        TELEGRAM_BOT_TOKEN + TELEGRAM_BOT_USERNAME come from env or .deploy-secret
import { PrismaClient } from "@prisma/client";

const token = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
const username = (process.env.TELEGRAM_BOT_USERNAME ?? "unspokenspark_bot").trim();

if (token.length <= 20) {
  console.error("[seed-bot] TELEGRAM_BOT_TOKEN missing — skipping seed (bot will idle)");
  process.exit(0);
}

const db = new PrismaClient();
try {
  await db.setting.upsert({ where: { key: "bot_token" }, create: { key: "bot_token", value: token }, update: { value: token } });
  await db.setting.upsert({ where: { key: "bot_username" }, create: { key: "bot_username", value: username }, update: { value: username } });
  const appUrl = (process.env.APP_URL ?? "").trim();
  if (appUrl.startsWith("http")) {
    await db.setting.upsert({ where: { key: "app_origin" }, create: { key: "app_origin", value: appUrl }, update: { value: appUrl } });
    console.log(`[seed-bot] app_origin seeded (${appUrl})`);
  }
  console.log(`[seed-bot] Setting rows written (bot @${username})`);
} finally {
  await db.$disconnect();
}
