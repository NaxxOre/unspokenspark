// Next.js instrumentation — runs once per server boot (nodejs runtime).
// Boots the schema guard, then the Telegram receive path:
//   · sandbox / VPS: long-polling worker (works without a public webhook URL)
//   · serverless (Vercel): nothing here — a long-poll loop can't survive a
//     lambda lifetime. Bot updates arrive via webhook instead, which the
//     setup panel auto-registers against the deploy URL when the token is
//     saved. Never allowed to crash the boot: every failure is contained.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { ensureSchema } = await import("./lib/boot");
    await ensureSchema();
  } catch (e) {
    console.warn("[spark] boot migration skipped:", e instanceof Error ? e.message : e);
  }
  if (process.env.VERCEL) return; // webhook mode handles updates there
  try {
    const { ensurePolling, botConfigured } = await import("./lib/telegram");
    if (botConfigured()) {
      await ensurePolling(); // env token
    } else {
      // token may live in the Setting table (saved via the setup panel)
      await ensurePolling();
      console.log("[tg] bot token not present at boot — polling will idle until one is saved in-app");
    }
  } catch (e) {
    console.warn("[tg] worker boot skipped:", e instanceof Error ? e.message : e);
  }
}
