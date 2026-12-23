import { db } from "./db";

// The demo partner seat. Kept tiny (no game/chat imports) so both the game
// engine and the bot orchestrator can import it without cycles.

export const BOT_USERNAME = "unspokenspark_kitten";
export const BOT_DISPLAY_NAME = "The Unknown Kitten";

export async function botUserId(): Promise<string> {
  const user = await db.user.upsert({
    where: { telegramUsername: BOT_USERNAME },
    create: { telegramUsername: BOT_USERNAME, displayName: BOT_DISPLAY_NAME },
    update: {},
  });
  return user.id;
}
