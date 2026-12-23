"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon, SparkLogo, type IconName } from "@/components/icons";

// ── Brand wordmark ────────────────────────────────────────────
export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <SparkLogo size={size + 6} />
      <span className="font-display font-bold tracking-tight" style={{ fontSize: size }}>
        unspoken
        <span style={{ color: "#FF5C8A" }}>spark</span>
      </span>
    </span>
  );
}

// ── Telegram paper-plane ──────────────────────────────────────
export function TgIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M21.9 4.6c.3-1.2-.9-2.2-2-1.7L2.7 9.6c-1.2.5-1.1 2.2.1 2.6l4.4 1.4 1.7 5.3c.4 1.1 1.8 1.4 2.6.6l2.4-2.3 4.5 3.3c1 .8 2.5.2 2.7-1.1l2.8-14.2-.0.0zM9.3 13.4l8.7-5.5c.4-.2.8.3.4.6l-7.2 6.6-.3 3-1.6-4.7z" />
    </svg>
  );
}

// ── Ambient particles (density scales with spark tier) ────────
export function Particles({ tier }: { tier: "flicker" | "glow" | "blaze" }) {
  const [dots, setDots] = useState<{ l: number; s: number; d: number; t: number; r: number }[]>([]);
  useEffect(() => {
    const count = tier === "flicker" ? 9 : tier === "glow" ? 16 : 26;
    setDots(
      Array.from({ length: count }, () => ({
        l: Math.random() * 100,
        s: 5 + Math.random() * 7,
        d: 9 + Math.random() * 14,
        t: -(Math.random() * 20),
        r: Math.random() * 40,
      }))
    );
  }, [tier]);
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      {dots.map((p, i) => (
        <span
          key={i}
          className="sp-particle"
          style={{
            left: `${p.l}%`,
            width: p.s,
            height: p.s,
            animationDuration: `${p.d}s`,
            animationDelay: `${p.t}s`,
          }}
        />
      ))}
    </div>
  );
}

// ── Spark meter: chunky striped bar (no percentages — vibes, not scores) ─
export function SparkMeter({ level, tier, compact }: { level: number; tier: string; compact?: boolean }) {
  const label = tier === "blaze" ? "Blaze" : tier === "glow" ? "Glow" : "Flicker";
  const icon: IconName = tier === "blaze" ? "flame" : tier === "glow" ? "sparkles" : "candle";
  const tierBg = tier === "blaze" ? "#FF5C8A" : tier === "glow" ? "#FFD84D" : "#B7EC4E";
  return (
    <div className={compact ? "flex items-center gap-2" : ""}>
      {!compact && (
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-display text-xs font-semibold uppercase tracking-[0.14em] sp-muted">warmed up</span>
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold"
            style={{ background: tierBg, border: "2px solid var(--border-c)", color: "#201409" }}
          >
            <Icon name={icon} size={12} /> {label}
          </span>
        </div>
      )}
      <div className="sp-meter-track w-full">
        <div className="sp-meter-fill" style={{ width: `${Math.max(6, level)}%` }} />
      </div>
      {compact && (
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold"
          style={{ background: tierBg, border: "2px solid var(--border-c)", color: "#201409" }}
          title="the room warms up as you talk and play together"
        >
          <Icon name={icon} size={11} /> {label}
        </span>
      )}
    </div>
  );
}

// ── Anonymous sticker avatar with a face ──────────────────────
export function SparkAvatar({ anon, size = 34, revealed }: { anon: "A" | "B"; size?: number; revealed?: boolean }) {
  const bg = anon === "A" ? "#FF5C8A" : "#7AC3FF";
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden style={{ flexShrink: 0 }}>
      <circle cx="20" cy="20" r="17.5" fill={bg} stroke="#201409" strokeWidth="2.5" />
      <circle cx="13" cy="11" r="3.2" fill="#FFFFFF" opacity="0.5" />
      {revealed ? (
        <>
          <path
            d="M20 12.5c1.6 4 2.6 5 6.6 6.6-4 1.6-5 2.6-6.6 6.6-1.6-4-2.6-5-6.6-6.6 4-1.6 5-2.6 6.6-6.6Z"
            fill="#FFFFFF"
            stroke="#201409"
            strokeWidth="1.6"
          />
          <circle cx="24.5" cy="24.5" r="1.8" fill="#FFFFFF" stroke="#201409" strokeWidth="1.3" />
        </>
      ) : (
        <>
          <circle cx="14.5" cy="17.5" r="2.1" fill="#201409" />
          <circle cx="25.5" cy="17.5" r="2.1" fill="#201409" />
          <circle cx="15.3" cy="16.7" r="0.7" fill="#FFFFFF" />
          <circle cx="26.3" cy="16.7" r="0.7" fill="#FFFFFF" />
          <path d="M14.5 23.5c2 2.6 9 2.6 11 0" stroke="#201409" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <circle cx="10.5" cy="22.5" r="1.9" fill="#201409" opacity="0.18" />
          <circle cx="29.5" cy="22.5" r="1.9" fill="#201409" opacity="0.18" />
        </>
      )}
    </svg>
  );
}

// ── Spark Buddy: the mascot (four-point spark with a face) ────
export function SparkBuddy({
  size = 120,
  body = "#FFD84D",
  mood = "happy",
}: {
  size?: number;
  body?: string;
  mood?: "happy" | "wink" | "pumped";
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      {/* little orbit sparkles */}
      <path d="M84 14c1 2.6 1.7 3.3 4.3 4.3-2.6 1-3.3 1.7-4.3 4.3-1-2.6-1.7-3.3-4.3-4.3 2.6-1 3.3-1.7 4.3-4.3Z" fill="#FF5C8A" stroke="#201409" strokeWidth="2" strokeLinejoin="round" />
      <path d="M14 22c.8 2 1.3 2.5 3.3 3.3-2 .8-2.5 1.3-3.3 3.3-.8-2-1.3-2.5-3.3-3.3 2-.8 2.5-1.3 3.3-3.3Z" fill="#7AC3FF" stroke="#201409" strokeWidth="1.8" strokeLinejoin="round" />
      {/* body */}
      <path
        d="M50 8c5 15 10 20 25 25-15 5-20 10-25 25-5-15-10-20-25-25 15-5 20-10 25-25Z"
        fill={body}
        stroke="#201409"
        strokeWidth="3.5"
        strokeLinejoin="round"
        transform="rotate(8 50 55)"
      />
      {/* face */}
      <g transform="rotate(8 50 55)">
        {mood === "wink" ? (
          <>
            <path d="M42 50c1.6-2 4-2 5.6 0" stroke="#201409" strokeWidth="2.6" strokeLinecap="round" fill="none" />
            <circle cx="56" cy="49" r="2.6" fill="#201409" />
            <circle cx="56.8" cy="48.2" r="0.9" fill="#FFFFFF" />
          </>
        ) : (
          <>
            <circle cx="43.5" cy="49" r="2.8" fill="#201409" />
            <circle cx="56.5" cy="49" r="2.8" fill="#201409" />
            <circle cx="44.4" cy="48.1" r="1" fill="#FFFFFF" />
            <circle cx="57.4" cy="48.1" r="1" fill="#FFFFFF" />
          </>
        )}
        <path
          d={mood === "pumped" ? "M42 56c3.5 5 12.5 5 16 0" : "M43 56c2.8 3.6 11.2 3.6 14 0"}
          stroke="#201409"
          strokeWidth="2.6"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="37" cy="55" r="3.4" fill="#FF8A3D" opacity="0.55" />
        <circle cx="63" cy="55" r="3.4" fill="#FF8A3D" opacity="0.55" />
      </g>
      <circle cx="79" cy="80" r="3" fill="#B7EC4E" stroke="#201409" strokeWidth="2" />
    </svg>
  );
}

// ── Hand-drawn doodle arrow (for notes) ───────────────────────
export function DoodleArrow({ size = 46, flip = false }: { size?: number; flip?: boolean }) {
  return (
    <svg
      width={size}
      height={size * 0.72}
      viewBox="0 0 60 43"
      aria-hidden
      style={{ transform: flip ? "scaleX(-1)" : undefined }}
    >
      <path
        d="M4 6c14 4 32 8 44 26"
        stroke="#201409"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M48 22l1 11-10-4" stroke="#201409" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

// ── Starburst (decorative) ────────────────────────────────────
export function Starburst({ size = 44, color = "#FFD84D", spin = false }: { size?: number; color?: string; spin?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className={spin ? "spin-slow" : undefined}>
      <path
        d="M20 1l3 9 7.5-6-3.4 9.6L38 13l-8 6.5 8.5 5-10.3.6L31 34l-8.5-5.5L20 39l-2.5-10.5L9 34l2.8-8.9L1.5 24.5 10 19.5 2 13l10.9.6L9.5 4 17 10z"
        fill={color}
        stroke="#201409"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="20" r="3" fill="#FFFFFF" opacity="0.65" />
    </svg>
  );
}

// ── Tiny audio blips (WebAudio, no assets) ────────────────────
export function useBlip() {
  return useMemo(() => {
    let ctx: AudioContext | null = null;
    const play = (freq: number, dur = 0.08, type: OscillatorType = "sine", vol = 0.04) => {
      try {
        ctx = ctx ?? new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        const o = ctx.createOscillator();
        const gn = ctx.createGain();
        o.type = type;
        o.frequency.value = freq;
        gn.gain.setValueAtTime(vol, ctx.currentTime);
        gn.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
        o.connect(gn).connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + dur);
      } catch {
        // audio not available
      }
    };
    return {
      go: () => play(880, 0.12, "triangle", 0.06),
      tap: () => play(660, 0.06),
      match: () => {
        play(660, 0.09);
        setTimeout(() => play(880, 0.12), 90);
        setTimeout(() => play(1100, 0.16), 180);
      },
      unlock: () => {
        play(523, 0.1);
        setTimeout(() => play(659, 0.1), 110);
        setTimeout(() => play(784, 0.1), 220);
        setTimeout(() => play(1047, 0.2), 330);
      },
    };
  }, []);
}
