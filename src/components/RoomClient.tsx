"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { THEMES, type CardDef } from "@/lib/content";
import type { RoomState } from "@/lib/types";
import { Particles, SparkAvatar, SparkMeter, SparkBuddy, Starburst, TgIcon, Wordmark, useBlip } from "@/components/ui";
import { GameLauncher, DrawRateCard, MusicDock, MiniMusicBar } from "@/components/games";
import { AnswerPreview, DeckAnswerBody } from "@/components/deckCard";
import { Icon, ReactionIcon, type IconName } from "@/components/icons";
import { openTelegram, tgResolveLink, tgShareLink } from "@/lib/tgLinks";

// ─────────────────────────────────────────────────────────────
// The room: onboarding deck → two-way flip → chat + games.
// ─────────────────────────────────────────────────────────────

// the Telegram-style quick reaction row
const QUICK_REACTIONS = ["❤️", "👍", "👎", "🔥", "😂", "👏", "😮", "🙏"];

export default function RoomClient({ code }: { code: string }) {
  const [state, setState] = useState<RoomState | null>(null);
  const [view, setView] = useState<"loading" | "auth" | "blocked" | "notfound" | "ready">("loading");
  const [blockedReason, setBlockedReason] = useState<string>("not-your-spark");
  const [capsuleOpen, setCapsuleOpen] = useState(false);
  const [revealModal, setRevealModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  // fresh me.id for closures — `state` there is captured at effect-mount
  const meIdRef = useRef<string | null>(null);
  meIdRef.current = state?.me.id ?? meIdRef.current;
  const peerTypingRef = useRef(false);
  useEffect(() => {
    peerTypingRef.current = !!state?.peer.typing;
  }, [state?.peer.typing]);
  // the music player folds between the full card and an inline bar in the
  // composer’s tool row — the card itself stays mounted so audio never stops
  const [musicOpen, setMusicOpen] = useState(true);
  const revealWasShown = useRef(false);
  const wasReady = useRef(false);
  const blip = useBlip();

  const showToast = useCallback((t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 3200);
  }, []);

  // the big reveal — the server flips revealShown, the modal pops once
  useEffect(() => {
    if (state?.room.revealShown && !revealWasShown.current) {
      revealWasShown.current = true;
      setRevealModal(true);
      blip.unlock();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.room.revealShown]);

  // a message landed from the other seat — soft tap sound
  const lastSeenMsg = useRef<string | null>(null);
  useEffect(() => {
    const msgs = state?.messages ?? [];
    const last = msgs[msgs.length - 1];
    if (!last) return;
    if (lastSeenMsg.current && last.id !== lastSeenMsg.current) {
      const fromPeer = !!last.senderId && last.senderId !== meIdRef.current;
      if (fromPeer && (last.kind === "text" || last.kind === "voice")) blip.tap();
    }
    lastSeenMsg.current = last.id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.messages]);

  const refresh = useCallback(async (): Promise<RoomState | undefined> => {
    const res = await fetch(`/api/rooms/${code}`, { cache: "no-store" });
    if (res.status === 401) {
      setView("auth");
      return undefined;
    }
    if (res.status === 404) {
      // if we were inside the room, it means the creator just deleted it
      if (wasReady.current) {
        wasReady.current = false;
        setToast("This room was deleted by its creator");
        setTimeout(() => window.location.assign("/"), 1600);
      }
      setView("notfound");
      return undefined;
    }
    if (res.status === 403) {
      const data = await res.json().catch(() => ({}) as { error?: string });
      setBlockedReason(data.error ?? "not-your-spark");
      setView("blocked");
      return undefined;
    }
    const data = (await res.json()) as RoomState;
    setState((s) => {
      if (!s) return data;
      // never drop a bubble that's mid-flight: keep local optimistic messages
      // the server copy doesn't know about yet (poll can outrun the POST)
      const seen = new Set(data.messages.map((m) => m.id));
      const seenOld = new Set(s.messages.map((m) => m.id));
      const peerSent = data.messages.some(
        (m) => !seenOld.has(m.id) && !!m.senderId && m.senderId !== meIdRef.current
      );
      const base = peerSent
        ? { ...data, peer: { ...data.peer, typing: false, typingUntil: null } }
        : data;
      const extras = s.messages.filter((m) => !seen.has(m.id));
      if (extras.length === 0) return base;
      const merged = [...base.messages, ...extras].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
      return { ...base, messages: merged };
    });
    setView("ready");
    wasReady.current = true;
    if (data.room.revealShown) revealWasShown.current = true;
    return data;
  }, [code]);

  // initial load + realtime polling (+ one-time claim link from the Telegram bot)
  useEffect(() => {
    const claimToken = new URLSearchParams(window.location.search).get("claim");
    if (claimToken) {
      fetch("/api/auth/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: claimToken }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (d.ok) {
            window.history.replaceState({}, "", `/r/${code}`);
            window.location.reload();
            return;
          }
          window.history.replaceState({}, "", `/r/${code}`);
        })
        .catch(() => window.history.replaceState({}, "", `/r/${code}`));
    }
    void refresh();

    // ── realtime, polling edition (serverless-safe) ──
    // Every poll doubles as the presence heartbeat, so the same request
    // carries: new messages, reactions, presence, typing hearts, games.
    // Fast while the tab is visible, lazy in the background — and every
    // poll merges server state over local optimistic bubbles.
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      if (stopped) return;
      const visible = document.visibilityState === "visible";
      try {
        if (visible) await refresh();
      } catch {
        /* transient — the next tick retries */
      }
      if (!stopped) timer = setTimeout(tick, visible ? (peerTypingRef.current ? 600 : 1800) : 10_000);
    };
    timer = setTimeout(tick, 1200);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        if (timer) clearTimeout(timer);
        timer = setTimeout(tick, 150);
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  if (view === "loading")
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <div className="sp-card breathe px-8 py-6 text-center">
          <SparkBuddy size={64} mood="pumped" />
          <p className="font-display mt-2 text-lg font-semibold">lighting the candles…</p>
        </div>
      </main>
    );

  if (view === "auth")
    return (
      <Wall
        emoji="lock"
        tile="t-sun"
        title="Connect Telegram first"
        body="Rooms only open for the two Telegram accounts they were created for. Connect yours to continue."
        cta={{ href: `/connect?next=/r/${code}`, label: "Connect Telegram" }}
      />
    );

  if (view === "notfound")
    return (
      <Wall
        emoji="ghost"
        tile="t-sky"
        title="No spark here"
        body="This room link doesn't exist (or the code got mistyped)."
        cta={{ href: "/", label: "Back home" }}
      />
    );

  if (view === "blocked" || !state)
    return blockedReason === "seat-taken" ? (
      <Wall
        emoji="door"
        tile="t-pink"
        title="The seat is taken"
        body="Two seats only — someone already claimed the second one before you. The room is sealed around them now. Ask the creator for a fresh spark."
        cta={{ href: "/", label: "Start your own spark instead" }}
      />
    ) : blockedReason === "reserved-for-other" ? (
      <Wall
        emoji="door"
        tile="t-pink"
        title="This spark is reserved"
        body="The room sealed around one exact Telegram username — and yours isn't it. No exceptions, even with the link. If this invite is meant for you, open it while signed in with the Telegram account the creator wrote down."
        cta={{ href: "/", label: "Start your own spark instead" }}
      />
    ) : (
      <Wall
        emoji="door"
        tile="t-pink"
        title="This spark is private"
        body="This room sealed around exactly two people — and you're not one of them. No exceptions, no joining from the outside."
        cta={{ href: "/", label: "Start your own spark instead" }}
      />
    );

  const themeVars = (THEMES[state.room.theme] ?? THEMES.sunset).vars as React.CSSProperties;

  return (
    <div style={themeVars} className="sp-scene relative min-h-dvh">
      <Particles tier={state.room.spark.tier} />
      {toast && (
        <div className="sp-card pop-in fixed left-1/2 top-4 z-50 -translate-x-1/2 px-4 py-2.5 text-sm font-extrabold">{toast}</div>
      )}

      {state.room.status === "waiting" ? (
        state.me.role === "creator" ? (
          <WaitingCreator state={state} onRefresh={refresh} showToast={showToast} />
        ) : (
          <OnboardingInvitee
            state={state}
            showToast={showToast}
            onDone={async () => {
              blip.unlock();
              await refresh();
            }}
          />
        )
      ) : (
        <ChatRoom
          state={state}
          setState={setState}
          onRefresh={refresh}
          showToast={showToast}
          blip={blip}
          capsuleOpen={capsuleOpen}
          setCapsuleOpen={setCapsuleOpen}
          revealModal={revealModal}
          setRevealModal={setRevealModal}
          musicOpen={musicOpen}
          setMusicOpen={setMusicOpen}
        />
      )}
    </div>
  );
}

// ── walls (auth / blocked / missing) ──────────────────────────

function Wall({ emoji, tile, title, body, cta }: { emoji: IconName; tile: string; title: string; body: string; cta: { href: string; label: string } }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5">
      <Particles tier="flicker" />
      <div className="sp-card pop-in z-10 max-w-sm p-8 text-center">
        <span className={`sp-tile ${tile} mx-auto h-16 w-16`}>
          <Icon name={emoji} size={30} />
        </span>
        <h1 className="font-display mt-4 text-2xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm font-bold" style={{ color: "var(--muted)" }}>{body}</p>
        <a href={cta.href} className="sp-btn sp-btn-accent mt-5 w-full">
          {cta.label}
        </a>
      </div>
    </main>
  );
}

// ── creator waiting room ──────────────────────────────────────

function WaitingCreator({
  state,
  onRefresh,
  showToast,
}: {
  state: RoomState;
  onRefresh: () => Promise<RoomState | undefined>;
  showToast: (t: string) => void;
}) {
  const link = typeof window !== "undefined" ? `${window.location.origin}/r/${state.room.code}` : `/r/${state.room.code}`;
  const them = state.room.inviteeHandle ? `@${state.room.inviteeHandle}` : state.room.inviteeName.trim() || "them";
  const shareText = "I made you a vibe deck. Answer it and the room unlocks — one tap takes the second seat.";
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}`;
  const answeredByThem = state.theirAnswers.filter(Boolean).length;
  const totalCards = state.cards.length;
  const [botBusy, setBotBusy] = useState(false);
  const [botUser, setBotUser] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/bot/status")
      .then((r) => r.json())
      .then((d) => setBotUser(d.configured ? d.username : null))
      .catch(() => setBotUser(null));
  }, []);

  return (
    <main className="relative mx-auto min-h-dvh max-w-xl px-5 pb-16 pt-6">
      <Particles tier="flicker" />
      <div className="mb-7 flex items-center justify-between">
        <Link href="/" className="sp-btn text-sm">
          ← home
        </Link>
        <span
          className="sticker inline-flex"
          style={{ background: state.room.inviteeJoined ? "#B7EC4E" : "#FFD84D" }}
        >
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${state.room.inviteeJoined ? "breathe" : ""}`}
            style={{ background: "#201409" }}
          />
          {state.room.inviteeJoined ? "they're in" : "waiting"}
        </span>
      </div>

      <div className="sp-card pop-in p-4 sm:p-6">
        <div className="flex items-start justify-between">
          <span className={`sp-tile t-pink h-12 w-12`}>
            <Icon name="lock" size={22} />
          </span>
          <Starburst size={40} color="#B7EC4E" />
        </div>
        <h1 className="font-display mt-3 text-[1.55rem] font-semibold leading-tight sm:text-3xl">Your spark is sealed</h1>
        <p className="mt-1.5 text-sm font-bold" style={{ color: "var(--muted)" }}>
          Reserved for <span className="font-black" style={{ color: "var(--ink)" }}>{them}</span> — the invite only opens for that
          Telegram account, and the second seat locks the moment they tap. Nobody else gets in, even with the URL.
        </p>

        <div className="sp-soft mt-5 flex flex-wrap items-center gap-2 p-3">
          <span className="min-w-0 flex-1 truncate text-xs font-bold sm:text-sm">{link}</span>
          <button
            className="sp-btn text-sm"
            onClick={() => {
              void navigator.clipboard?.writeText(link);
              showToast("Link copied");
            }}
          >
            <Icon name="link" size={14} /> copy
          </button>
          <button
            className="sp-btn sp-btn-sun inline-flex items-center gap-1.5 text-sm"
            onClick={() => openTelegram(tgShareLink(link, shareText), shareUrl)}
          >
            <TgIcon size={14} /> send
          </button>
        </div>

        <div className="sp-soft mt-3 p-3">
          <div className="font-display text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
            or let the kitten deliver it
          </div>
          <p className="mt-1.5 text-xs font-bold" style={{ color: "var(--muted)" }}>
            This link opens @{botUser ?? "your bot"} with the invite pre-loaded — they tap once, their Telegram links like a trusted
            device, and the room seats them automatically.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {botUser ? (
              <>
                <button
                  className="sp-btn sp-btn-sun inline-flex items-center gap-1.5 text-sm"
                  onClick={() =>
                    openTelegram(
                      tgResolveLink(botUser, `join_${state.room.code}`),
                      `https://t.me/${botUser}?start=join_${state.room.code}`
                    )
                  }
                >
                  <TgIcon size={14} /> bot invite
                </button>
                <button
                  className="sp-btn text-sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(`https://t.me/${botUser}?start=join_${state.room.code}`);
                    showToast("Bot invite copied");
                  }}
                >
                  <Icon name="link" size={14} /> copy
                </button>
              </>
            ) : (
              <p className="text-xs font-extrabold" style={{ color: "var(--muted)" }}>
                no bot connected yet — send the room link directly, or connect one on the connect page
              </p>
            )}
          </div>
        </div>

        <div className="mt-6">
          <div className="font-display mb-1.5 text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
            deck progress
          </div>
          {state.room.inviteeJoined ? (
            <div className="text-sm font-extrabold">
              {answeredByThem >= totalCards
                ? "Deck complete — opening the room…"
                : `They're flipping through your cards — ${answeredByThem}/${totalCards} answered`}
            </div>
          ) : (
            <div className="text-sm font-extrabold">
              Waiting for <span className="font-black">{them}</span> to tap the link — the seat opens for their account only…
            </div>
          )}
          <div className="sp-meter-track mt-2.5 w-full">
            <div className="sp-meter-fill" style={{ width: `${(answeredByThem / Math.max(1, totalCards)) * 100}%` }} />
          </div>
        </div>

        {/* their answers — live, the whole point of the wildcards */}
        <div className="mt-6 space-y-2.5">
          <div className="font-display text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
            {them}&apos;s answers — live, as they flip the deck
          </div>
          {state.cards.map((c, i) => {
            const theirs = state.theirAnswers[i];
            return (
              <div key={c.id} className="sp-flat flex items-center justify-between gap-3 p-2.5 text-sm font-extrabold">
                <span className="truncate">{c.prompt}</span>
                <span className="shrink-0" style={{ color: "var(--accent)" }}>
                  {theirs ? (
                    <AnswerPreview card={cardToDef(c)} value={theirs.value} compact />
                  ) : (
                    <span style={{ color: "var(--muted)" }}>waiting…</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>

        {!state.room.inviteeJoined && !state.room.demo && (
          <div className="sp-soft mt-5 p-4">
            <div className="font-display text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
              just testing?
            </div>
            <p className="mt-1.5 text-xs font-bold" style={{ color: "var(--muted)" }}>
              Seat The Unknown Kitten in the other chair — it answers your deck, texts back and plays every game. A real invitee
              can't join while it's seated.
            </p>
            <button
              className="sp-btn sp-btn-pop mt-3 w-full text-sm"
              disabled={botBusy}
              onClick={async () => {
                setBotBusy(true);
                const res = await fetch(`/api/rooms/${state.room.code}/bot`, { method: "POST" });
                const data = await res.json();
                setBotBusy(false);
                if (!res.ok) showToast(data.error ?? "The kitten is busy");
                else showToast("🐈‍⬛ The kitten took the other seat");
                await onRefresh();
              }}
            >
              {botBusy ? "waking the kitten…" : "🐈‍⬛ let the kitten demo it"}
            </button>
          </div>
        )}

        <button className="sp-btn mt-6 w-full text-sm" onClick={() => void onRefresh()}>
          <Icon name="refresh" size={14} /> check for updates
        </button>
      </div>
    </main>
  );
}

// ── invitee onboarding: the two-way flip deck ─────────────────

function OnboardingInvitee({ state, showToast, onDone }: { state: RoomState; showToast: (t: string) => void; onDone: () => void }) {
  const [idx, setIdx] = useState(0);
  const [flips, setFlips] = useState<{ cardIdx: number; mine: string; theirs: string }[]>([]);
  const [showFlip, setShowFlip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const card = state.cards[idx];
  const total = state.cards.length;
  const alreadyMine = state.myAnswers[idx] ?? null;

  async function submit(value: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/rooms/${state.room.code}/answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: card.id, value }),
      });
      const data = await res.json();
      if (!res.ok) {
        console.error("SPARK submit failed", res.status, data);
        showToast(data.error ?? "Couldn't save that — tap again");
        return;
      }
      setFlips((f) => [
        ...f.filter((x) => x.cardIdx !== idx),
        {
          cardIdx: idx,
          mine: data.flip?.mine ?? value,
          theirs: data.flip?.theirs ?? "",
        },
      ]);
      setShowFlip(true);
    } catch (err) {
      console.error("SPARK submit error", err);
      showToast("Network hiccup — try again");
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    setShowFlip(false);
    if (idx + 1 >= total) {
      // last card — unlock the room
      setBusy(true);
      try {
        await fetch(`/api/rooms/${state.room.code}/complete`, { method: "POST" });
      } catch {}
      setBusy(false);
      setCelebrate(true);
      setTimeout(onDone, 2200);
    } else {
      setIdx((i) => i + 1);
    }
  }

  // auto-advance: after the two-way flip lands, the deck moves on by itself —
  // no dead end, no stuck card. Tapping "next" skips the wait.
  useEffect(() => {
    if (!showFlip) return;
    const t = setTimeout(() => void next(), 2800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFlip, idx]);

  if (celebrate)
    return (
      <main className="flex min-h-dvh items-center justify-center px-5">
        <Particles tier="blaze" />
        <div className="sp-card pop-in z-10 max-w-sm p-8 text-center">
          <div className="mx-auto w-fit" style={{ color: "var(--accent)" }}>
            <Starburst size={64} spin />
          </div>
          <h1 className="font-display mt-3 text-3xl font-semibold">Room unlocked</h1>
          <p className="mt-2 text-sm font-bold" style={{ color: "var(--muted)" }}>
            Your theme locked in. The chat is opening…
          </p>
        </div>
      </main>
    );

  const flip = flips.find((f) => f.cardIdx === idx);

  return (
    <main className="relative mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-8 pt-6">
      <Particles tier="flicker" />
      {/* header */}
      <div className="mb-4 flex items-center justify-between">
        <div className="font-display text-xl font-semibold">
          vibe deck <span style={{ color: "var(--muted)" }}>· for you</span>
        </div>
        <span className="sp-chip" style={{ cursor: "default" }}>
          {idx + 1}/{total}
        </span>
      </div>
      <div className="sp-meter-track mb-6 w-full">
        <div className="sp-meter-fill" style={{ width: `${((idx + (showFlip ? 1 : 0)) / total) * 100}%` }} />
      </div>

      {showFlip && flip ? (
        /* ── sealed in: your answer saved, deck moves on — getting to know you, no comparing ── */
        <div className="sp-card flip-in p-4 sm:p-6" key={`flip-${idx}`}>
          <div className="flex items-center justify-between">
            <span className="sticker st-lime inline-flex text-[10px]">sealed in</span>
            <span className="sp-chip" style={{ cursor: "default" }}>
              {idx + 1}/{total}
            </span>
          </div>
          <p className="font-display mt-3 text-xl font-semibold leading-tight sm:text-2xl">{card.prompt}</p>
          <div className="sp-soft mt-5 p-4 text-center">
            <div className="mx-auto w-fit">
              <SparkAvatar anon={state.me.role === "creator" ? "A" : "B"} size={40} />
            </div>
            <div className="font-display mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
              your answer
            </div>
            <div className="mt-2.5">
              <AnswerPreview card={cardToDef(card)} value={flip.mine} />
            </div>
          </div>
          <div
            className="pop-in mt-5 flex items-center justify-center gap-2.5 rounded-2xl p-4 text-center"
            style={{
              background: "var(--surface2)",
              border: "2.5px solid var(--border-c)",
              boxShadow: "4px 4px 0 var(--shadow-c)",
              color: "var(--ink)",
            }}
          >
            <span className="inline-flex">
              <Icon name="check" size={22} style={{ color: "var(--accent)" }} />
            </span>
            <span className="font-display text-sm font-semibold leading-snug">
              Saved — they see it the moment they check the room. Every card brings them a little closer to knowing you.
            </span>
          </div>
          <div className="sp-meter-track mt-4 h-2.5 w-full overflow-hidden" style={{ boxShadow: "none" }}>
            <div className="sp-meter-fill h-full" style={{ width: "100%", borderRight: "none", animation: "autoAdvance 2.8s linear forwards" }} />
          </div>
          <button className="sp-btn sp-btn-accent mt-4 w-full" onClick={next} disabled={busy}>
            {idx + 1 >= total ? (
              <span className="inline-flex items-center gap-2">
                <Icon name="key" size={16} /> Unlock the room
              </span>
            ) : (
              "Next card →"
            )}
          </button>
          <p className="mt-2.5 text-center text-[11px] font-extrabold" style={{ color: "var(--muted)" }}>
            {idx + 1 >= total ? "unlocking by itself — tap to skip the wait" : "next card arrives by itself — tap to skip the wait"}
          </p>
        </div>
      ) : (
        /* ── the card itself ── */
        <div className="sp-card pop-in p-4 sm:p-6" key={`card-${idx}`}>
          <div className="flex items-center justify-between">
            <span className="font-display text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
              card {idx + 1}/{total} {card.custom ? "· their wildcard" : ""}
            </span>
            {card.custom && <span className="sticker st-lime inline-flex text-[10px]">wildcard</span>}
          </div>
          <p className="font-display mt-2 text-[1.35rem] font-semibold leading-tight sm:text-[1.7rem]">{card.prompt}</p>
          <div className="mt-4 sm:mt-6">
            <DeckAnswerBody card={cardToDef(card)} value={alreadyMine} onPick={(v) => submit(v)} />
          </div>
          <p className="mt-4 text-center text-xs font-extrabold sm:mt-6" style={{ color: "var(--muted)" }}>
            {card.kind === "multi"
              ? "pick up to 3 — tap a chip again to drop it · or write your own"
              : card.kind === "wildtext"
                ? "type it in your own words — then lock it in"
                : "tap an answer, tap again to drop it — nothing locks until you say so"}
          </p>
        </div>
      )}
    </main>
  );
}

function cardToDef(c: RoomState["cards"][number]): CardDef {
  return {
    kind: c.kind as CardDef["kind"],
    prompt: c.prompt,
    options: c.kind === "thisorthat" ? undefined : (c.options as CardDef["options"]),
    pairs: c.kind === "thisorthat" ? (c.options as CardDef["pairs"]) : undefined,
  };
}

// ── the active room: chat + inline games ──────────────────────

function ChatRoom({
  state,
  setState,
  onRefresh,
  showToast,
  blip,
  capsuleOpen,
  setCapsuleOpen,
  revealModal,
  setRevealModal,
  musicOpen,
  setMusicOpen,
}: {
  state: RoomState;
  setState: React.Dispatch<React.SetStateAction<RoomState | null>>;
  onRefresh: () => Promise<RoomState | undefined>;
  showToast: (t: string) => void;
  blip: { go: () => void; tap: () => void; match: () => void; unlock: () => void };
  capsuleOpen: boolean;
  setCapsuleOpen: (v: boolean) => void;
  revealModal: boolean;
  setRevealModal: (v: boolean) => void;
  musicOpen: boolean;
  setMusicOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const [draft, setDraft] = useState("");
  const [gameBusy, setGameBusy] = useState<string | null>(null);
  const [bursts, setBursts] = useState<{ key: number; msgId: string }[]>([]);
  const [nudgeLeft, setNudgeLeft] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [menu, setMenu] = useState<{ msg: RoomState["messages"][number]; x: number; y: number } | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: string; snippet: string; anonName: string } | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [kebabOpen, setKebabOpen] = useState(false);
  const menuOpenedAt = useRef(0);
  const longPress = useRef<{ timer: ReturnType<typeof setTimeout> | null; x: number; y: number }>({ timer: null, x: 0, y: 0 });
  const streamRef = useRef<HTMLDivElement>(null);

  // nudge cooldown ticker
  useEffect(() => {
    if (nudgeLeft <= 0) return;
    const t = setInterval(() => setNudgeLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [nudgeLeft > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const peerLabel = state.peer.anonName;
  const revealMsg = state.messages.find((m) => m.kind === "reveal");

  // auto-scroll — only when the user is already at the bottom (no yanking around)
  const nearBottom = useRef(true);
  useEffect(() => {
    const el = streamRef.current;
    if (!el) return;
    const onScroll = () => {
      nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    const el = streamRef.current;
    if (el && nearBottom.current) el.scrollTo({ top: el.scrollHeight, behavior: "auto" });
  }, [state.messages.length, state.messages]);

  // typing ping — “I’m writing something” rides the same SSE bus. Throttled
  // so a full sentence costs at most one tiny POST every 2 seconds.
  const typingUntilMs = state?.peer.typingUntil ? new Date(state.peer.typingUntil).getTime() : 0;
  useEffect(() => {
    if (!typingUntilMs || typingUntilMs <= Date.now()) return;
    const t = setTimeout(() => {
      setState((s) => (s ? { ...s, peer: { ...s.peer, typing: false, typingUntil: null } } : s));
    }, typingUntilMs - Date.now() + 40);
    return () => clearTimeout(t);
  }, [typingUntilMs, setState]);

  const lastTypingPing = useRef(0);
  const typingSentRef = useRef(false);
  useEffect(() => {
    const active = !!draft.trim();
    const now = Date.now();
    if (active) {
      if (now - lastTypingPing.current < 900) return;
      lastTypingPing.current = now;
      typingSentRef.current = true;
      void fetch(`/api/rooms/${state.room.code}/typing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: true }),
      }).catch(() => {});
    } else if (typingSentRef.current) {
      typingSentRef.current = false;
      lastTypingPing.current = 0;
      void fetch(`/api/rooms/${state.room.code}/typing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: false }),
      }).catch(() => {});
    }
  }, [draft, state.room.code]);

  async function sendText(text: string) {
    const content = text.trim();
    if (!content) return;
    typingSentRef.current = false;
    lastTypingPing.current = 0;
    setDraft("");
    const res = await fetch(`/api/rooms/${state.room.code}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "text", content, replyTo }),
    });
    const data = await res.json();
    if (res.ok) {
      setStateOptimistic(data.message);
      void onRefresh();
    }
    setReplyTo(null);
  }

  async function sendMedia(kind: "sticker" | "gif", url: string) {
    const res = await fetch(`/api/rooms/${state.room.code}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, content: "", meta: { url }, replyTo }),
    });
    const data = await res.json();
    if (res.ok && data.message) {
      setStateOptimistic(data.message);
      void onRefresh();
    }
    setReplyTo(null);
  }

  function setStateOptimistic(msg: RoomState["messages"][number]) {
    setState((s) => (s && !s.messages.some((m) => m.id === msg.id) ? { ...s, messages: [...s.messages, { ...msg, mine: true }] } : s));
  }

  async function gameAction(gameId: string, action: string, payload?: Record<string, unknown>) {
    await fetch(`/api/rooms/${state.room.code}/games/${gameId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload: payload ?? {} }),
    });
    await onRefresh();
  }

  async function createGame(type: string) {
    setGameBusy(type);
    const res = await fetch(`/api/rooms/${state.room.code}/games`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type }),
    });
    const data = await res.json();
    setGameBusy(null);
    if (!res.ok) showToast(data.error === "already-open" ? "That game is already open in the thread" : data.error ?? "Could not start");
    else blip.unlock();
    await onRefresh();
  }

  async function sendNudge() {
    if (nudgeLeft > 0) return;
    const res = await fetch(`/api/rooms/${state.room.code}/nudge`, { method: "POST" });
    const data = await res.json();
    if (res.status === 429 || data.ok === false) {
      showToast("The kitten just flew — give it a minute");
      setNudgeLeft(60);
      return;
    }
    setNudgeLeft(60);
    blip.tap();
    showToast(data.delivered ? "🐾 Kitten delivered — they'll feel it in Telegram" : "🐾 Nudge pinned to the chat");
    await onRefresh();
  }

  async function deleteRoom() {
    const res = await fetch(`/api/rooms/${state.room.code}/delete`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error ?? "Could not delete the room");
      return;
    }
    setDeleteOpen(false);
    showToast("Room deleted — the chat id is retired");
    setTimeout(() => window.location.assign("/"), 900);
  }

  function react(msg: RoomState["messages"][number], emoji: string) {
    // server toggles: tap again takes it back — Telegram style
    void fetch(`/api/rooms/${state.room.code}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "reaction", messageId: msg.id, emoji }),
    });
    blip.match();
  }

  async function delMsg(id: string) {
    const res = await fetch(`/api/rooms/${state.room.code}/messages/${id}`, { method: "DELETE" });
    if (res.ok) {
      setState((s) =>
        s
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.id === id ? { ...m, content: "", meta: { ...(m.meta ?? {}), deleted: true } } : m
              ),
            }
          : s
      );
      showToast("Message deleted");
    } else {
      showToast("You can only take back your own messages");
    }
  }

  function snippetOf(m: RoomState["messages"][number]): string {
    if (m.meta && typeof m.meta === "object" && (m.meta as { deleted?: boolean }).deleted) return "deleted message";
    if (m.kind === "voice") return "a voice note";
    if (m.kind === "sticker") return "a sticker";
    if (m.kind === "gif") return "a gif";
    return m.content.slice(0, 120);
  }

  function openMenuAt(msg: RoomState["messages"][number], x: number, y: number) {
    menuOpenedAt.current = Date.now();
    setMenu({ msg, x, y });
  }

  function startReply(msg: RoomState["messages"][number]) {
    setReplyTo({ id: msg.id, snippet: snippetOf(msg), anonName: msg.mine ? "yourself" : peerLabel });
    setMenu(null);
  }

  function jumpTo(id: string) {
    const el = document.querySelector(`[data-mid="${CSS.escape(id)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlashId(id);
    setTimeout(() => setFlashId(null), 1100);
  }

  // long-press (mobile) → message menu. Moving the finger cancels; the
  // ghost click afterwards is swallowed by the overlay's freshness guard.
  function pressStart(msg: RoomState["messages"][number], e: React.TouchEvent) {
    const t = e.touches[0];
    if (!t || (e.target as HTMLElement)?.tagName === "AUDIO") return;
    longPress.current = { timer: null, x: t.clientX, y: t.clientY };
    longPress.current.timer = setTimeout(() => {
      longPress.current.timer = null;
      openMenuAt(msg, longPress.current.x, longPress.current.y);
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        try {
          navigator.vibrate(14);
        } catch {
          /* no haptics */
        }
      }
    }, 430);
  }
  function pressMove(e: React.TouchEvent) {
    const t = e.touches[0];
    if (!t || !longPress.current.timer) return;
    if (Math.abs(t.clientX - longPress.current.x) > 12 || Math.abs(t.clientY - longPress.current.y) > 12) {
      clearTimeout(longPress.current.timer);
      longPress.current.timer = null;
    }
  }
  function pressEnd() {
    if (longPress.current.timer) {
      clearTimeout(longPress.current.timer);
      longPress.current.timer = null;
    }
  }

  function doubleTapBubble(msg: RoomState["messages"][number]) {
    const emoji = ["❤️", "🔥", "😂", "✨"][Math.floor(Math.random() * 4)];
    const key = Date.now() + Math.random();
    setBursts((b) => [...b, { key, msgId: msg.id }]);
    setTimeout(() => setBursts((b) => b.filter((x) => x.key !== key)), 1000);
    blip.match();
    react(msg, emoji);
  }

  function renderMessage(m: RoomState["messages"][number]) {
    const key = m.id;

    if (m.kind === "system") {
      return (
        <div key={key} className="pop-in my-2.5 text-center">
          <span className="sp-chip text-xs" style={{ cursor: "default" }}>
            <Icon name="spark" size={12} style={{ color: "var(--accent)" }} />
            {m.content}
          </span>
        </div>
      );
    }

    if (m.kind === "game") {
      const game = state.games.find((g) => g.id === (m.meta as { gameId?: string })?.gameId);
      if (!game) return null;
      if (game.type === "draw_rate") {
        return (
          <div key={key} className="pop-in my-2.5 flex justify-center">
            <DrawRateCard game={game} state={state} onAction={gameAction} />
          </div>
        );
      }
      if (game.type === "music_room") {
        // the ONE player lives in the dock above the composer — the stream
        // only carries a slim pointer so it never stacks parallel players
        const live = game.status !== "closed" && game.status !== "done";
        return (
          <div key={key} className="pop-in my-2.5 flex justify-center">
            <div className="sp-soft flex w-full max-w-md items-center gap-2 p-2.5">
              <Icon name="music" size={15} style={{ color: "var(--accent)" }} />
              <span className="min-w-0 flex-1 text-sm font-extrabold">
                {live ? "Music Room is live" : "Music Room — the headphones are back on the hook"}
              </span>
              {live && (
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider"
                  style={{ background: "var(--sun)", border: "1.5px solid var(--border-c)", color: "#201409" }}
                >
                  player above
                </span>
              )}
            </div>
          </div>
        );
      }
      // games retired from the suite — kept quiet in old threads
      return (
        <div key={key} className="pop-in my-2.5 flex justify-center">
          <div className="sp-card mt-1 max-w-md p-3">
            <span className="sp-chip text-xs" style={{ cursor: "default" }}>
              <Icon name="jar" size={12} style={{ color: "var(--muted)" }} /> an older game lived here — it retired
            </span>
          </div>
        </div>
      );
    }

    if (m.kind === "icebreakers") {
      const items = (m.meta as { items?: string[] })?.items ?? [];
      return (
        <div key={key} className="pop-in my-2.5 flex justify-center">
          <div className="sp-soft w-full max-w-md p-4">
            <div className="font-display inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
              <Icon name="chat" size={13} /> starters from your deck
            </div>
            <div className="mt-3 space-y-2">
              {items.map((it, ii) => (
                <button key={ii} className="sp-chip w-full justify-start text-left text-sm" onClick={() => setDraft(it)}>
                  {it}
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-[11px] font-bold" style={{ color: "var(--muted)" }}>
              tap one to pre-fill the composer
            </p>
          </div>
        </div>
      );
    }

    if (m.kind === "rescue") {
      const meta = m.meta as { question?: string; a?: string; b?: string };
      return (
        <div key={key} className="pop-in my-2.5 flex justify-center">
          <div className="sp-card w-full max-w-md p-4" style={{ boxShadow: "6px 7px 0 var(--accent)" }}>
            <div className="font-display inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--accent)" }}>
              <Icon name="zap" size={13} /> spark rescue
            </div>
            <p className="font-display mt-1.5 text-lg font-semibold leading-snug">{meta.question}</p>
            <div className="mt-3.5 flex gap-2.5">
              {[meta.a, meta.b].map((opt, oi) => (
                <button key={oi} className="sp-chip flex-1 justify-center text-sm" onClick={() => sendText(`I'd rather ${oi === 0 ? meta.a : meta.b} — you?`)}>
                  {opt}
                </button>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (m.kind === "reveal") {
      const meta = m.meta as { creator?: { displayName: string; handle: string }; invitee?: { displayName: string; handle: string } | null };
      return (
        <div key={key} className="pop-in my-2.5 flex justify-center">
          <div className="sp-card w-full max-w-md p-4 text-center" style={{ boxShadow: "6px 7px 0 var(--accent)" }}>
            <div className="mx-auto w-fit" style={{ color: "var(--accent)" }}>
              <Icon name="gift" size={30} />
            </div>
            <div className="font-display mt-1.5 text-xl font-semibold">The big reveal</div>
            <div className="mt-3.5 grid grid-cols-2 gap-3">
              {[["A", meta.creator], ["B", meta.invitee ?? { displayName: "—", handle: "pending" }]].map(([anon, p]) => (
                <div key={anon as string} className="sp-soft p-3.5">
                  <div className="mx-auto w-fit">
                    <SparkAvatar anon={anon as "A" | "B"} size={38} revealed />
                  </div>
                  <div className="font-display mt-1.5 text-sm font-semibold">{(p as { displayName: string }).displayName}</div>
                  <div className="text-xs font-bold" style={{ color: "var(--muted)" }}>
                    @{(p as { handle: string }).handle}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    // ── personal bubbles: text / voice / sticker / gif (+ deleted tombstones) ──
    const meta = (m.meta ?? {}) as {
      audio?: string;
      url?: string;
      deleted?: boolean;
      replyTo?: { id: string; snippet: string; anonName: string };
      reactions?: Record<string, number>;
      reactionsBy?: Record<string, string[]>;
    };
    const reactions = (meta.reactions ?? {}) as Record<string, number>;
    const reactionsBy = (meta.reactionsBy ?? {}) as Record<string, string[]>;
    const deleted = !!meta.deleted;
    const quote = meta.replyTo && !deleted ? meta.replyTo : null;

    const QuoteBlock = ({ dark }: { dark: boolean }) =>
      quote ? (
        <button
          className="sp-quote"
          onClick={(e) => {
            e.stopPropagation();
            jumpTo(quote.id);
          }}
          title="jump to the original message"
        >
          <span className="shrink-0 opacity-80">
            <Icon name="reply" size={12} />
          </span>
          <span className="min-w-0">
            <span
              className="block text-[10px] font-black uppercase tracking-wider"
              style={{ color: dark ? "rgba(255,255,255,0.85)" : "var(--accent)" }}
            >
              {quote.anonName}
            </span>
            <span className="block truncate text-[11px] font-bold">{quote.snippet}</span>
          </span>
        </button>
      ) : null;

    const bubbleHandlers = {
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        openMenuAt(m, e.clientX, e.clientY);
      },
      onTouchStart: (e: React.TouchEvent) => pressStart(m, e),
      onTouchMove: pressMove,
      onTouchEnd: pressEnd,
      onDoubleClick: () => doubleTapBubble(m),
    };

    const ReactionsRow = () =>
      Object.keys(reactions).length > 0 ? (
        <div className={`mt-1 flex flex-wrap gap-1 ${m.mine ? "justify-end" : "justify-start"}`}>
          {Object.entries(reactions).map(([e, n]) => {
            const mine = (reactionsBy[e] ?? []).includes(state.me.id);
            return (
              <button
                key={e}
                className={`sp-react-chip ${mine ? "mine" : ""}`}
                onClick={() => react(m, e)}
                title={mine ? "tap to take it back" : "react too"}
              >
                <ReactionIcon emoji={e} size={13} /> {n}
              </button>
            );
          })}
        </div>
      ) : null;

    return (
      <div
        key={key}
        data-mid={m.id}
        className={`pop-in my-2 flex flex-col ${m.mine ? "items-end" : "items-start"}`}
      >
        <div className={`relative max-w-[85%] sm:max-w-[80%] ${flashId === m.id ? "sp-flash" : ""}`}>
          {m.kind === "sticker" && !deleted && meta.url ? (
            /* ── sticker: transparent, no bubble background ── */
            <div className={`flex flex-col items-${m.mine ? "end" : "start"}`}>
              {quote && (
                <button className="sp-quote mb-1" style={{ background: "var(--surface)", border: "2px solid var(--border-c)" }} onClick={() => jumpTo(quote.id)}>
                  <span className="shrink-0 opacity-80">
                    <Icon name="reply" size={12} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[10px] font-black uppercase tracking-wider" style={{ color: "var(--accent)" }}>
                      {quote.anonName}
                    </span>
                    <span className="block truncate text-[11px] font-bold">{quote.snippet}</span>
                  </span>
                </button>
              )}
              <button
                className="block cursor-pointer rounded-lg"
                {...bubbleHandlers}
                title="tap-and-hold to react or reply"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={meta.url}
                  alt="sticker"
                  draggable={false}
                  className="max-h-[190px] min-h-[72px] min-w-[72px] max-w-[190px] object-contain"
                />
              </button>
              <ReactionsRow />
            </div>
          ) : m.kind === "gif" && !deleted && meta.url ? (
            /* ── gif: bubble-wrapped moving picture ── */
            <div className={`cursor-pointer px-2 py-2 font-bold ${m.mine ? "sp-bubble-me" : "sp-bubble-other"}`} {...bubbleHandlers}>
              <QuoteBlock dark={m.mine} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={meta.url}
                alt="gif"
                draggable={false}
                className="max-h-[240px] w-auto max-w-full rounded-xl"
              />
              <ReactionsRow />
            </div>
          ) : m.kind === "voice" && !deleted && meta.audio ? (
            /* ── voice note ── */
            <div className={`relative px-3.5 py-3 ${m.mine ? "sp-bubble-me" : "sp-bubble-other"}`} style={{ maxWidth: "100%" }}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-black opacity-75">
                  <Icon name="mic" size={12} /> {m.mine ? "you" : peerLabel} · voice note
                </div>
                <button
                  className="sp-btn px-2 py-1 text-[10px]"
                  onClick={(e) => {
                    e.stopPropagation();
                    openMenuAt(m, (e as React.MouseEvent).clientX, (e as React.MouseEvent).clientY);
                  }}
                  title="react · reply · delete"
                >
                  <Icon name="dots" size={12} />
                </button>
              </div>
              {quote && <QuoteBlock dark={m.mine} />}
              <audio controls src={meta.audio} className="h-9 max-w-full" />
              <ReactionsRow />
            </div>
          ) : (
            /* ── plain text (or a deleted tombstone) ── */
            <div
              className={`cursor-pointer px-3.5 py-2.5 font-bold sp-longpress ${m.mine ? "sp-bubble-me" : "sp-bubble-other"}`}
              {...bubbleHandlers}
              title="tap-and-hold to react or reply"
            >
              {deleted ? (
                <div className="flex items-center gap-1.5 italic opacity-75">
                  <Icon name="trash" size={12} /> message deleted
                </div>
              ) : (
                <>
                  <QuoteBlock dark={m.mine} />
                  <span className="whitespace-pre-wrap break-words">{m.content}</span>
                </>
              )}
              <ReactionsRow />
            </div>
          )}
          {bursts
            .filter((b) => b.msgId === m.id)
            .map((b) => (
              <span key={b.key}>
                {(["heart", "flame", "sparkles", "star", "match"] as IconName[]).map((e, ei) => (
                  <span
                    key={ei}
                    className="burst-emoji"
                    style={{
                      left: `${10 + ei * 18}%`,
                      top: 0,
                      color: "var(--accent)",
                      ["--bx" as string]: `${(Math.random() - 0.5) * 60}px`,
                      ["--br" as string]: `${(Math.random() - 0.5) * 90}deg`,
                    }}
                  >
                    <Icon name={e} size={16} />
                  </span>
                ))}
              </span>
            ))}
        </div>
      </div>
    );
  }

  // the ONE music player — the latest active music room, docked above the
  // composer. Opening music twice re-anchors the same game server-side, so
  // parallel players can't happen; the dock renders the newest one only.
  const activeMusic = [...state.games]
    .reverse()
    .find((g) => g.type === "music_room" && (g.status === "open" || g.status === "live"));

  // the deck, answered — every card either of you locked in, with BOTH sides
  // next to each other. This is what the capsule is for: the invitee lands in
  // the chat right after the last flip and could never scroll back to see
  // what the creator answered — now it lives here forever, for both seats.
  const answeredCards = state.cards
    .map((c, i) => ({
      card: c,
      mine: state.myAnswers[i] ?? null,
      theirs: state.theirAnswers[i]?.value ?? null,
    }))
    .filter((x) => x.mine || x.theirs);

  const revealData = revealMsg?.meta as
    | { creator?: { displayName: string; handle: string }; invitee?: { displayName: string; handle: string } | null }
    | undefined;

  return (
    <div
      className="relative mx-auto flex h-dvh max-w-xl flex-col overflow-hidden px-2 sm:px-3"
      style={{
        paddingTop: "max(0.65rem, env(safe-area-inset-top))",
        paddingBottom: "max(0.4rem, env(safe-area-inset-bottom))",
      }}
    >
      {/* header — compact on phones: nudge + a kebab for everything else */}
      <header className="sp-card z-40 flex shrink-0 items-center gap-2 p-2 sm:gap-2.5 sm:px-4 sm:py-3">
        <SparkAvatar anon={state.me.role === "creator" ? "A" : "B"} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-display text-[15px] font-semibold sm:text-base">
              {state.room.revealShown ? `with ${peerLabel}` : `Private spark · ${peerLabel}`}
            </span>
            <span
              className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${state.peer.present ? "breathe" : ""}`}
              style={{
                background: state.peer.present ? "#3BA55D" : "var(--muted)",
                border: "1.5px solid var(--border-c)",
              }}
              title={state.peer.present ? "online" : "away"}
            />
          </div>
          <div className="mt-1 flex items-center gap-2">
            <div className="w-[86px] sm:w-[200px]">
              <SparkMeter level={state.room.spark.level} tier={state.room.spark.tier} compact />
            </div>
            <span
              className="inline-flex min-w-0 items-center gap-1 truncate rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider max-sm:hidden"
              style={{ background: "var(--surface2)", border: "1.5px solid var(--border-c)", color: "var(--muted)" }}
              title="This private chat has a fixed id — it lives forever unless the creator deletes the room"
            >
              <Icon name="key" size={9} /> spark-{state.room.code.toLowerCase()}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            className="sp-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs max-sm:min-w-0 sm:px-3.5 sm:py-2"
            onClick={sendNudge}
            disabled={nudgeLeft > 0}
            title="Send The Unknown Kitten to ask them “are u free?”"
          >
            🐾 <span className="hidden sm:inline">{nudgeLeft > 0 ? `${nudgeLeft}s` : "nudge"}</span>
            {nudgeLeft > 0 && <span className="sm:hidden">{nudgeLeft}s</span>}
          </button>
          <div className="relative">
            <button
              className="sp-btn px-2 py-1.5 text-xs sm:px-2.5 sm:py-2"
              onClick={() => setKebabOpen((o) => !o)}
              title="capsule · reveal · room settings"
            >
              <Icon name="dots" size={15} />
            </button>
            {kebabOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setKebabOpen(false)} />
                <div className="sp-card pop-in absolute right-0 top-11 z-40 w-52 p-1.5">
                  <button
                    className="sp-menu-item"
                    onClick={() => {
                      setKebabOpen(false);
                      setCapsuleOpen(true);
                    }}
                  >
                    <Icon name="jar" size={15} /> memory capsule
                  </button>
                  {state.unlocks.reveal && !state.room.revealShown && (
                    <button
                      className="sp-menu-item"
                      onClick={async () => {
                        setKebabOpen(false);
                        const res = await fetch(`/api/rooms/${state.room.code}/reveal`, { method: "POST" });
                        const data = await res.json();
                        if (!res.ok) showToast(data.hint ?? "Not yet — talk and play a little more");
                        await onRefresh();
                      }}
                    >
                      <Icon name="gift" size={15} /> the big reveal
                    </button>
                  )}
                  <button
                    className="sp-menu-item"
                    onClick={() => {
                      setKebabOpen(false);
                      void onRefresh();
                    }}
                  >
                    <Icon name="refresh" size={15} /> check for updates
                  </button>
                  {state.me.role === "creator" && (
                    <button
                      className="sp-menu-item danger"
                      onClick={() => {
                        setKebabOpen(false);
                        setDeleteOpen(true);
                      }}
                      title="Only you can delete this chat — it lives forever until you do"
                    >
                      <Icon name="trash" size={15} /> delete room
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* stream */}
      <div ref={streamRef} className="sp-scroll z-10 mt-3 min-h-0 flex-1 overflow-y-auto px-1">
        {state.messages.map((m) => renderMessage(m))}
        <div className="h-2" />
      </div>

      {/* their typing — bubbling hearts while the other seat writes. The
          state poll carries it (typingUntil in the db), so it self-expires. */}
      {state.peer.typing && (
        <div className="pop-in flex shrink-0 items-end px-1 pt-1.5">
          <div className="sp-bubble-other flex items-center gap-1.5 px-3.5 py-2.5">
            <span className="typing-heart">❤️</span>
            <span className="typing-heart" style={{ animationDelay: "0.18s" }}>💗</span>
            <span className="typing-heart" style={{ animationDelay: "0.36s" }}>🩷</span>
          </div>
        </div>
      )}

      {/* the single music player — full card above the composer when unfolded,
          a slim inline bar in the tool row when folded (never both) */}
      {activeMusic && (
        <div className={musicOpen ? "shrink-0" : "hidden"}>
          <MusicDock
            key={activeMusic.id}
            game={activeMusic}
            state={state}
            onAction={gameAction}
            open={musicOpen}
            onToggleOpen={() => setMusicOpen((o) => !o)}
          />
        </div>
      )}

      {/* composer — sticker/gif picker + reply banner live in here; z above the
          player dock so the picker/launcher float over it instead of being cut */}
      <Composer
        state={state}
        draft={draft}
        setDraft={setDraft}
        onSend={sendText}
        onMedia={sendMedia}
        replyTo={replyTo}
        clearReply={() => setReplyTo(null)}
        onVoice={async (audio, secs) => {
          // my own voice note must show up instantly on the right — same
          // optimistic add as text (the SSE copy arrives with mine:false)
          const res = await fetch(`/api/rooms/${state.room.code}/messages`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "voice", content: "", meta: { audio, secs }, replyTo }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.message) {
            setStateOptimistic(data.message);
            void onRefresh();
          }
          setReplyTo(null);
        }}
        onGame={createGame}
        gameBusy={gameBusy}
        showToast={showToast}
        musicMini={
          activeMusic ? (
            <MiniMusicBar
              game={activeMusic}
              state={state}
              onAction={gameAction}
              open={musicOpen}
              onToggleOpen={() => setMusicOpen((o) => !o)}
            />
          ) : null
        }
      />

      {/* message actions — reactions · reply · copy · delete */}
      {menu && (
        <>
          <div
            className="fixed inset-0 z-50"
            style={{ background: "rgba(13,10,22,0.25)" }}
            onClick={() => {
              if (Date.now() - menuOpenedAt.current < 350) return; // swallow the long-press ghost click
              setMenu(null);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu(null);
            }}
          />
          <MessageMenu
            x={menu.x}
            y={menu.y}
            msg={menu.msg}
            meId={state.me.id}
            onReact={(emoji) => {
              react(menu.msg, emoji);
              setMenu(null);
            }}
            onReply={() => startReply(menu.msg)}
            onCopy={() => {
              void navigator.clipboard?.writeText(menu.msg.content).catch(() => {});
              setMenu(null);
              showToast("Copied");
            }}
            onDelete={() => {
              const id = menu.msg.id;
              setMenu(null);
              void delMsg(id);
            }}
          />
        </>
      )}

      {/* capsule drawer */}
      {capsuleOpen && (
        <div className="fixed inset-0 z-40 flex justify-end" onClick={() => setCapsuleOpen(false)}>
          <div className="absolute inset-0" style={{ background: "rgba(13,10,22,0.4)" }} />
          <aside
            className="sp-card pop-in relative z-10 m-3 w-full max-w-sm overflow-y-auto p-5"
            onClick={(e) => e.stopPropagation()}
            style={{ maxHeight: "calc(100dvh - 24px)" }}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display inline-flex items-center gap-2 text-xl font-semibold">
                <span className="sp-tile t-lime h-9 w-9">
                  <Icon name="jar" size={17} />
                </span>
                Memory capsule
              </h2>
              <button className="sp-btn px-3.5 py-1.5 text-xs" onClick={() => setCapsuleOpen(false)}>
                close
              </button>
            </div>
            <p className="mt-2 text-xs font-bold" style={{ color: "var(--muted)" }}>
              Every answer swap, game and moment this room produced — private to you two, forever.
            </p>

            {/* answered wild cards — both sides, so you can always peek what they said */}
            {answeredCards.length > 0 && (
              <div className="mt-5">
                <div
                  className="font-display inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em]"
                  style={{ color: "var(--muted)" }}
                >
                  <Icon name="spark" size={13} style={{ color: "var(--accent)" }} /> answered wild cards · {answeredCards.length}
                </div>
                <p className="mt-1 text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                  what you both said — their side sits right next to yours
                </p>
                <div className="mt-3 space-y-2.5">
                  {answeredCards.map(({ card, mine, theirs }) => (
                    <div key={card.id} className="sp-soft p-3">
                      <div className="text-sm font-extrabold leading-snug">{card.prompt}</div>
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        <div className="min-w-0 rounded-xl p-2.5" style={{ background: "var(--surface)", border: "2px solid var(--border-c)" }}>
                          <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider" style={{ color: "var(--accent)" }}>
                            <SparkAvatar anon={state.me.role === "creator" ? "A" : "B"} size={14} revealed /> you
                          </div>
                          <div className="mt-1.5 flex min-h-[26px] min-w-0 items-center">
                            {mine ? (
                              <div className="min-w-0 max-w-full text-[13px] [&>span]:max-w-full">
                                <AnswerPreview card={cardToDef(card)} value={mine} compact />
                              </div>
                            ) : (
                              <span className="text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                                not answered
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="min-w-0 rounded-xl p-2.5" style={{ background: "var(--surface)", border: "2px solid var(--border-c)" }}>
                          <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                            <SparkAvatar anon={state.me.role === "creator" ? "B" : "A"} size={14} revealed /> {state.peer.anonName}
                          </div>
                          <div className="mt-1.5 flex min-h-[26px] min-w-0 items-center">
                            {theirs ? (
                              <div className="min-w-0 max-w-full text-[13px] [&>span]:max-w-full">
                                <AnswerPreview card={cardToDef(card)} value={theirs} compact />
                              </div>
                            ) : (
                              <span className="text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                                waiting…
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-5">
              <div
                className="font-display inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em]"
                style={{ color: "var(--muted)" }}
              >
                <Icon name="jar" size={13} /> moments
              </div>
              <div className="mt-3 space-y-3.5">
                {state.memories.length === 0 && answeredCards.length === 0 && (
                  <p className="text-sm font-extrabold" style={{ color: "var(--muted)" }}>
                    Nothing here yet — same answers, game results and deep moments land here automatically.
                  </p>
                )}
                {state.memories.length === 0 && answeredCards.length > 0 && (
                  <p className="text-sm font-extrabold" style={{ color: "var(--muted)" }}>
                    No game moments yet — play something together and it lands here.
                  </p>
                )}
                {state.memories.map((mem) => (
                  <div key={mem.id} className="sp-soft flex gap-3 p-3">
                    <span className={`sp-tile ${["t-pink", "t-sun", "t-lime", "t-sky", "t-orange"][mem.id.length % 5]} h-9 w-9 shrink-0`}>
                      <Icon name={(mem.icon as IconName) ?? "sparkles"} size={16} />
                    </span>
                    <div className="min-w-0">
                      <div className="font-display text-sm font-semibold">{mem.title}</div>
                      <div className="text-xs font-bold" style={{ color: "var(--muted)" }}>{mem.body}</div>
                      <div className="font-hand mt-1 text-[13px]" style={{ color: "var(--muted)" }}>
                        {new Date(mem.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* reveal modal */}
      {revealModal && revealData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5" onClick={() => setRevealModal(false)}>
          <div className="absolute inset-0" style={{ background: "rgba(13,10,22,0.45)" }} />
          <div className="sp-card pop-in relative z-10 w-full max-w-sm p-6 text-center" onClick={(e) => e.stopPropagation()}>
            <div className="absolute -top-7 right-4">
              <Starburst size={52} color="#FF5C8A" />
            </div>
            <div className="mx-auto w-fit" style={{ color: "var(--accent)" }}>
              <Icon name="gift" size={38} />
            </div>
            <h2 className="font-display mt-2 text-3xl font-semibold">Masks off</h2>
            <p className="text-sm font-bold" style={{ color: "var(--muted)" }}>The full story, revealed.</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {[["A", revealData.creator], ["B", revealData.invitee ?? { displayName: "—", handle: "pending" }]].map(([anon, p]) => (
                <div key={anon as string} className="sp-soft p-3.5">
                  <div className="mx-auto w-fit">
                    <SparkAvatar anon={anon as "A" | "B"} size={42} revealed />
                  </div>
                  <div className="font-display mt-1.5 text-sm font-semibold">{(p as { displayName: string }).displayName}</div>
                  <div className="flex items-center justify-center gap-1 text-xs font-bold" style={{ color: "var(--muted)" }}>
                    <TgIcon size={11} /> @{(p as { handle: string }).handle}
                  </div>
                </div>
              ))}
            </div>
            <div className="sp-soft mt-4 p-3.5">
              <SparkMeter level={state.room.spark.level} tier={state.room.spark.tier} />
              <div className="mt-2.5 text-xs font-extrabold" style={{ color: "var(--muted)" }}>
                {state.room.gamesDone} game{state.room.gamesDone === 1 ? "" : "s"} played · earned by talking, not matching
              </div>
            </div>
            <button className="sp-btn sp-btn-accent mt-4 w-full" onClick={() => setRevealModal(false)}>
              Keep the spark going
            </button>
          </div>
        </div>
      )}

      {/* delete-room confirm (creator only) */}
      {deleteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5" onClick={() => setDeleteOpen(false)}>
          <div className="absolute inset-0" style={{ background: "rgba(13,10,22,0.45)" }} />
          <div className="sp-card pop-in relative z-10 w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto w-fit" style={{ color: "#E5484D" }}>
              <Icon name="door" size={34} />
            </div>
            <h2 className="font-display mt-2 text-2xl font-semibold">Delete this chat?</h2>
            <p className="mt-2 text-sm font-bold" style={{ color: "var(--muted)" }}>
              Room <span className="font-black">spark-{state.room.code.toLowerCase()}</span> and everything in it — messages, games, the
              memory capsule — disappears. The chat id dies with it. Rooms live forever <em>unless</em> the creator does exactly this.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button className="sp-btn flex-1" onClick={() => setDeleteOpen(false)}>
                keep it
              </button>
              <button className="sp-btn flex-1" style={{ background: "#E5484D", color: "#fff" }} onClick={() => void deleteRoom()}>
                delete forever
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── composer with progression-gated tools ─────────────────────

function Composer({
  state,
  draft,
  setDraft,
  onSend,
  onMedia,
  replyTo,
  clearReply,
  onVoice,
  onGame,
  gameBusy,
  showToast,
  musicMini,
}: {
  state: RoomState;
  draft: string;
  setDraft: (v: string) => void;
  onSend: (t: string) => void;
  onMedia: (kind: "sticker" | "gif", url: string) => void;
  replyTo: { id: string; snippet: string; anonName: string } | null;
  clearReply: () => void;
  onVoice: (audio: string, secs: number) => Promise<unknown>;
  onGame: (type: string) => void;
  gameBusy: string | null;
  showToast: (t: string) => void;
  musicMini: React.ReactNode;
}) {
  const [recording, setRecording] = useState<MediaRecorder | null>(null);
  const [recSecs, setRecSecs] = useState(0);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const micOk = typeof navigator !== "undefined" && !!navigator.mediaDevices && typeof MediaRecorder !== "undefined";

  // ── sticker / gif picker (Telegram-style panel above the composer) ──
  const [picker, setPicker] = useState<null | "sticker" | "gif">(null);
  const [pickerQ, setPickerQ] = useState("");
  const [pickerItems, setPickerItems] = useState<{ id: string; url: string; name: string }[]>([]);
  const [pickerBusy, setPickerBusy] = useState(false);
  const [pickerError, setPickerError] = useState("");

  useEffect(() => {
    if (!picker) return;
    let dead = false;
    setPickerBusy(true);
    setPickerError("");
    const t = setTimeout(() => {
      fetch(`/api/stickers/search?mode=${picker}&q=${encodeURIComponent(pickerQ.trim())}`)
        .then((r) => r.json())
        .then((d) => {
          if (dead) return;
          setPickerItems(d.items ?? []);
          if (!(d.items ?? []).length) setPickerError(d.error ?? "Nothing found — try another word");
        })
        .catch(() => {
          if (!dead) setPickerError("Network hiccup — try again");
        })
        .finally(() => {
          if (!dead) setPickerBusy(false);
        });
    }, 300);
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [picker, pickerQ]);

  async function toggleMic() {
    if (!state.unlocks.voiceNotes) {
      showToast("Voice notes unlock after your first game — drop a game bubble!");
      return;
    }
    if (!micOk) {
      showToast("This browser can't record audio");
      return;
    }
    if (recording) {
      recording.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (e) => chunks.current.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timer.current) clearInterval(timer.current);
        setRecording(null);
        const blob = new Blob(chunks.current, { type: "audio/webm" });
        if (blob.size < 2000) return; // essentially empty
        const secs = recSecs;
        const reader = new FileReader();
        reader.onloadend = async () => {
          await onVoice(reader.result as string, secs);
          showToast("Voice note sent");
        };
        reader.readAsDataURL(blob);
        setRecSecs(0);
      };
      mr.start();
      setRecording(mr);
      setRecSecs(0);
      timer.current = setInterval(() => setRecSecs((s) => s + 1), 1000);
      setTimeout(() => {
        if (mr.state === "recording") mr.stop();
      }, 30000); // 30s cap
    } catch {
      showToast("Microphone permission denied");
    }
  }

  return (
    <div className="sp-card relative z-40 mt-3 shrink-0 p-2.5">
      {/* reply banner — who & what you're answering, tap ✕ to drop it */}
      {replyTo && (
        <div className="sp-flat mb-2 flex items-center gap-2 p-2">
          <span className="shrink-0" style={{ color: "var(--accent)" }}>
            <Icon name="reply" size={13} />
          </span>
          <span className="min-w-0 flex-1 truncate text-xs font-bold">
            replying to <b>{replyTo.anonName}</b> · {replyTo.snippet}
          </span>
          <button className="sp-btn shrink-0 px-2 py-1 text-[10px]" onClick={clearReply} title="drop the reply">
            <Icon name="x" size={12} />
          </button>
        </div>
      )}

      {/* sticker / gif panel — floats above the composer */}
      {picker && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setPicker(null)} />
          <div className="sp-card pop-in absolute bottom-full left-0 right-0 z-40 mb-2 p-2.5">
            <div className="flex items-center gap-1.5">
              <button
                className={`sp-chip px-3 py-1.5 text-xs ${picker === "sticker" ? "sel" : ""}`}
                onClick={() => setPicker("sticker")}
              >
                <Icon name="sticker" size={13} /> stickers
              </button>
              <button
                className={`sp-chip px-3 py-1.5 text-xs ${picker === "gif" ? "sel" : ""}`}
                onClick={() => setPicker("gif")}
              >
                <Icon name="film" size={13} /> gifs
              </button>
              <button className="sp-btn ml-auto px-2.5 py-1.5 text-xs" onClick={() => setPicker(null)}>
                <Icon name="x" size={12} />
              </button>
            </div>
            <input
              className="sp-input mt-2 text-sm"
              placeholder={picker === "sticker" ? "search stickers… (hug, dance, wink…)" : "search gifs… (lol, omg, miss you…)"}
              value={pickerQ}
              onChange={(e) => setPickerQ(e.target.value)}
            />
            <div className="sp-scroll mt-2 grid max-h-[240px] grid-cols-4 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-6">
              {pickerItems.map((item) => (
                <button
                  key={item.id}
                  className="flex h-20 items-center justify-center rounded-xl p-1 transition-transform hover:-translate-y-0.5"
                  style={{ background: "var(--surface2)", border: "2px solid var(--border-c)" }}
                  onClick={() => {
                    onMedia(picker, item.url);
                    setPicker(null);
                    setPickerQ("");
                  }}
                  title={`send ${item.name}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.url} alt={item.name} loading="lazy" className="max-h-full max-w-full object-contain" />
                </button>
              ))}
            </div>
            {(pickerBusy || pickerError) && (
              <p className="mt-2 text-center text-[11px] font-extrabold" style={{ color: pickerError ? "#E5484D" : "var(--muted)" }}>
                {pickerBusy ? "digging through the sticker shelf…" : pickerError}
              </p>
            )}
          </div>
        </>
      )}

      {/* tools row — games · sticker · mic · the inline music bar (all one
          line now; the player used to eat a whole card of its own) */}
      <div className="mb-2 flex flex-nowrap items-center gap-2">
        <GameLauncher onCreate={onGame} busyType={gameBusy} />
        <button
          className={`sp-btn inline-flex shrink-0 items-center gap-1.5 sp-btn-icon text-sm ${picker ? "sp-btn-sun" : ""}`}
          onClick={() => setPicker(picker === "sticker" ? null : "sticker")}
          title="stickers & gifs"
          aria-label="stickers and gifs"
        >
          <Icon name="sticker" size={16} /> <span className="max-sm:hidden">sticker</span>
        </button>
        <button
          className={`sp-btn inline-flex shrink-0 items-center gap-1.5 sp-btn-icon text-sm ${recording ? "pulse-ring" : ""}`}
          onClick={toggleMic}
          title={state.unlocks.voiceNotes ? "hold a note" : "voice notes unlock after round 1"}
          aria-label="voice note"
        >
          {recording ? (
            <>
              <Icon name="x" size={14} /> {recSecs}s
            </>
          ) : (
            <Icon name={state.unlocks.voiceNotes ? "mic" : "lock"} size={16} />
          )}
        </button>
        {/* the folded player lives right here in the bar — artwork · title ·
            play/pause · stop, and it expands into the full card on tap */}
        {musicMini}
      </div>

      {/* input row */}
      <div className="flex items-center gap-2">
        <input
          className="sp-input min-w-0 flex-1"
          placeholder={state.unlocks.voiceNotes ? "say anything…" : "say something… (play to unlock more tools)"}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onSend(draft)}
        />
        <button className="sp-btn sp-btn-accent px-4 py-2 text-sm" onClick={() => onSend(draft)} disabled={!draft.trim()}>
          send
        </button>
      </div>
    </div>
  );
}

// ── Telegram-style message menu: quick reactions · reply · copy · delete ──

function MessageMenu({
  x,
  y,
  msg,
  meId,
  onReact,
  onReply,
  onCopy,
  onDelete,
}: {
  x: number;
  y: number;
  msg: RoomState["messages"][number];
  meId: string;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  onDelete: () => void;
}) {
  const menuW = 292;
  const menuH = 236;
  const vw = typeof window !== "undefined" ? window.innerWidth : 390;
  const vh = typeof window !== "undefined" ? window.innerHeight : 780;
  const left = Math.max(10, Math.min(x - menuW / 2, vw - menuW - 10));
  const top = Math.max(10, Math.min(y - menuH * 0.55, vh - menuH - 12));
  const canDelete = !!msg.senderId && msg.senderId === meId && !(msg.meta as { deleted?: boolean } | null)?.deleted;
  const canCopy = msg.kind === "text" && !!msg.content;

  return (
    <div className="sp-menu pop-in" style={{ left, top }} role="menu">
      <div className="sp-menu-row">
        {QUICK_REACTIONS.map((e) => (
          <button key={e} className="sp-react-btn" onClick={() => onReact(e)} aria-label={`react ${e}`}>
            {e}
          </button>
        ))}
      </div>
      <button className="sp-menu-item" onClick={onReply} role="menuitem">
        <Icon name="reply" size={15} /> reply
      </button>
      {canCopy && (
        <button className="sp-menu-item" onClick={onCopy} role="menuitem">
          <Icon name="copy" size={15} /> copy text
        </button>
      )}
      {canDelete && (
        <button className="sp-menu-item danger" onClick={onDelete} role="menuitem">
          <Icon name="trash" size={15} /> delete
        </button>
      )}
    </div>
  );
}
