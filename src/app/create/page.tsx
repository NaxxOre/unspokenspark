"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Particles, SparkBuddy, Starburst, TgIcon, Wordmark } from "@/components/ui";
import { Icon } from "@/components/icons";
import { validWildcard, type WildcardInput } from "@/lib/content";
import { openTelegram, tgFromWebInvite, tgShareLink } from "@/lib/tgLinks";

const TG_HANDLE_RE = /^[A-Za-z0-9_]{4,32}$/;
const MAX_WILDCARDS = 12;

export default function CreateWizard() {
  const router = useRouter();
  const [me, setMe] = useState<{ id: string; telegramUsername: string; displayName: string } | null>(null);
  const [step, setStep] = useState(0); // 0 invite (telegram username), 1 wildcards, 2 sealed success
  const [inviteeHandle, setInviteeHandle] = useState("");
  const [handleError, setHandleError] = useState("");
  const [wildcards, setWildcards] = useState<WildcardInput[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [room, setRoom] = useState<{ code: string; botJoinLink: string } | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (!d.user) router.replace("/connect");
        else setMe(d.user);
      });
  }, [router]);

  const handleClean = inviteeHandle.trim().replace(/^@+/, "");
  const handleOk = TG_HANDLE_RE.test(handleClean);

  function prettyHandle(): string {
    return inviteeHandle.trim().replace(/^@+/, "");
  }

  function checkHandle(): boolean {
    if (!handleClean) {
      setHandleError("Type their exact Telegram username — the room seals around that account.");
      return false;
    }
    if (!handleOk) {
      setHandleError("4–32 letters, digits or underscores — exactly what Telegram shows in their profile.");
      return false;
    }
    setHandleError("");
    return true;
  }

  async function create() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inviteeHandle: handleClean,
        inviteeName: handleClean,
        wildcards: wildcards.filter(validWildcard),
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Could not create the room");
      return;
    }
    setRoom({ code: data.code, botJoinLink: data.botJoinLink ?? `https://t.me/unspokenspark_bot?start=join_${data.code}` });
    setStep(2);
  }

  if (!me)
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <span className="sp-muted font-bold">loading…</span>
      </main>
    );

  return (
    <main className="relative mx-auto min-h-dvh max-w-xl px-5 pb-24 pt-6">
      <Particles tier="flicker" />
      <nav className="z-10 mb-7 flex items-center justify-between">
        <Link href="/" className="inline-flex">
          <Wordmark size={18} />
        </Link>
        <span className="sp-chip" style={{ cursor: "default" }}>
          <TgIcon size={13} /> {me.displayName || `@${me.telegramUsername}`}
        </span>
      </nav>

      {/* progress */}
      {step < 2 && (
        <div className="mb-6 grid grid-cols-2 gap-2">
          {["Reserve the seat", "Make it personal"].map((label, i) => {
            const tile = i === 0 ? "t-pink" : "t-sun";
            return (
              <div key={label} className="flex items-center gap-2">
                <span
                  className={`sp-tile ${i <= step ? tile : ""} h-8 w-8 shrink-0`}
                  style={i > step ? { background: "var(--surface)", color: "var(--muted)" } : undefined}
                >
                  {i < step ? <Icon name="check" size={14} /> : <span className="font-display text-sm font-semibold">{i + 1}</span>}
                </span>
                <span
                  className={`font-display text-xs font-semibold uppercase tracking-[0.12em] ${i <= step ? "" : "sp-muted"}`}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* step 0 — reserve the seat with their exact Telegram username */}
      {step === 0 && (
        <div className="sp-card pop-in p-6">
          <span className="sticker inline-flex">
            <Icon name="users" size={13} /> step one
          </span>
          <h1 className="font-display mt-3 text-3xl font-semibold">Who are you sparking?</h1>
          <p className="mt-1.5 text-sm font-bold" style={{ color: "var(--muted)" }}>
            Drop their exact <span style={{ color: "var(--ink)" }}>Telegram username</span> — the room seals around that account, so
            only they can take the second seat. Nobody else gets in, even with the link.
          </p>

          <div className="sp-soft mt-4 p-3">
            <div className="flex items-center gap-2 text-xs font-bold" style={{ color: "var(--muted)" }}>
              <TgIcon size={13} /> why a username?
            </div>
            <ul className="mt-1.5 space-y-1 text-[12px] font-bold" style={{ color: "var(--muted)" }}>
              <li>· the invite only opens for that one Telegram account</li>
              <li>· their real name comes straight from Telegram — no typing</li>
              <li>· two seats only, sealed forever after they tap</li>
            </ul>
          </div>

          <div className="mt-5 flex items-center gap-2">
            <span className="font-display text-2xl" style={{ color: "var(--muted)" }}>
              @
            </span>
            <input
              className="sp-input min-w-0 flex-1 text-lg"
              placeholder="username"
              value={handleClean}
              maxLength={32}
              autoCapitalize="off"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setInviteeHandle(e.target.value.replace(/[^A-Za-z0-9_]/g, ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && checkHandle()) setStep(1);
              }}
              autoFocus
            />
          </div>
          {handleError && (
            <p className="mt-2 text-xs font-extrabold" style={{ color: "#E5484D" }}>
              {handleError}
            </p>
          )}
          {handleOk && !handleError && (
            <p className="mt-2 text-xs font-extrabold" style={{ color: "var(--accent)" }}>
              seat reserved for @{handleClean} — only their account opens this room
            </p>
          )}

          <button
            className="sp-btn sp-btn-accent mt-5 w-full"
            disabled={!handleClean}
            onClick={() => {
              if (checkHandle()) setStep(1);
            }}
          >
            Next: make it personal →
          </button>
        </div>
      )}

      {/* step 1 — as many wildcard questions as they want */}
      {step === 1 && (
        <div className="sp-card pop-in p-6">
          <span className="sticker st-lime inline-flex">
            <Icon name="spark" size={13} /> step two
          </span>
          <h1 className="font-display mt-3 text-3xl font-semibold">Add your wildcard cards</h1>
          <p className="mt-1.5 text-sm font-bold" style={{ color: "var(--muted)" }}>
            Slide personal questions into the deck <span style={{ color: "var(--ink)" }}>@{handleClean}</span> will answer — this is
            how you get to know them before the chat even opens. Add as many as you like. You can skip this too.
          </p>
          {wildcards.map((w, wi) => (
            <div key={wi} className="sp-soft mt-5 p-4">
              <div className="flex items-center gap-2">
                <span className="sp-tile t-lime inline-flex h-8 w-8 shrink-0 text-xs font-bold">{wi + 1}</span>
                <input
                  className="sp-input min-w-0 flex-1"
                  placeholder={`Question ${wi + 1} — e.g. "What would make you feel special this week?"`}
                  value={w.prompt}
                  maxLength={120}
                  onChange={(e) => {
                    const next = [...wildcards];
                    next[wi] = { ...w, prompt: e.target.value };
                    setWildcards(next);
                  }}
                />
                <button
                  className="sp-btn shrink-0 px-3 py-2 text-xs"
                  style={{ color: "#E5484D" }}
                  title="remove this wildcard card"
                  onClick={() => setWildcards((ws) => ws.filter((_, i) => i !== wi))}
                >
                  <Icon name="x" size={13} />
                </button>
              </div>

              {/* answer type switch: chips vs free text */}
              <div className="mt-3 flex gap-2">
                {(
                  [
                    ["chips", "answer chips", "check"],
                    ["text", "text field", "feather"],
                  ] as const
                ).map(([mode, label, ic]) => {
                  const on = (w.mode ?? "chips") === mode;
                  return (
                    <button
                      key={mode}
                      className={`sp-chip flex-1 justify-center py-2 text-xs ${on ? "sel" : ""}`}
                      onClick={() => {
                        const next = [...wildcards];
                        next[wi] = { ...w, mode };
                        setWildcards(next);
                      }}
                    >
                      <Icon name={ic} size={13} /> {label}
                    </button>
                  );
                })}
              </div>

              {(w.mode ?? "chips") === "chips" ? (
                <div className="mt-3 space-y-2.5">
                  {w.options.map((o, oi) => (
                    <div key={oi} className="flex items-center gap-2">
                      <input
                        key={oi}
                        className="sp-input min-w-0 flex-1"
                        placeholder={`Answer chip ${oi + 1}`}
                        value={o}
                        maxLength={40}
                        onChange={(e) => {
                          const next = [...wildcards];
                          const opts = [...w.options];
                          opts[oi] = e.target.value;
                          next[wi] = { ...w, options: opts };
                          setWildcards(next);
                        }}
                      />
                      <button
                        className="sp-btn shrink-0 px-3 py-2 text-xs"
                        style={{ color: "#E5484D" }}
                        title="remove this answer chip"
                        onClick={() => {
                          const next = [...wildcards];
                          next[wi] = { ...w, options: w.options.filter((_, i) => i !== oi) };
                          setWildcards(next);
                        }}
                      >
                        <Icon name="x" size={12} />
                      </button>
                    </div>
                  ))}
                  {w.options.length < 8 && (
                    <button
                      className="sp-btn w-full text-sm"
                      onClick={() => {
                        const next = [...wildcards];
                        next[wi] = { ...w, options: [...w.options, ""] };
                        setWildcards(next);
                      }}
                    >
                      + add an answer chip
                    </button>
                  )}
                  <p className="text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                    keep 2–8 chips · they tap one to answer, tap again to drop it
                  </p>
                </div>
              ) : (
                <p
                  className="mt-3 rounded-2xl p-3 text-[12px] font-bold"
                  style={{ background: "var(--surface)", border: "2px dashed var(--border-c)", color: "var(--muted)" }}
                >
                  free text field — they answer in their own words, no chips
                </p>
              )}
            </div>
          ))}

          {wildcards.length < MAX_WILDCARDS && (
            <button
              className="sp-btn sp-btn-pop mt-5 w-full text-sm"
              onClick={() => setWildcards([...wildcards, { prompt: "", options: ["", "", ""], mode: "chips" }])}
            >
              + add a wildcard card {wildcards.length > 0 ? `(${wildcards.length}/${MAX_WILDCARDS})` : ""}
            </button>
          )}
          {wildcards.length >= MAX_WILDCARDS && (
            <p className="mt-3 text-center text-[11px] font-bold" style={{ color: "var(--muted)" }}>
              that&apos;s {MAX_WILDCARDS} — plenty to get to know someone
            </p>
          )}

          {error && (
            <p className="mt-3 text-sm font-extrabold" style={{ color: "#E5484D" }}>
              {error}
            </p>
          )}

          <div className="mt-6 flex gap-3">
            <button className="sp-btn w-full" onClick={() => setStep(0)}>
              ← back
            </button>
            <button className="sp-btn sp-btn-accent w-full" disabled={busy} onClick={create}>
              {busy ? "sealing it…" : "Seal it & get the invite →"}
            </button>
          </div>
          <p className="mt-2 text-center text-[11px] font-bold" style={{ color: "var(--muted)" }}>
            no “locking in”, no matching — the deck goes straight to @{handleClean}, and their answers land in your room
          </p>
        </div>
      )}

      {/* step 2 — the sealed success moment */}
      {step === 2 && room && (
        <div className="pop-in space-y-5">
          <div className="sp-card relative p-6 text-center">
            <div className="absolute -right-2 -top-9 hidden sm:block">
              <SparkBuddy size={84} mood="pumped" body="#B7EC4E" />
            </div>
            <div className="mx-auto w-fit breathe" style={{ color: "var(--accent)" }}>
              <Starburst size={64} spin />
            </div>
            <h1 className="font-display mt-3 text-3xl font-semibold">Your spark is sealed</h1>
            <div
              className="pop-in mx-auto mt-3 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black"
              style={{ background: "var(--pop)", border: "2.5px solid var(--border-c)", color: "#201409", boxShadow: "3px 4px 0 var(--shadow-c)" }}
            >
              <Icon name="check" size={15} /> deck sealed &amp; invite ready
            </div>
            <p className="mt-3 text-sm font-bold" style={{ color: "var(--muted)" }}>
              The room is reserved for <span className="font-black" style={{ color: "var(--ink)" }}>@{prettyHandle()}</span> — the
              invite opens for their account only, and the second seat locks the moment they tap. Their wildcard answers land in
              your room as they flip the deck.
            </p>
          </div>

          <div className="sp-card p-6">
            <div className="font-display text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
              their invite — one tap takes the seat
            </div>
            <RoomLinkRow link={`${typeof window !== "undefined" ? window.location.origin : ""}/r/${room.code}`} showToastText="Room link copied" />
            <div className="mt-4">
              <div className="font-display text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
                or let the kitten deliver it
              </div>
              <p className="mt-1.5 text-xs font-bold" style={{ color: "var(--muted)" }}>
                Opens your bot with the invite pre-loaded — they press START, their Telegram links like a trusted device, and the
                bot seats them by itself.
              </p>
              <RoomLinkRow link={room.botJoinLink} showToastText="Bot invite copied" tg />
            </div>
          </div>

          <button className="sp-btn sp-btn-accent w-full text-base" onClick={() => router.push(`/r/${room.code}`)}>
            <Icon name="spark" size={16} /> Open the room
          </button>
          <button className="sp-btn w-full text-sm" onClick={() => window.location.assign("/create")}>
            make another spark
          </button>
        </div>
      )}
    </main>
  );
}

function RoomLinkRow({ link, showToastText, tg }: { link: string; showToastText: string; tg?: boolean }) {
  const [copied, setCopied] = useState(false);
  const shareText = "I made you a vibe deck. Answer it and the room unlocks — one tap takes the second seat.";
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}`;
  // mobile-first: fire the installed Telegram app (tg://) — the web link is
  // only the fallback (t.me DNS is broken on a lot of mobile networks)
  const appLink = tg ? tgFromWebInvite(link) ?? link : tgShareLink(link, shareText);
  return (
    <div className="sp-soft mt-2 flex flex-wrap items-center gap-2 p-3">
      <span className="min-w-0 flex-1 truncate text-sm font-bold">{link}</span>
      <button
        className="sp-btn text-sm"
        onClick={() => {
          void navigator.clipboard?.writeText(link);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
      >
        <Icon name={copied ? "check" : "link"} size={14} /> {copied ? "copied" : "copy"}
      </button>
      <button
        className="sp-btn sp-btn-sun inline-flex items-center gap-1.5 text-sm"
        onClick={() => openTelegram(appLink, tg ? link : shareUrl)}
      >
        <TgIcon size={14} /> {tg ? "open" : "send"}
      </button>
      <span className="sr-only" aria-live="polite">
        {showToastText}
      </span>
    </div>
  );
}
