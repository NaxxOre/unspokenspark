"use client";

import { useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { parseMulti, type CardDef, type CardOption } from "@/lib/content";

function OptIcon({ o, size = 16 }: { o: CardOption; size?: number }) {
  if (!o.icon) return null;
  return <Icon name={o.icon as IconName} size={size} />;
}

/**
 * One deck card's answer UI. Nothing commits as you tap — chips toggle
 * (tap a picked chip to drop it), and an explicit "Lock it in" button
 * submits. That's what fixes the stuck-card feeling: you always see the
 * lock button, and the room only advances when you press it.
 */
export function DeckAnswerBody({
  card,
  value,
  onPick,
}: {
  card: CardDef;
  value: string | null;
  onPick: (v: string) => void;
}) {
  // ── single-pick chip state (vibe / word / wildcard chips) ──
  const [sel, setSel] = useState<string | null>(value && card.kind !== "multi" && card.kind !== "wildtext" && card.kind !== "thisorthat" ? value : null);

  // ── multi-select state ──
  const maxPicks = Math.max(1, card.maxPicks ?? 3);
  const [multiPicks, setMultiPicks] = useState<string[]>(() => (card.kind === "multi" && value ? parseMulti(value) : []));
  const [myOptions, setMyOptions] = useState<string[]>(() => {
    if (card.kind !== "multi") return [];
    const base = (card.options ?? []).map((o) => o.label);
    // answers saved earlier may include custom-written options — surface them
    const extra = card.kind === "multi" && value ? parseMulti(value).filter((l) => !base.includes(l)) : [];
    return extra;
  });
  const [customOpen, setCustomOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState("");

  // ── free-text wildcard state ──
  const [text, setText] = useState(card.kind === "wildtext" && value ? value : "");

  // ── this-or-that state ──
  const [picks, setPicks] = useState<number[]>(() => {
    if (card.kind === "thisorthat" && value) {
      try {
        return JSON.parse(value) as number[];
      } catch {
        return [];
      }
    }
    return [];
  });
  const nPairs = card.pairs?.length ?? 0;

  function toggleMulti(label: string) {
    setMultiPicks((prev) => {
      if (prev.includes(label)) return prev.filter((p) => p !== label); // tap again to drop it
      if (prev.length >= maxPicks) return [...prev.slice(1), label]; // swap oldest out
      return [...prev, label];
    });
  }

  function addCustom() {
    const label = customDraft.trim().slice(0, 60);
    if (!label) return;
    if (!(card.options ?? []).some((o) => o.label === label) && !myOptions.includes(label)) {
      setMyOptions((opts) => [...opts, label]);
    }
    setMultiPicks((prev) => {
      if (prev.includes(label)) return prev;
      if (prev.length >= maxPicks) return [...prev.slice(1), label];
      return [...prev, label];
    });
    setCustomDraft("");
    setCustomOpen(false);
  }

  // ── the lock button, shared by every kind ──
  function LockButton({ ready, hint }: { ready: boolean; hint: string }) {
    return (
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-xs font-extrabold" style={{ color: "var(--muted)" }}>
          {hint}
        </span>
        <button
          className="sp-btn sp-btn-accent px-5 py-2.5 text-sm"
          disabled={!ready}
          onClick={() => {
            if (card.kind === "multi") onPick(JSON.stringify(multiPicks));
            else if (card.kind === "wildtext") onPick(text.trim());
            else if (card.kind === "thisorthat") onPick(JSON.stringify(picks.map((p) => (p === -1 ? 0 : p))));
            else if (sel !== null) onPick(sel);
          }}
        >
          {ready ? "Lock it in →" : hint}
        </button>
      </div>
    );
  }

  if (card.kind === "wildtext") {
    const ok = text.trim().length > 0;
    return (
      <div>
        <div className="sp-soft flex items-center gap-2 p-2.5">
          <input
            className="sp-input min-w-0 flex-1"
            placeholder="type it in your own words…"
            value={text}
            maxLength={120}
            autoFocus={!value}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && ok && onPick(text.trim())}
          />
          {text && (
            <button className="sp-btn px-3 py-2 text-xs" title="clear" onClick={() => setText("")}>
              <Icon name="x" size={12} />
            </button>
          )}
        </div>
        <LockButton ready={ok} hint={ok ? "your words, sealed as-is" : "write something first"} />
      </div>
    );
  }

  if (card.kind === "multi") {
    const all: CardOption[] = [
      ...(card.options ?? []),
      ...myOptions.filter((l) => !(card.options ?? []).some((o) => o.label === l)).map((label) => ({ label })),
    ];
    const full = multiPicks.length >= maxPicks;
    return (
      <div>
        <div className="flex flex-wrap gap-2.5">
          {all.map((o) => {
            const on = multiPicks.includes(o.label);
            return (
              <button key={o.label} className={`sp-chip ${on ? "sel" : ""}`} onClick={() => toggleMulti(o.label)}>
                <OptIcon o={o} /> <span className="max-w-[220px] truncate">{o.label}</span>
                {on && <Icon name="check" size={13} />}
              </button>
            );
          })}
          {!customOpen && (
            <button className="sp-chip sp-chip-add" onClick={() => setCustomOpen(true)}>
              <Icon name="spark" size={14} /> write your own
            </button>
          )}
        </div>
        {customOpen && (
          <div className="sp-soft mt-3 flex items-center gap-2 p-2.5">
            <input
              className="sp-input min-w-0 flex-1"
              placeholder="your answer, in your words…"
              value={customDraft}
              maxLength={60}
              autoFocus
              onChange={(e) => setCustomDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCustom()}
            />
            <button className="sp-btn sp-btn-accent px-3.5 py-2 text-xs" onClick={addCustom} disabled={!customDraft.trim()}>
              add
            </button>
            <button className="sp-btn px-3 py-2 text-xs" onClick={() => setCustomOpen(false)}>
              <Icon name="x" size={12} />
            </button>
          </div>
        )}
        <LockButton
          ready={multiPicks.length > 0}
          hint={`${multiPicks.length}/${maxPicks} picked${full && multiPicks.length > 0 ? " — tap one to swap" : ""}`}
        />
      </div>
    );
  }

  if (card.kind === "thisorthat") {
    const done = picks.filter((p) => p === 0 || p === 1).length === nPairs && nPairs > 0;
    return (
      <div>
        <div className="space-y-2.5">
          {card.pairs!.map((pair, pi) => (
            <div key={pi} className="flex items-stretch gap-2.5">
              {[pair.a, pair.b].map((side, si) => {
                const on = picks[pi] === si;
                return (
                  <button
                    key={si}
                    className={`sp-chip flex-1 justify-center py-2.5 ${on ? "sel" : ""}`}
                    onClick={() => {
                      const next = [...picks];
                      next[pi] = on ? -1 : si; // tap the picked side again to clear it
                      while (next.length < nPairs) next.push(-1);
                      setPicks(next);
                    }}
                  >
                    <OptIcon o={side} />
                    <span className="truncate">{side.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <LockButton ready={done} hint={`${picks.filter((p) => p === 0 || p === 1).length}/${nPairs} tapped`} />
      </div>
    );
  }

  if (card.kind === "slider") {
    const icons = card.icons ?? ["moon", "sprout", "sparkles", "flame", "star"];
    const cur = sel ? parseInt(sel, 10) : -1;
    return (
      <div>
        <div className="flex justify-between gap-2.5">
          {icons.map((ic, i) => {
            const on = cur === i + 1;
            const tile = ["t-sky", "t-lime", "t-sun", "t-orange", "t-pink"][i];
            return (
              <button
                key={i}
                onClick={() => setSel(on ? null : String(i + 1))}
                className={`sp-tile flex flex-1 flex-col items-center px-1 py-3 transition-all ${
                  on ? `${tile} scale-[1.06]` : "opacity-70 hover:opacity-100"
                }`}
              >
                <Icon name={ic as IconName} size={28} />
                <span className="font-display mt-1.5 text-[10px] font-semibold uppercase tracking-[0.1em]">
                  {["drained", "low", "okay", "charged", "fully lit"][i]}
                </span>
              </button>
            );
          })}
        </div>
        <LockButton ready={cur > 0} hint={cur > 0 ? "locked when you say so" : "tap one first"} />
      </div>
    );
  }

  // ── single-pick chips (wildcard chips + legacy vibe/word cards) ──
  return (
    <div>
      <div className="flex flex-wrap gap-2.5">
        {(card.options ?? []).map((o) => {
          const on = sel === o.label;
          return (
            <button key={o.label} className={`sp-chip ${on ? "sel" : ""}`} onClick={() => setSel(on ? null : o.label)}>
              <OptIcon o={o} /> {o.label}
              {on && <Icon name="check" size={13} />}
            </button>
          );
        })}
      </div>
      <LockButton ready={sel !== null} hint={sel ? "tap it again to drop it" : "tap an answer first"} />
    </div>
  );
}

/** Compact read-only rendering of an answer (icon + label) for flip reveals. */
export function AnswerPreview({ card, value, compact }: { card: CardDef; value: string; compact?: boolean }) {
  if (card.kind === "multi") {
    const labels = parseMulti(value);
    return (
      <div className="flex flex-wrap justify-center gap-1.5">
        {labels.map((l, i) => {
          const opt = card.options?.find((o) => o.label === l);
          return (
            <span key={i} className="sp-chip px-2.5 py-1 text-[11px]" style={{ cursor: "default" }}>
              {opt?.icon ? <Icon name={opt.icon as IconName} size={13} /> : null}
              {!compact && <span className="max-w-[80px] truncate">{l}</span>}
              {compact && <span className="max-w-[90px] truncate">{l}</span>}
            </span>
          );
        })}
      </div>
    );
  }
  if (card.kind === "thisorthat") {
    let arr: number[] = [];
    try {
      arr = JSON.parse(value) as number[];
    } catch {}
    return (
      <div className="flex flex-wrap justify-center gap-1.5">
        {card.pairs!.map((p, i) => {
          const side = arr[i] === 1 ? p.b : p.a;
          return (
            <span key={i} className="sp-chip px-2.5 py-1 text-[11px]" style={{ cursor: "default" }}>
              <OptIcon o={side} size={13} />
              {!compact && <span className="max-w-[80px] truncate">{side.label}</span>}
            </span>
          );
        })}
      </div>
    );
  }
  if (card.kind === "wildtext") {
    return (
      <span className={`inline-flex max-w-[220px] items-center gap-1.5 font-extrabold ${compact ? "text-sm" : ""}`}>
        <Icon name="feather" size={compact ? 14 : 16} />
        <span className="truncate">{value}</span>
      </span>
    );
  }
  const opt = card.options?.find((o) => o.label === value);
  return (
    <span className={`inline-flex items-center gap-1.5 font-extrabold ${compact ? "text-sm" : ""}`}>
      {opt?.icon ? <Icon name={opt.icon as IconName} size={compact ? 15 : 18} /> : null}
      {value}
    </span>
  );
}
