"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Particles, SparkMeter, SparkBuddy, Starburst, DoodleArrow, TgIcon, Wordmark } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";

type Me = { id: string; telegramUsername: string; displayName: string } | null;
type RoomRow = { code: string; role: string; status: string; theme: string; sparkLevel: number; inviteeName: string; createdAt: string };

const TICKER_ITEMS = [
  "no small talk",
  "two people only",
  "vibe decks, not bios",
  "games inside the chat",
  "zero strangers",
  "the room warms up as you talk",
];

export default function Landing() {
  const router = useRouter();
  void router;
  const [me, setMe] = useState<Me>(undefined as unknown as Me);
  const [rooms, setRooms] = useState<RoomRow[]>([]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        setMe(d.user);
        if (d.user) {
          fetch("/api/rooms")
            .then((r) => r.json())
            .then((d2) => setRooms(d2.rooms ?? []));
          return;
        }
        // ── finish a pending Telegram bind in the background ──
        // The user may have pressed START in the bot from another tab, or
        // closed the connect page entirely. The pending code lives in
        // localStorage for 30 minutes; claiming it HERE mints the session
        // cookie browser-wide — so "open the site url in a new tab" just
        // connects, instead of acting like a stranger.
        try {
          const raw = localStorage.getItem("spark_pending_bind");
          if (!raw) return;
          const p = JSON.parse(raw) as { code: string; ts: number; next: string | null };
          if (!p?.code || Date.now() - (p.ts ?? 0) > 30 * 60_000) {
            localStorage.removeItem("spark_pending_bind");
            return;
          }
          const t = setInterval(async () => {
            try {
              const res = await fetch(`/api/auth/poll?bind=${p.code}`, { cache: "no-store" });
              const dd = await res.json();
              if (dd.ok) {
                clearInterval(t);
                localStorage.removeItem("spark_pending_bind");
                window.location.assign(p.next ?? window.location.href);
              }
            } catch {
              /* transient — keep trying */
            }
          }, 2000);
          setTimeout(() => clearInterval(t), 3 * 60_000); // stop chasing after 3 min
        } catch {
          /* storage unavailable — the cookie path still works */
        }
      });
  }, []);

  async function deleteRoom(code: string) {
    if (!confirm(`Delete room SPARK-${code}? Messages, games and memories disappear forever — the chat id dies with it.`)) return;
    await fetch(`/api/rooms/${code}/delete`, { method: "DELETE" });
    setRooms((rs) => rs.filter((r) => r.code !== code));
  }

  return (
    <main className="relative min-h-dvh">
      <Particles tier="glow" />

      {/* ticker */}
      <div className="marquee w-full" style={{ background: "#201409", borderBottom: "3px solid #201409" }}>
        <div className="marquee-track py-2">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex shrink-0 items-center">
              {TICKER_ITEMS.map((t) => (
                <span key={t} className="inline-flex items-center gap-3 px-4">
                  <Icon name="spark" size={13} style={{ color: "#FFD84D" }} />
                  <span
                    className="font-display text-sm font-semibold uppercase tracking-[0.18em]"
                    style={{ color: "#FFF3DD" }}
                  >
                    {t}
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl px-5">
        {/* nav */}
        <nav className="z-10 flex items-center justify-between py-5">
          <Wordmark size={22} />
          {me ? (
            <div className="flex items-center gap-3">
              <span className="sp-chip" style={{ cursor: "default" }}>
                <TgIcon size={14} /> {me.displayName || `@${me.telegramUsername}`}
              </span>
              <button
                className="sp-btn text-sm"
                onClick={async () => {
                  await fetch("/api/auth/logout", { method: "POST" });
                  setMe(null);
                }}
              >
                Log out
              </button>
            </div>
          ) : (
            <Link href="/connect" className="sp-btn sp-btn-pop inline-flex items-center gap-1.5 text-sm">
              <TgIcon size={16} /> Connect Telegram
            </Link>
          )}
        </nav>

        {/* hero */}
        <section className="z-10 grid flex-1 grid-cols-1 items-center gap-12 pb-12 pt-6 md:grid-cols-2 md:pt-10">
          <div>
            <span className="sticker wiggle inline-flex">
              <Icon name="candle" size={13} /> one room · two people · zero strangers
            </span>
            <h1 className="font-display mt-6 text-5xl font-bold leading-[1.04] md:text-[4.2rem]">
              Small talk
              <br />
              is <span className="hl-sun">dead.</span>
              <br />
              Send a <span className="hl-lime">vibe deck</span>
              <br />
              instead.
            </h1>
            <p className="mt-6 max-w-md text-lg font-bold leading-relaxed" style={{ color: "var(--muted)" }}>
              A cozy private room for you and exactly one person. No bios. No swiping. Just the two of you and a deck
              of cards.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {me === null && (
                <Link href="/connect" className="sp-btn sp-btn-accent text-base">
                  <TgIcon size={18} /> Connect Telegram to start
                </Link>
              )}
              {me && (
                <>
                  <Link href="/create" className="sp-btn sp-btn-accent inline-flex items-center gap-2 text-base">
                    <Icon name="spark" size={17} /> Create a spark room
                  </Link>
                  {rooms[0] && (
                    <Link href={`/r/${rooms[0].code}`} className="sp-btn sp-btn-pop inline-flex items-center gap-2 text-base">
                      Open your latest room <Icon name="arrow" size={16} />
                    </Link>
                  )}
                </>
              )}
            </div>
            <div className="mt-7 flex items-end gap-2">
              <span className="font-hand text-xl leading-none" style={{ color: "var(--ink)" }}>
                one tap takes the second seat — then the room locks forever!!
              </span>
              <span className="mb-3 inline-flex">
                <DoodleArrow size={44} flip />
              </span>
            </div>
          </div>

          {/* hero collage: vibe card + chat card + mascot */}
          <div className="relative mx-auto w-full max-w-[26rem]">
            <div className="absolute -right-3 -top-8 z-20">
              <Starburst size={58} spin />
            </div>
            <div className="absolute -left-6 top-40 z-0 hidden sm:block">
              <SparkBuddy size={110} mood="wink" />
            </div>

            <div className="sp-card float-card relative z-10 p-5" style={{ ["--rot" as string]: "-2deg" }}>
              <div className="mb-3 flex items-center justify-between">
                <span className="font-display text-xs font-semibold uppercase tracking-[0.16em]" style={{ color: "var(--muted)" }}>
                  vibe deck · card 2/7
                </span>
                <span className="sp-tile t-sun h-8 w-8">
                  <Icon name="cloud" size={16} />
                </span>
              </div>
              <p className="font-display text-2xl font-semibold leading-tight">What actually gives you butterflies?</p>
              <div className="mt-4 space-y-2.5">
                {[
                  ["heart", "Someone remembering tiny details", true],
                  ["feather", "A handwritten note", true],
                  ["music", "Slow dancing in the kitchen", false],
                  ["chat", "An unexpected “thinking of you”", false],
                ].map(([ic, t, sel]) => (
                  <div
                    key={t as string}
                    className={`sp-chip w-full justify-start ${sel ? "sel" : ""}`}
                    style={{ cursor: "default" }}
                  >
                    <Icon name={ic as IconName} size={15} /> <span className="truncate">{t as string}</span>
                    {sel ? <span className="ml-auto shrink-0 text-[10px] font-black uppercase tracking-wider">picked</span> : null}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-[11px] font-black" style={{ color: "var(--muted)" }}>
                  2/3 picked — tap again to drop one
                </span>
                <span className="sp-btn sp-btn-accent px-4 py-1.5 text-xs" style={{ cursor: "default" }}>
                  Lock it in →
                </span>
              </div>
            </div>

            <div
              className="sp-card relative z-10 mt-5 p-4"
              style={{ ["--rot" as string]: "1.5deg", transform: "rotate(1.5deg)" }}
            >
              <div className="mb-3">
                <SparkMeter level={72} tier="glow" />
              </div>
              <div className="space-y-2.5 text-sm font-bold">
                <div className="sp-bubble-other pop-in max-w-[85%] px-3.5 py-2.5">
                  the deck says we both picked rooftop drives
                </div>
                <div className="sp-bubble-me pop-in ml-auto max-w-[85%] px-3.5 py-2.5">
                  Sync Tap tonight? I&apos;ll destroy you at mind-read
                </div>
                <div className="flex justify-center">
                  <span className="sticker st-lime inline-flex">
                    <Icon name="target" size={13} /> sync tap · 87% sync
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* your sparks */}
        {me && rooms.length > 0 && (
          <section className="z-10 pb-12">
            <div className="mb-4 flex items-center gap-3">
              <h2 className="font-display text-2xl font-semibold">Your sparks</h2>
              <span className="sticker st-pink inline-flex">{rooms.length} open</span>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {rooms.slice(0, 6).map((r, i) => {
                const tile = ["t-pink", "t-lime", "t-sky", "t-sun", "t-orange"][i % 5];
                return (
                  <div key={r.code} className="sp-card relative p-4 transition-transform hover:-translate-y-1">
                    <Link href={`/r/${r.code}`} className="block">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`sp-tile ${tile} h-9 w-9 shrink-0`}>
                          <Icon name="spark" size={16} />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-extrabold">
                          {r.role === "creator" ? `→ ${r.inviteeName || "them"}` : "sent to you"}
                        </span>
                        <span
                          className="rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider"
                          style={{
                            background: r.status === "active" ? "#B7EC4E" : "var(--surface2)",
                            border: "2px solid var(--border-c)",
                            color: "#201409",
                          }}
                        >
                          {r.status === "active" ? "open" : r.status}
                        </span>
                      </div>
                      <div className="mt-3">
                        <SparkMeter
                          level={r.sparkLevel}
                          tier={r.sparkLevel < 34 ? "flicker" : r.sparkLevel < 67 ? "glow" : "blaze"}
                          compact
                        />
                      </div>
                      <div className="font-display mt-2.5 flex items-center justify-between text-xs font-semibold uppercase tracking-[0.16em]" style={{ color: "var(--muted)" }}>
                        <span title="fixed private chat id — lives forever until the creator deletes it">chat id · spark-{r.code.toLowerCase()}</span>
                        {r.role === "creator" && (
                          <span
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black"
                            style={{ border: "1.5px solid var(--border-c)", color: "#E5484D", background: "var(--surface)" }}
                            onClick={(e) => {
                              e.preventDefault();
                              void deleteRoom(r.code);
                            }}
                          >
                            <Icon name="x" size={10} /> delete
                          </span>
                        )}
                      </div>
                    </Link>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* feature strip */}
        <section className="z-10 grid gap-5 pb-14 md:grid-cols-3">
          {[
            ["spark", "t-sun", "01", "Vibe deck onboarding", "Tap-only cards about rainy days, small joys and butterflies. Pick up to 3 answers or write your own — then see their side, side-by-side. It's not a match test. It's how you get to know each other."],
            ["gamepad", "t-pink", "02", "Games inside the chat", "Sketch duels with a 60-second timer, rating stars, and a shared Music Room where one queue plays for both of you — all live in the thread, never a separate app."],
            ["flame", "t-orange", "03", "A room that warms up", "The more you talk and play, the warmer the room glows — voice notes, reaction bursts and the big reveal unlock along the way. No percentages, no matching score."],
            ["send", "t-lime", "04", "The Unknown Kitten", "The Telegram bot carries invites, taps shoulders when the chat goes quiet (“are u free?”) and flies nudges — but only between the two of you."],
          ].map(([ic, tile, num, t, d]) => (
            <div key={t} className="sp-card p-5">
              <div className="flex items-start justify-between">
                <span className={`sp-tile ${tile} h-11 w-11`}>
                  <Icon name={ic as IconName} size={21} />
                </span>
                <span className="sp-badge">{num}</span>
              </div>
              <div className="font-display mt-4 text-xl font-semibold">{t}</div>
              <p className="mt-1.5 text-sm font-bold leading-relaxed" style={{ color: "var(--muted)" }}>
                {d}
              </p>
            </div>
          ))}
        </section>

        <footer className="flex items-center justify-between pb-8 text-xs font-bold" style={{ color: "var(--muted)" }}>
          <span>unspokenspark.app — a private room for two</span>
          <span className="inline-flex items-center gap-1.5">
            <Icon name="lock" size={12} /> invite-gated · two seats only
          </span>
        </footer>
      </div>
    </main>
  );
}
