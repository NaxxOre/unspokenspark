"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { DRAW_SECONDS, PALETTE } from "@/lib/content";
import type { GameView, RoomState } from "@/lib/types";

// ─────────────────────────────────────────────────────────────
// Game bubbles: Draw & Rate (duel) + Music Room (shared collapsible
// player). One player instance per room — it lives in the dock above
// the composer, never duplicated in the stream.
// ─────────────────────────────────────────────────────────────

// ── Game bubble shell (shared header) ─────────────────────────

function GameShell({
  icon,
  title,
  tag,
  tagBg,
  onEnd,
  headerBtn,
  footerBtn,
  scrollBody,
  maxH,
  children,
}: {
  icon: IconName;
  title: string;
  tag: string;
  tagBg?: string;
  onEnd?: () => void;
  headerBtn?: React.ReactNode;
  footerBtn?: React.ReactNode;
  /** docked mode: cap the card height and scroll the body inside, so the
      header (fold button) and footer (end game) never leave the screen */
  scrollBody?: boolean;
  maxH?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`sp-card mt-1 w-full max-w-md p-4 ${scrollBody ? "flex flex-col overflow-hidden" : ""}`}
      style={maxH ? { maxHeight: maxH } : undefined}
    >
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-2">
          <span className={`sp-tile t-lime h-8 w-8 shrink-0`}>
            <Icon name={icon} size={15} />
          </span>
          <span className="truncate font-display text-lg font-semibold">{title}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5">
          {headerBtn}
          <span
            className="rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider"
            style={{
              background: tagBg ?? "var(--surface2)",
              border: "2px solid var(--border-c)",
              color: "#201409",
            }}
          >
            {tag}
          </span>
        </span>
      </div>
      {scrollBody ? <div className="sp-scroll mt-1 min-h-0 flex-1 overflow-y-auto pb-0.5 pr-0.5">{children}</div> : children}
      {onEnd && (
        <div className="mt-3 flex shrink-0 items-center justify-between gap-2">
          <span className="text-[10px] font-bold" style={{ color: "var(--muted)" }}>
            ending stops it for both of you
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5">
            {footerBtn}
            <button
              className="sp-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
              style={{ color: "#E5484D" }}
              onClick={onEnd}
              title="stop this game for both of you"
            >
              <Icon name="x" size={12} /> end game
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

// ── shared sketch primitives ──────────────────────────────────

type Stroke = { uid: string; pts: number[]; mode: "pen" | "erase"; w: number; c?: string };

const CANVAS_W = 640;
const CANVAS_H = 420;

function paintStroke(ctx: CanvasRenderingContext2D, s: Stroke, w: number, h: number) {
  ctx.save();
  ctx.globalCompositeOperation = s.mode === "erase" ? "destination-out" : "source-over";
  ctx.strokeStyle = s.c ?? "#FF5C8A";
  ctx.lineWidth = s.mode === "erase" ? s.w * 3 : s.w;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i + 1 < s.pts.length; i += 2) {
    const x = s.pts[i] * w;
    const y = s.pts[i + 1] * h;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}


// ── brush toolbar (palette + sizes + eraser) ──────────────────

function BrushBar({
  color,
  setColor,
  size,
  setSize,
  tool,
  setTool,
}: {
  color: string;
  setColor: (c: string) => void;
  size: number;
  setSize: (n: number) => void;
  tool: "pen" | "erase";
  setTool: (t: "pen" | "erase") => void;
}) {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      {PALETTE.map((c) => (
        <button
          key={c}
          aria-label={`brush ${c}`}
          onClick={() => {
            setColor(c);
            setTool("pen");
          }}
          className="h-7 w-7 rounded-full transition-transform hover:-translate-y-0.5"
          style={{
            background: c,
            border: `2.5px solid ${tool === "pen" && color === c ? "var(--border-c)" : "rgba(32,20,9,0.25)"}`,
            boxShadow: tool === "pen" && color === c ? "2.5px 2.5px 0 var(--border-c)" : "none",
            transform: tool === "pen" && color === c ? "scale(1.12)" : undefined,
          }}
        />
      ))}
      <span className="mx-1 h-6 w-px" style={{ background: "var(--line)" }} />
      {[4, 8, 16].map((n) => (
        <button
          key={n}
          className={`sp-chip px-2.5 py-1 text-xs ${tool === "pen" && size === n ? "sel" : ""}`}
          onClick={() => {
            setSize(n);
            setTool("pen");
          }}
          title={`brush ${n}px`}
        >
          <span className="inline-block rounded-full" style={{ width: n + 3, height: n + 3, background: "var(--ink)" }} />
        </button>
      ))}
      <span className="mx-1 h-6 w-px" style={{ background: "var(--line)" }} />
      <button className={`sp-chip px-3 py-1.5 text-xs ${tool === "erase" ? "sel" : ""}`} onClick={() => setTool("erase")}>
        eraser
      </button>
    </div>
  );
}

// ── pointer helpers ───────────────────────────────────────────

function canvasPt(e: React.PointerEvent<HTMLCanvasElement>): [number, number] {
  const rect = e.currentTarget.getBoundingClientRect();
  return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
}

function dotAt(ctx: CanvasRenderingContext2D, x: number, y: number, stroke: Stroke, w: number, h: number) {
  ctx.save();
  ctx.globalCompositeOperation = stroke.mode === "erase" ? "destination-out" : "source-over";
  ctx.strokeStyle = stroke.c ?? "#FF5C8A";
  ctx.fillStyle = stroke.c ?? "#FF5C8A";
  ctx.lineWidth = stroke.mode === "erase" ? stroke.w * 3 : stroke.w;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(x * w, y * h, ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ── Draw & Rate (60-second sketch duel + stars) ───────────────

type DrawRateState = {
  phase: "drawing" | "rating" | "done";
  topic: string;
  startedAt: number;
  drawings: Record<string, Stroke[]>;
  submitted: string[];
  ratings: Record<string, number>;
  ratedBy: string[];
};

function SketchCanvas({
  strokes,
  onStroke,
  onUndo,
  interactive,
  color,
  size,
  tool,
}: {
  strokes: Stroke[];
  onStroke?: (s: { pts: number[]; mode: "pen" | "erase"; w: number; c?: string }) => void;
  onUndo?: () => void;
  interactive: boolean;
  color: string;
  size: number;
  tool: "pen" | "erase";
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const local = useRef<Stroke[]>([]);
  const cur = useRef<Stroke | null>(null);

  // repaint whenever strokes arrive (submit/reveal/state refresh)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    local.current = [...strokes];
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of local.current) paintStroke(ctx, s, canvas.width, canvas.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes]);

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!interactive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = canvasPt(e);
    cur.current = { uid: "me", pts: [x, y], mode: tool, w: tool === "erase" ? Math.max(12, size * 2) : size, c: tool === "erase" ? undefined : color };
    const ctx = canvasRef.current?.getContext("2d");
    if (canvasRef.current && ctx && cur.current) dotAt(ctx, x, y, cur.current, canvasRef.current.width, canvasRef.current.height);
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = cur.current;
    if (!d) return;
    const [x, y] = canvasPt(e);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const lastX = d.pts[d.pts.length - 2];
    const lastY = d.pts[d.pts.length - 1];
    ctx.save();
    ctx.globalCompositeOperation = d.mode === "erase" ? "destination-out" : "source-over";
    ctx.strokeStyle = d.c ?? "#FF5C8A";
    ctx.lineWidth = d.mode === "erase" ? d.w * 3 : d.w;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(lastX * canvas.width, lastY * canvas.height);
    ctx.lineTo(x * canvas.width, y * canvas.height);
    ctx.stroke();
    ctx.restore();
    d.pts.push(x, y);
  }
  function up() {
    const d = cur.current;
    cur.current = null;
    if (!d || d.pts.length < 4) return;
    local.current.push(d);
    onStroke?.({ pts: d.pts.map((n) => Math.round(n * 1000) / 1000), mode: d.mode, w: d.w, c: d.c });
  }
  function undo() {
    local.current.pop();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const s of local.current) paintStroke(ctx, s, canvas.width, canvas.height);
    }
    onUndo?.();
  }

  return (
    <div>
      <div className="sp-soft p-2">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className={`block h-auto w-full rounded-lg ${interactive ? "cursor-crosshair" : ""}`}
          style={{ background: "var(--surface)", touchAction: "none" }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerLeave={up}
        />
      </div>
      {interactive && (
        <div className="mt-2">
          <button className="sp-chip px-3 py-1.5 text-xs" onClick={undo}>
            undo
          </button>
        </div>
      )}
    </div>
  );
}

function Stars({ value, size = 20 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" style={{ fontSize: size, lineHeight: 1 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} style={{ color: n <= value ? "#FF8A3D" : "var(--line)" }}>
          ★
        </span>
      ))}
    </span>
  );
}

function StarPicker({ onPick, busy }: { onPick: (n: number) => void; busy: boolean }) {
  const [hover, setHover] = useState(0);
  return (
    <div className="mt-3">
      <div className="flex items-center justify-center gap-1.5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            disabled={busy}
            onMouseEnter={() => setHover(n)}
            onClick={() => onPick(n)}
            className="text-3xl transition-transform hover:-translate-y-1 disabled:opacity-40"
            style={{ color: n <= hover ? "#FF8A3D" : "var(--line)", lineHeight: 1 }}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
          >
            ★
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-center text-[11px] font-bold" style={{ color: "var(--muted)" }}>
        {hover ? ["harsh…", "hmm", "solid", "cute!", "a masterpiece"][hover - 1] : "tap a star — be honest, be kind"}
      </p>
    </div>
  );
}

export function DrawRateCard({
  game,
  state,
  onAction,
}: {
  game: GameView;
  state: RoomState;
  onAction: (gameId: string, action: string, payload?: Record<string, unknown>) => Promise<void>;
}) {
  const g = game.state as unknown as DrawRateState;
  const done = game.status === "done";
  const [tool, setTool] = useState<"pen" | "erase">("pen");
  const [color, setColor] = useState(PALETTE[0]);
  const [size, setSize] = useState(8);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(DRAW_SECONDS);
  const submitted = g.submitted?.includes(state.me.id) ?? false;
  const iRated = g.ratedBy?.includes(state.me.id) ?? false;
  const otherId = state.peer.id ?? "";

  // drawing countdown
  useEffect(() => {
    if (g.phase !== "drawing" || done) return;
    const t = setInterval(() => {
      setSeconds(Math.max(0, DRAW_SECONDS - Math.floor((Date.now() - g.startedAt) / 1000)));
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.phase, done]);

  const theirDrawing = (g.drawings ?? {})[otherId] ?? [];
  const myDrawing = (g.drawings ?? {})[state.me.id] ?? [];

  // ── done: side-by-side + stars ──
  if (done) {
    const myStars = otherId ? (g.ratings?.[state.me.id] ?? 0) : 0;
    const theirStars = g.ratings?.[otherId] ?? 0;
    return (
      <GameShell icon="palette" title="Draw & Rate" tag="rated" tagBg="#B7EC4E">
        <p className="mt-2.5 text-sm font-extrabold">“{g.topic}” — two sketches, sixty seconds, no mercy.</p>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div>
            <div className="sp-soft p-1.5">
              <SketchCanvas interactive={false} strokes={myDrawing} color={color} size={size} tool={tool} />
            </div>
            <div className="mt-1.5 text-center text-[11px] font-black uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              your sketch
            </div>
            <div className="mt-0.5 text-center">
              <Stars value={myStars} size={14} /> <span className="text-[11px] font-bold" style={{ color: "var(--muted)" }}>you gave</span>
            </div>
          </div>
          <div>
            <div className="sp-soft p-1.5">
              <SketchCanvas interactive={false} strokes={theirDrawing} color={color} size={size} tool={tool} />
            </div>
            <div className="mt-1.5 text-center text-[11px] font-black uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              {state.peer.anonName}
            </div>
            <div className="mt-0.5 text-center">
              <Stars value={theirStars} size={14} /> <span className="text-[11px] font-bold" style={{ color: "var(--muted)" }}>they got</span>
            </div>
          </div>
        </div>
      </GameShell>
    );
  }

  // ── drawing phase ──
  if (g.phase === "drawing") {
    return (
      <GameShell
        icon="palette"
        title="Draw & Rate"
        tag={`${seconds}s left`}
        tagBg={seconds <= 10 ? "#FF5C8A" : "#FFD84D"}
        onEnd={() => void onAction(game.id, "end")}
      >
        <p className="mt-2.5 text-sm font-extrabold">Sketch “{g.topic}” — you have {DRAW_SECONDS} seconds. {submitted ? "Yours is in!" : "Then rate each other."}</p>
        <div className="mt-3">
          <SketchCanvas
            interactive={!submitted}
            strokes={myDrawing}
            color={color}
            size={size}
            tool={tool}
            onStroke={(s) => void onAction(game.id, "stroke", s)}
            onUndo={() => void onAction(game.id, "undo")}
          />
        </div>
        {!submitted && <BrushBar color={color} setColor={setColor} size={size} setSize={setSize} tool={tool} setTool={setTool} />}
        <button
          className="sp-btn sp-btn-accent mt-3 w-full"
          disabled={busy || submitted || myDrawing.length === 0}
          onClick={async () => {
            setBusy(true);
            await onAction(game.id, "submit");
            setBusy(false);
          }}
        >
          {submitted ? "sketch sealed — waiting for the timer" : "done — seal my sketch"}
        </button>
        <p className="mt-2 text-center text-[11px] font-bold" style={{ color: "var(--muted)" }}>
          {submitted
            ? `waiting for ${state.peer.anonName}… (they can be late — the timer covers everyone)`
            : "private canvas — they see it only after the reveal"}
        </p>
      </GameShell>
    );
  }

  // ── rating phase ──
  const revealed = myDrawing.length > 0 || theirDrawing.length > 0;
  return (
    <GameShell
      icon="palette"
      title="Draw & Rate"
      tag={iRated ? "waiting" : "rate it"}
      tagBg={iRated ? "#FFD84D" : "#FF5C8A"}
      onEnd={() => void onAction(game.id, "end")}
    >
      <p className="mt-2.5 text-sm font-extrabold">“{g.topic}” — the reveal:</p>
      {revealed && (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div>
            <div className="sp-soft p-1.5">
              <SketchCanvas interactive={false} strokes={myDrawing} color={color} size={size} tool={tool} />
            </div>
            <div className="mt-1.5 text-center text-[11px] font-black uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              yours
            </div>
          </div>
          <div>
            <div className="sp-soft p-1.5">
              <SketchCanvas interactive={false} strokes={theirDrawing} color={color} size={size} tool={tool} />
            </div>
            <div className="mt-1.5 text-center text-[11px] font-black uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              {state.peer.anonName}
            </div>
          </div>
        </div>
      )}
      {!revealed && <p className="mt-3 text-sm font-bold" style={{ color: "var(--muted)" }}>The canvases are empty — bold minimalist move from both of you.</p>}
      {!iRated ? (
        <>
          <p className="mt-3 text-center text-sm font-extrabold">Rate {state.peer.anonName}&apos;s sketch:</p>
          <StarPicker
            busy={busy}
            onPick={async (n) => {
              setBusy(true);
              await onAction(game.id, "rate", { stars: n });
              setBusy(false);
            }}
          />
        </>
      ) : (
        <div className="mt-3.5 flex items-center gap-2 text-sm font-extrabold">
          <span className="breathe inline-block h-3 w-3 rounded-full" style={{ background: "#FF5C8A", border: "2px solid var(--border-c)" }} />
          Your stars are sealed — waiting for {state.peer.anonName}…
        </div>
      )}
    </GameShell>
  );
}

// ── Music Room (shared search + synced full-song player) ──────

type MusicTrackView = {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  preview: string;
  videoId?: string;
  durationMs?: number;
};

type MusicStateView = {
  now: MusicTrackView | null;
  playing: boolean;
  startedAt: number | null;
  posMs: number;
  updatedBy: string | null;
  updatedAt: number;
  queue?: MusicTrackView[];
};

type TrackResult = {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  preview: string;
  videoId?: string;
  durationMs?: number;
  source?: string;
};

// minimal shape of the YouTube IFrame player we actually touch
type YTPlayer = {
  loadVideoById: (o: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (o: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (s: number, allowSeekAhead: boolean) => void;
  setVolume: (v: number) => void;
  getCurrentTime: () => number;
  getVideoData?: () => { video_id?: string } | undefined;
};

// ── YouTube IFrame API loader (once per page) ──
let ytApiPromise: Promise<unknown> | null = null;
function loadYtApi(): Promise<unknown> {
  if (typeof window === "undefined") return Promise.reject(new Error("ssr"));
  const w = window as unknown as {
    YT?: { Player: unknown; PlayerState?: Record<string, number> };
    onYouTubeIframeAPIReady?: () => void;
  };
  if (w.YT && typeof w.YT.Player === "function") return Promise.resolve(w.YT);
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      const prev = w.onYouTubeIframeAPIReady;
      w.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve(w.YT);
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      s.onerror = () => reject(new Error("yt-api-blocked"));
      document.head.appendChild(s);
      setTimeout(() => reject(new Error("yt-api-timeout")), 12_000);
    });
  }
  return ytApiPromise;
}

function fmtDur(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function MusicCard({
  game,
  state,
  onAction,
  onCollapse,
}: {
  game: GameView;
  state: RoomState;
  onAction: (gameId: string, action: string, payload?: Record<string, unknown>) => Promise<void>;
  /** present only when the card is docked above the composer — lets the
   *  player fold itself into the mini bar without ever unmounting */
  onCollapse?: () => void;
}) {
  const g = game.state as unknown as MusicStateView;
  const queue = g.queue ?? [];
  const closed = game.status === "closed";
  const done = game.status === "done";
  const active = !closed && !done;

  const audioRef = useRef<HTMLAudioElement>(null);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const ytReadyRef = useRef(false);
  const advancedRef = useRef<string | null>(null);
  const [ytOk, setYtOk] = useState(false);
  const [ytTick, setYtTick] = useState(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TrackResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [needsTap, setNeedsTap] = useState(false);
  const [progress, setProgress] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const mineNow = g.updatedBy === state.me.id;

  const nowId = g.now?.id ?? "";
  const playing = g.playing;
  const startedAt = g.startedAt ?? 0;
  const fullSong = !!g.now?.videoId;
  const durationMs = (g.now?.durationMs ?? 0) >= 5000 ? (g.now?.durationMs as number) : 30_000;
  const durationSec = Math.max(1, Math.round(durationMs / 1000));

  const nowIdRef = useRef("");
  nowIdRef.current = nowId;

  function fireAdvance(force = false) {
    const id = nowIdRef.current;
    if (!id) return;
    if (!force && advancedRef.current === id) return;
    advancedRef.current = id;
    void onAction(game.id, "next", { fromTrackId: id });
  }

  // load the IFrame API once; create the hidden player when it lands
  useEffect(() => {
    let dead = false;
    loadYtApi()
      .then(() => {
        if (!dead) setYtOk(true);
      })
      .catch(() => {
        if (!dead) setYtBlockedSafe();
      });
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setYtBlockedSafe() {
    // no-op holder — the player simply never mounts; preview tracks still work
  }

  useEffect(() => {
    if (!ytOk || !ytHostRef.current || ytPlayerRef.current) return;
    const YT = (window as unknown as { YT: { Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer } }).YT;
    try {
      ytPlayerRef.current = new YT.Player(ytHostRef.current, {
        height: "180",
        width: "320",
        playerVars: { autoplay: 0, controls: 0, disablekb: 1, playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => {
            ytReadyRef.current = true;
            setYtTick((t) => t + 1);
          },
          onStateChange: (e: { data: number }) => {
            const PS = (window as unknown as { YT: { PlayerState: Record<string, number> } }).YT.PlayerState;
            if (e.data === PS.ENDED) fireAdvance();
          },
          onError: () => {
            // embed-restricted or gone — roll the queue instead of silence
            fireAdvance(true);
          },
        },
      });
    } catch {
      ytPlayerRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ytOk]);

  // keep the shared players in sync with the room state
  useEffect(() => {
    const audio = audioRef.current;
    if (!g.now) {
      if (audio && !audio.paused) audio.pause();
      if (audio) audio.dataset.track = "";
      if (ytReadyRef.current && ytPlayerRef.current) {
        try {
          ytPlayerRef.current.stopVideo();
        } catch {
          /* player gone */
        }
      }
      return;
    }
    const offsetSec = Math.max(0, (Date.now() - startedAt) / 1000);
    if (g.now.videoId && ytOk) {
      // ── full song through the hidden YouTube player ──
      if (audio && !audio.paused) audio.pause();
      const p = ytPlayerRef.current;
      if (!p || !ytReadyRef.current) return; // onReady bumps ytTick → rerun
      const cur = p.getVideoData?.()?.video_id;
      if (cur !== g.now.videoId) {
        advancedRef.current = null;
        if (playing) p.loadVideoById({ videoId: g.now.videoId, startSeconds: offsetSec });
        else p.cueVideoById({ videoId: g.now.videoId, startSeconds: offsetSec });
      } else if (playing) {
        p.playVideo();
        if (Math.abs(p.getCurrentTime() - offsetSec) > 3) p.seekTo(offsetSec, true);
      } else {
        p.pauseVideo();
      }
      try {
        p.setVolume(Math.round(volume * 100));
      } catch {
        /* not ready */
      }
      return;
    }
    // ── 30s preview through the audio element ──
    if (!audio || !g.now.preview) return;
    if (audio.dataset.track === nowId && playing === !audio.paused) return;
    const changed = audio.dataset.track !== nowId;
    audio.dataset.track = nowId;
    if (playing) {
      if (changed || audio.src !== g.now.preview) audio.src = g.now.preview;
      audio.currentTime = Math.min(offsetSec, durationSec - 0.5);
      audio.volume = volume;
      audio.play().catch(() => setNeedsTap(true));
    } else {
      audio.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowId, playing, startedAt, closed, ytOk, ytTick, g.now?.videoId, g.now?.preview, g.now]);

  // progress ticker + auto-advance when the track runs out
  useEffect(() => {
    if (!g.now || !playing || closed || done) return;
    const t = setInterval(() => {
      const pos = (Date.now() - startedAt) / 1000;
      setProgress(Math.min(1, pos / durationSec));
      if (pos >= durationSec + 1.2) fireAdvance();
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.now?.id, playing, startedAt, closed, done, durationSec]);

  // browsers block unmuted autoplay — one tap joins the track
  useEffect(() => {
    if (!needsTap) return;
    const unlock = () => {
      const audio = audioRef.current;
      const p = ytPlayerRef.current;
      if (g.now && playing) {
        if (g.now.videoId && ytReadyRef.current && p) {
          try {
            p.playVideo();
          } catch {
            /* gone */
          }
          setNeedsTap(false);
        } else if (audio && g.now.preview) {
          audio.src = g.now.preview;
          audio.currentTime = Math.max(0, Math.min((Date.now() - startedAt) / 1000, durationSec - 0.5));
          audio.play().then(() => setNeedsTap(false)).catch(() => {});
        } else {
          setNeedsTap(false);
        }
      } else {
        setNeedsTap(false);
      }
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsTap]);

  async function search() {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setSearchError("");
    try {
      const res = await fetch(`/api/music/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) {
        setSearchError(data.error ?? "Search hiccup — try again");
        setResults([]);
      } else {
        setResults(data.results ?? []);
        if ((data.results ?? []).length === 0) setSearchError("Nothing found — try a different spelling");
      }
    } catch {
      setSearchError("Network hiccup — try again");
    }
    setSearching(false);
  }

  if (closed || done) {
    return (
      <GameShell icon="music" title="Music Room" tag={closed ? "closed" : "wrapped"}>
        <p className="mt-2.5 text-sm font-extrabold">The headphones are back on the hook.</p>
      </GameShell>
    );
  }

  return (
    <GameShell
      icon="music"
      title="Music Room"
      tag={g.now ? (g.playing ? "now playing" : "paused") : "queue open"}
      tagBg={g.now && g.playing ? "#B7EC4E" : "#FFD84D"}
      onEnd={() => void onAction(game.id, "end")}
      scrollBody
      maxH="min(52dvh, 440px)"
      headerBtn={
        onCollapse ? (
          <button
            className="sp-btn px-2.5 py-1.5 text-[11px]"
            onClick={onCollapse}
            title="fold the player down to the mini bar — the music keeps playing"
          >
            <Icon name="arrow" size={12} style={{ transform: "rotate(90deg)" }} /> fold
          </button>
        ) : undefined
      }
      footerBtn={
        onCollapse ? (
          <button
            className="sp-btn px-2.5 py-1.5 text-[11px]"
            onClick={onCollapse}
            title="fold the player down — no scrolling needed, it's right here"
          >
            <Icon name="arrow" size={12} style={{ transform: "rotate(90deg)" }} /> fold
          </button>
        ) : undefined
      }
    >
      {/* hidden players — the YouTube iframe carries the FULL song, the audio
          element is the 30s-preview fallback; both live offscreen */}
      <div
        aria-hidden
        style={{ position: "fixed", left: "-9999px", top: 0, width: "320px", height: "180px", pointerEvents: "none", opacity: 0 }}
      >
        <div ref={ytHostRef} />
      </div>
      <audio ref={audioRef} preload="auto" className="hidden" />

      {/* shared now-playing deck */}
      {g.now ? (
        <div
          className="mt-3 flex items-center gap-3 rounded-2xl p-3"
          style={{ background: "var(--surface2)", border: "2.5px solid var(--border-c)", boxShadow: "4px 4px 0 var(--shadow-c)" }}
        >
          {g.now.artwork ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={g.now.artwork} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" style={{ border: "2px solid var(--border-c)" }} />
          ) : (
            <span className="sp-tile t-sun flex h-16 w-16 items-center justify-center">
              <Icon name="music" size={22} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-base font-semibold">{g.now.title}</div>
            <div className="truncate text-xs font-bold" style={{ color: "var(--muted)" }}>
              {g.now.artist} · {fullSong ? fmtDur(durationMs) : "30s preview"}
            </div>
            <div className="sp-meter-track mt-2 h-2 w-full" style={{ boxShadow: "none" }}>
              <div className="sp-meter-fill h-full" style={{ width: `${progress * 100}%` }} />
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span
                className="rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider"
                style={{ background: fullSong ? "var(--sun)" : "var(--surface)", border: "1.5px solid var(--border-c)", color: "#201409" }}
              >
                {fullSong ? "full song" : "preview"}
              </span>
              <span className="text-[10px] font-black uppercase tracking-wider" style={{ color: mineNow ? "var(--muted)" : "var(--accent)" }}>
                {mineNow ? "queued by you" : "queued by your spark — for both of you"}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-1.5">
            <button
              className={`sp-btn px-3 py-1.5 text-xs ${g.playing ? "" : "sp-btn-sun"}`}
              onClick={() => void onAction(game.id, "toggle")}
              title={g.playing ? "pause for both" : "resume for both"}
            >
              {g.playing ? "❚❚ pause" : "▶ play"}
            </button>
            <button
              className="sp-btn px-3 py-1.5 text-xs"
              onClick={() => void onAction(game.id, "next", { fromTrackId: nowId })}
              title="skip to the next song in the queue"
            >
              ⏭ skip
            </button>
            <button className="sp-btn px-3 py-1.5 text-xs" style={{ color: "#E5484D" }} onClick={() => void onAction(game.id, "stop")} title="stop for both">
              ⏹ stop
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 rounded-2xl p-4 text-center" style={{ background: "var(--surface2)", border: "2.5px dashed var(--border-c)" }}>
          <span className="mx-auto inline-flex">
            <Icon name="headphones" size={26} style={{ color: "var(--accent)" }} />
          </span>
          <p className="mt-1.5 text-sm font-extrabold">One queue, two listeners — full songs.</p>
          <p className="text-xs font-bold" style={{ color: "var(--muted)" }}>
            Search a song, hit play — your spark hears the same beat. Stack the queue and it rolls on by itself.
          </p>
        </div>
      )}

      {/* local volume */}
      <div className="mt-2.5 flex items-center gap-2">
        <Icon name="headphones" size={13} style={{ color: "var(--muted)" }} />
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => {
            const v = Number(e.target.value);
            setVolume(v);
            if (audioRef.current) audioRef.current.volume = v;
            try {
              ytPlayerRef.current?.setVolume(Math.round(v * 100));
            } catch {
              /* not ready */
            }
          }}
          className="h-1.5 flex-1 accent-pink-500"
        />
      </div>

      {needsTap && (
        <p
          className="pop-in mt-2 rounded-xl px-3 py-2 text-center text-xs font-extrabold"
          style={{ background: "var(--sun)", border: "2px solid var(--border-c)", color: "#201409" }}
        >
          tap anywhere to join the track — your browser needs one tap to play sound
        </p>
      )}

      {/* the queue — up next, rolls automatically */}
      {queue.length > 0 && (
        <div className="mt-3.5">
          <div
            className="font-display inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em]"
            style={{ color: "var(--muted)" }}
          >
            <Icon name="sparkles" size={13} /> up next · {queue.length}
          </div>
          <div className="mt-2 space-y-1.5">
            {queue.map((t, qi) => (
              <div key={`${t.id}-${qi}`} className="sp-flat flex w-full items-center gap-2.5 p-2">
                <span className="w-6 shrink-0 text-center text-xs font-black" style={{ color: "var(--muted)" }}>
                  {qi + 1}
                </span>
                {t.artwork ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.artwork} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" style={{ border: "1.5px solid var(--border-c)" }} />
                ) : (
                  <span className="sp-tile t-sky flex h-10 w-10 shrink-0 items-center justify-center">
                    <Icon name="music" size={14} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold">{t.title}</span>
                  <span className="block truncate text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                    {t.artist} · {t.videoId ? fmtDur(t.durationMs ?? 0) : "30s"}
                  </span>
                </span>
                <button
                  className="sp-chip shrink-0 px-2.5 py-1 text-[11px]"
                  onClick={() => void onAction(game.id, "jump", { index: qi })}
                  title="play this one right now"
                >
                  ▶ now
                </button>
                <button
                  className="sp-btn shrink-0 px-2 py-1.5 text-xs"
                  style={{ color: "#E5484D" }}
                  onClick={() => void onAction(game.id, "unqueue", { index: qi })}
                  title="remove from the queue"
                >
                  <Icon name="x" size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* search */}
      <div className="mt-3.5">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Icon name="search" size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--muted)" }} />
            <input
              className="sp-input w-full pl-9 text-sm"
              placeholder="search any song, artist…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void search()}
            />
          </div>
          <button className="sp-btn sp-btn-sun px-3.5 py-2 text-sm" disabled={searching || !query.trim()} onClick={() => void search()}>
            {searching ? "…" : "find"}
          </button>
        </div>
        {searchError && <p className="mt-2 text-xs font-extrabold" style={{ color: "#E5484D" }}>{searchError}</p>}
        {results.length > 0 && (
          <div className="mt-2.5 space-y-1.5">
            {results.map((t) => (
              <div key={t.id} className="sp-flat flex w-full items-center gap-2.5 p-2">
                <button
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left transition-transform hover:-translate-y-0.5"
                  onClick={() => {
                    setResults([]);
                    setQuery("");
                    void onAction(game.id, "play", { track: t });
                  }}
                  title="play for both right now"
                >
                  {t.artwork ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.artwork} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" style={{ border: "1.5px solid var(--border-c)" }} />
                  ) : (
                    <span className="sp-tile t-sky flex h-10 w-10 shrink-0 items-center justify-center">
                      <Icon name="music" size={14} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-extrabold">{t.title}</span>
                    <span className="block truncate text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                      {t.artist} · {t.videoId ? fmtDur(t.durationMs ?? 0) : "30s preview"}
                    </span>
                  </span>
                  <span
                    className="shrink-0 rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-wider"
                    style={{ background: "var(--sun)", border: "1.5px solid var(--border-c)", color: "#201409" }}
                  >
                    play for both
                  </span>
                </button>
                <button
                  className="sp-chip shrink-0 px-2.5 py-1.5 text-[11px]"
                  onClick={() => void onAction(game.id, "queue", { track: t })}
                  title="add to the shared queue"
                >
                  + queue
                </button>
              </div>
            ))}
          </div>
        )}
        {results.length > 0 && (
          <p className="mt-2 text-[11px] font-bold" style={{ color: "var(--muted)" }}>
            tap a song to play it for both · or stack it with “+ queue”
          </p>
        )}
      </div>
    </GameShell>
  );
}
// ── Game launcher (picker row) ────────────────────────────────

export function GameLauncher({ onCreate, busyType }: { onCreate: (type: string) => void; busyType: string | null }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // pointerdown (not mousedown) — touch taps and scroll-drags close the
    // menu immediately on phones instead of leaving it stuck over the stream
    function onDoc(e: PointerEvent) {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, []);

  const groups: { label: string; games: [string, IconName, string, string, string][] }[] = [
    {
      label: "paint · live",
      games: [
        ["draw_rate", "zap", "t-pink", "Draw & Rate", "60s sketch duel · trade stars"],
      ],
    },
    {
      label: "listen · together",
      games: [
        ["music_room", "music", "t-lime", "Music Room", "search a song, both of you hear it"],
      ],
    },
  ];

  return (
    <div ref={wrap} className="relative">
      <button
        className="sp-btn sp-btn-sun inline-flex shrink-0 items-center gap-1.5 sp-btn-icon text-sm"
        onClick={() => setOpen((o) => !o)}
        title="Drop a game"
        aria-label="games"
      >
        <Icon name="gamepad" size={16} /> <span className="max-sm:hidden">Games</span>
      </button>
      {open && (
        <div className="sp-card pop-in absolute bottom-14 left-0 z-50 w-72 max-w-[calc(100vw-2rem)] overflow-hidden p-2.5">
          {groups.map((grp) => (
            <div key={grp.label}>
              <div
                className="font-display mt-1.5 mb-1 px-1.5 text-[10px] font-semibold uppercase tracking-[0.14em]"
                style={{ color: "var(--muted)" }}
              >
                {grp.label}
              </div>
              {grp.games.map(([type, icon, tile, label, sub]) => (
                <button
                  key={type}
                  className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition-transform hover:-translate-y-0.5"
                  disabled={!!busyType}
                  onClick={() => {
                    setOpen(false);
                    onCreate(type);
                  }}
                >
                  <span className={`sp-tile ${tile} h-9 w-9 shrink-0`}>
                    <Icon name={icon} size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-sm font-semibold">{label}</span>
                    <span className="block text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                      {sub}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Music Dock — the room's ONE player, controlled from RoomClient ──
//
// `open` is owned by the parent so the SAME player can fold into an inline
// bar inside the composer's tool row (see MiniMusicBar) instead of eating a
// whole card above it. The card stays mounted while folded (CSS hidden) so
// the audio never stops. Opening a music room twice re-anchors the same
// game, so parallel players are impossible by construction.

type DockTrack = {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  videoId?: string;
};

export function MusicDock({
  game,
  state,
  onAction,
  open,
  onToggleOpen,
}: {
  game: GameView;
  state: RoomState;
  onAction: (gameId: string, action: string, payload?: Record<string, unknown>) => Promise<void>;
  /** true = full card visible above the composer; false = folded into the tool row */
  open: boolean;
  onToggleOpen: () => void;
}) {
  return (
    <div className={open ? "pop-in" : "hidden"}>
      <MusicCard game={game} state={state} onAction={onAction} onCollapse={onToggleOpen} />
    </div>
  );
}

// ── Mini music bar — lives INSIDE the composer tool row, next to the game / 
// sticker / mic buttons. artwork · title · play/pause · stop · fold handle.
// Saves the whole card row the old folded player used to occupy.

export function MiniMusicBar({
  game,
  state,
  onAction,
  open,
  onToggleOpen,
}: {
  game: GameView;
  state: RoomState;
  onAction: (gameId: string, action: string, payload?: Record<string, unknown>) => Promise<void>;
  open: boolean;
  onToggleOpen: () => void;
}) {
  const g = game.state as unknown as { now?: DockTrack | null; playing?: boolean; updatedBy?: string };
  const playing = !!g.playing;

  return (
    <div
      className="flex min-w-0 flex-1 items-center gap-1 rounded-full py-1 pl-1 pr-1"
      style={{ background: "var(--surface2)", border: "2px solid var(--border-c)" }}
      title="the room's music player — tap the art to fold / unfold it"
    >
      <button
        className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full"
        style={{ border: "2px solid var(--border-c)", background: "var(--sun)" }}
        onClick={onToggleOpen}
        aria-label={open ? "fold the full player" : "unfold the full player"}
      >
        {g.now?.artwork ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={g.now.artwork} alt="" className="h-full w-full object-cover" />
        ) : (
          <Icon name="music" size={13} />
        )}
      </button>
      <button
        className="min-w-0 flex-1 text-left"
        onClick={onToggleOpen}
        aria-label={open ? "fold the full player" : "unfold the full player"}
      >
        <span className="block truncate text-[11px] font-extrabold leading-tight">
          {g.now?.title ?? "Music Room"}
        </span>
        <span className="hidden truncate text-[10px] font-bold leading-tight sm:block" style={{ color: "var(--muted)" }}>
          {g.now?.artist ?? (g.updatedBy === state.me.id ? "your queue" : "one queue, two listeners")}
        </span>
      </button>
      {playing && <span className="eq-bars shrink-0" aria-hidden="true"><i /><i /><i /></span>}
      <button
        className="sp-btn sp-btn-xs shrink-0"
        onClick={() => void onAction(game.id, "toggle")}
        title={playing ? "pause for both" : "play for both"}
        aria-label={playing ? "pause" : "play"}
      >
        {playing ? "❚❚" : "▶"}
      </button>
      <button
        className="sp-btn sp-btn-xs shrink-0"
        style={{ color: "#E5484D" }}
        onClick={() => void onAction(game.id, "stop")}
        title="stop for both"
        aria-label="stop"
      >
        ⏹
      </button>
    </div>
  );
}
