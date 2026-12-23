"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Particles, SparkBuddy, TgIcon, Wordmark } from "@/components/ui";
import { Icon } from "@/components/icons";
import { openTelegram, tgResolveLink } from "@/lib/tgLinks";

export default function Connect() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center">
          <span className="sp-muted breathe font-bold">connecting…</span>
        </main>
      }
    >
      <ConnectInner />
    </Suspense>
  );
}

type BotStatus = { configured: boolean; username: string | null; polling: boolean; botName: string | null };

// ── browser-wide bind memory ──
// A bind code is valid 30 minutes and, once the bot confirmed it, ANY tab of
// this browser can finish the link with it. We keep the pending code in
// localStorage so a brand-new tab (or a fresh visit to the plain site URL)
// still completes the connection — the session itself lands in a real cookie.
const BIND_KEY = "spark_pending_bind";
type PendingBind = { code: string; botUsername: string; ts: number; next: string | null };

function readPendingBind(): PendingBind | null {
  try {
    const raw = localStorage.getItem(BIND_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingBind;
    if (!p?.code || Date.now() - (p.ts ?? 0) > 30 * 60_000) return null;
    return p;
  } catch {
    return null;
  }
}

function savePendingBind(p: PendingBind | null) {
  try {
    if (p) localStorage.setItem(BIND_KEY, JSON.stringify(p));
    else localStorage.removeItem(BIND_KEY);
  } catch {
    /* private mode — the cookie still does its job */
  }
}

function ConnectInner() {
  const search = useSearchParams();
  const next = search.get("next");
  const bindParam = (search.get("bind") ?? "").trim();
  const [bot, setBot] = useState<BotStatus | null>(null);
  const [link, setLink] = useState<{ code: string; tgLink: string; botUsername: string } | null>(null);
  const [linked, setLinked] = useState<{ displayName: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [token, setToken] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [tgUser, setTgUser] = useState<{ displayName: string; initData: string } | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const redirected = useRef(false);

  const goNext = () => window.location.assign(next ?? "/create");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.user && !redirected.current) {
          redirected.current = true;
          goNext();
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps

    fetch("/api/bot/status")
      .then((r) => r.json())
      .then((d: BotStatus) => setBot(d))
      .catch(() => setBot({ configured: false, username: null, polling: false, botName: null }));

    // Telegram auto-detect: when the site runs inside Telegram, the WebApp SDK
    // hands us the visitor's real account — no typing, no taps.
    const t = (
      window as unknown as {
        Telegram?: { WebApp?: { initData?: string; initDataUnsafe?: { user?: { first_name?: string; last_name?: string; username?: string } }; ready?: () => void; expand?: () => void } };
      }
    ).Telegram?.WebApp;
    if (t?.initData && t.initDataUnsafe?.user) {
      t.ready?.();
      t.expand?.();
      const u = t.initDataUnsafe.user;
      const displayName = [u.first_name, u.last_name].filter(Boolean).join(" ").trim();
      setTgUser({ displayName, initData: t.initData });
    }
  }, [next]);

  // poll for the bot confirming the device link — from ANY tab that landed
  // here with the code (URL param or localStorage memory)
  useEffect(() => {
    if (!link || linked) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch(`/api/auth/poll?bind=${link.code}`, { cache: "no-store" });
        const d = await res.json();
        if (d.ok) {
          clearInterval(t);
          savePendingBind(null); // link finished — wipe the pending memory
          setLinked(d.user);
          setTimeout(goNext, 1800);
        }
      } catch {
        // transient — keep polling
      }
    }, 1500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link, linked]);

  // ── resume an in-flight link ──
  //  · /connect?bind=<code> — the bot's success button or another tab
  //  · no param — pick up the code this browser remembers from localStorage
  useEffect(() => {
    if (linked || link) return;
    const pending = readPendingBind();
    const code = bindParam || pending?.code;
    if (!code) return;
    const rememberedNext = pending?.code === code ? pending.next : null;
    if (!bindParam) savePendingBind({ code, botUsername: pending?.botUsername ?? "", ts: Date.now(), next: rememberedNext ?? next ?? null });
    void (async () => {
      let bot = pending?.botUsername ?? "";
      if (!bot) {
        try {
          const d = await fetch("/api/bot/status").then((r) => r.json());
          bot = d.username ?? "unspokenspark_bot";
        } catch {
          bot = "unspokenspark_bot";
        }
      }
      setLink({ code, tgLink: `https://t.me/${bot}?start=bind_${code}`, botUsername: bot });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bindParam, linked]);

  // popup-blocked web fallback → surface a manual tap (never yank this tab)
  useEffect(() => {
    const h = (e: Event) => setFallbackUrl((e as CustomEvent<{ url: string }>).detail.url);
    window.addEventListener("spark:tg-fallback-blocked", h);
    return () => window.removeEventListener("spark:tg-fallback-blocked", h);
  }, []);

  async function startLink() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth/link", { method: "POST" });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.hint ?? data.error ?? "Couldn't start the link — try again.");
      return;
    }
    const bot = data.botUsername ?? "unspokenspark_bot";
    setLink({ code: data.code, tgLink: data.tgLink, botUsername: bot });
    // browser-wide memory: any tab of this browser can now finish the link
    savePendingBind({ code: data.code, botUsername: bot, ts: Date.now(), next: next ?? null });
    // one tap → the Telegram APP opens with the code pre-loaded (tg:// fires
    // the installed app directly; the page stays put and keeps listening)
    openTelegram(tgResolveLink(bot, `bind_${data.code}`), data.tgLink);
  }

  async function connectDetected() {
    if (!tgUser) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initData: tgUser.initData }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Couldn't auto-connect — use the bot button below.");
      return;
    }
    goNext();
  }

  async function saveToken() {
    setSetupBusy(true);
    setError("");
    const res = await fetch("/api/bot/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = await res.json();
    setSetupBusy(false);
    if (!res.ok || !data.ok) {
      setError(data.error ?? "Couldn't save that token.");
      return;
    }
    setBot({ configured: true, username: data.username, polling: true, botName: null });
    setSetupOpen(false);
    setToken("");
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center px-5 py-10">
      <Particles tier="flicker" />
      <div className="absolute left-6 top-8 hidden md:block">
        <SparkBuddy size={92} body="#B7EC4E" mood="pumped" />
      </div>

      <div className="z-10 w-full max-w-sm">
        <div className="mb-7 text-center">
          <div className="flex justify-center">
            <Wordmark size={24} />
          </div>
          <p className="mt-2 text-sm font-bold" style={{ color: "var(--muted)" }}>
            One tap on the bot links your Telegram — like device linking
          </p>
        </div>

        <div className="sp-card p-6">
          {/* inside Telegram → one-tap WebApp confirm */}
          {tgUser && (
            <div className="mb-5 rounded-2xl p-4 text-white" style={{ background: "#2AABEE", border: "3px solid #201409", boxShadow: "5px 6px 0 #201409" }}>
              <div className="mb-1.5 flex items-center gap-2 text-xs font-black opacity-80">
                <TgIcon size={13} /> Telegram detected
              </div>
              <div className="text-sm font-bold">You&apos;re {tgUser.displayName || "in Telegram"} — straight from the app.</div>
              <button className="sp-btn sp-btn-sun mt-3 w-full text-sm" style={{ color: "#201409" }} disabled={busy} onClick={connectDetected}>
                {busy ? "linking…" : "one tap — connect"}
              </button>
            </div>
          )}

          {!linked ? (
            <>
              {/* main path: real bot device link */}
              {!link ? (
                <div className="space-y-4">
                  <div className="sp-flat flex items-center gap-3 p-3">
                    <span className="sp-tile inline-flex h-11 w-11 items-center justify-center rounded-full text-white" style={{ background: "#2AABEE" }}>
                      <TgIcon size={22} />
                    </span>
                    <div>
                      <div className="font-display text-base font-semibold">Telegram account</div>
                      <div className="text-xs font-bold" style={{ color: "var(--muted)" }}>
                        One tap links this account — like device linking
                      </div>
                    </div>
                  </div>

                  {bot && !bot.configured ? (
                    <div className="sp-soft p-4">
                      <div className="font-display text-sm font-semibold">The bot isn&apos;t connected yet</div>
                      <p className="mt-1.5 text-xs font-bold" style={{ color: "var(--muted)" }}>
                        One-time setup (2 minutes): create a bot with @BotFather, paste its token here — then every account links with a
                        single tap.
                      </p>
                      <button className="sp-btn sp-btn-sun mt-3 w-full text-sm" onClick={() => setSetupOpen(!setupOpen)}>
                        {setupOpen ? "hide setup" : "🔧 set up the bot"}
                      </button>
                      {setupOpen && (
                        <div className="mt-3 space-y-2.5">
                          <ol className="space-y-1.5 text-xs font-bold" style={{ color: "var(--muted)" }}>
                            <li>
                              1. Open <span className="hl-sun">@BotFather</span> in Telegram → send{" "}
                              <span className="hl-lime">/newbot</span>
                            </li>
                            <li>2. Pick a name and a username for your bot</li>
                            <li>3. Copy the token it sends (looks like 123456:AAHfk…)</li>
                            <li>4. Paste it below</li>
                          </ol>
                          <input
                            className="sp-input text-sm"
                            placeholder="123456789:AAHfk9wNd…"
                            value={token}
                            onChange={(e) => setToken(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && token.trim() && saveToken()}
                          />
                          <button className="sp-btn sp-btn-accent w-full text-sm" disabled={setupBusy || !token.trim()} onClick={saveToken}>
                            {setupBusy ? "checking with Telegram…" : "connect the bot"}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <button className="sp-btn sp-btn-accent w-full" disabled={busy} onClick={startLink}>
                      {busy ? "opening Telegram…" : (
                        <span className="inline-flex items-center gap-2">
                          <TgIcon size={16} /> Link my Telegram — one tap
                        </span>
                      )}
                    </button>
                  )}

                  <p className="text-center text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                    your name comes straight from Telegram — nothing to type, no @username hunting
                  </p>
                </div>
              ) : (
                /* waiting for the bot to confirm */
                <div className="space-y-4">
                  <div className="sp-soft p-4 text-center">
                    <div className="mx-auto w-fit breathe" style={{ color: "var(--accent)" }}>
                      <SparkBuddy size={64} mood="pumped" />
                    </div>
                    <div className="font-display mt-2 text-lg font-semibold">Waiting for the bot…</div>
                    <ol className="mx-auto mt-2.5 max-w-[260px] space-y-1 text-left text-xs font-bold" style={{ color: "var(--muted)" }}>
                      <li>1. Telegram just opened with the bot chat</li>
                      <li>2. Press <span className="hl-sun">START</span> (or Send) in that chat</li>
                      <li>3. The bot replies “✅ linked” — the site finishes by itself</li>
                    </ol>
                    <p className="mx-auto mt-2 max-w-[260px] text-left text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                      switch apps freely — this page keeps listening, and opening the site in any other tab completes the link too.
                    </p>
                    <button
                      className="sp-btn sp-btn-sun mt-3 inline-flex w-full items-center justify-center gap-1.5 text-sm"
                      onClick={() => openTelegram(tgResolveLink(link.botUsername, `bind_${link.code}`), link.tgLink)}
                    >
                      <TgIcon size={14} /> open Telegram again
                    </button>
                    {fallbackUrl && (
                      <a
                        className="sp-btn mt-2 inline-flex w-full items-center justify-center gap-1.5 text-sm"
                        href={fallbackUrl}
                        target="_blank"
                        rel="noopener"
                      >
                        <TgIcon size={14} /> open the bot web page (new tab)
                      </a>
                    )}
                    <button
                      className="sp-btn mt-2 inline-flex w-full items-center justify-center gap-1.5 text-sm"
                      onClick={() => {
                        void navigator.clipboard?.writeText(link.tgLink);
                      }}
                    >
                      <Icon name="link" size={14} /> copy the bot link instead
                    </button>
                  </div>
                  {bot?.username && (
                    <p className="text-center text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                      linking with @{bot.username} · code {link.code}
                    </p>
                  )}
                </div>
              )}
            </>
          ) : (
            /* the success moment */
            <div className="space-y-3">
              <div className="rounded-2xl p-4" style={{ background: "#212121", border: "3px solid #201409", boxShadow: "5px 6px 0 #201409" }}>
                <div className="mb-3 flex items-center gap-2 text-[11px] font-black uppercase tracking-wider" style={{ color: "#AAAAAA" }}>
                  <TgIcon size={13} /> telegram · the unknown kitten
                </div>
                <div className="pop-in max-w-[90%] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm font-bold text-white" style={{ background: "#2C2C2C" }}>
                  🐾 linked — welcome aboard, <span style={{ color: "#B7EC4E" }}>{linked.displayName}</span>. This account now opens
                  your spark rooms, like a trusted device.
                </div>
                <div className="pop-in mt-2.5 max-w-[90%] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm font-bold text-white" style={{ background: "#2C2C2C", animationDelay: "0.35s" }}>
                  ✅ you&apos;re in — taking you back…
                </div>
              </div>
              <button className="sp-btn sp-btn-accent w-full text-sm" onClick={goNext}>
                <Icon name="spark" size={14} /> continue
              </button>
            </div>
          )}

          {error && <p className="mt-3 text-sm font-extrabold" style={{ color: "#E5484D" }}>{error}</p>}
        </div>

        <p className="mt-5 text-center text-xs font-bold" style={{ color: "var(--muted)" }}>
          Rooms stay 1-to-1 by design: two seats only, and the second seat locks the moment someone takes it.
        </p>
      </div>
    </main>
  );
}
