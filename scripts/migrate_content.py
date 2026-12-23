#!/usr/bin/env python3
# content.ts surgery: remove the 9 retired game banks, keep kitten answers,
# append outline templates / draw topics / palette for the new games.
import re, pathlib

p = pathlib.Path("/home/z/my-project/unspokenspark/src/lib/content.ts")
src = p.read_text()

# 1) drop the Sync Tap constants (engine is being removed)
src = src.replace(
    """export const SYNC_TAP_ROUNDS = 5;
export const SYNC_TAP_JOIN_WINDOW = 60_000; // ms players have to join after creation
export const RESCUE_COOLDOWN_MS""",
    """export const RESCUE_COOLDOWN_MS""",
)

# 2) drop everything from "Pick a Song" up to (not incl.) the kitten answers block
start = src.index("// ── Pick a Song for My Mood")
end = src.index("// ── Kitten answers for free-text wildcard cards")
src = src[:start] + src[end:]

# 3) drop TRUTH_PROMPTS → EOF, append the new game content block
start = src.index("export const TRUTH_PROMPTS: string[] = [")
src = src[:start]

new_block = '''// ── Sketch duel topics (Draw & Rate — 60 seconds, same topic) ─

export const DRAW_SECONDS = 60;

export const DRAW_TOPICS: string[] = [
  "Draw each other as cats",
  "Your morning, in one sketch",
  "The room we're chatting in, seen from the ceiling",
  "A date in a haunted house",
  "The last thing you ate, as a monster",
  "Your dream house, cross-section",
  "The spark between us as a weather system",
  "Our chat, but it's a nature documentary",
  "A pet we'd adopt together",
  "The worst possible taxi",
  "Your comfort meal, heroic portrait",
  "Us at 80, still texting",
  "The song stuck in your head right now",
  "The vibe of this chat, as a landscape",
  "Draw me your favorite street at 2am",
  "A museum dedicated to something ridiculous",
];

// ── Shared brush palette (both canvas games) ──────────────────

export const PALETTE: string[] = ["#FF5C8A", "#FF8A3D", "#FFD84D", "#B7EC4E", "#7AC3FF", "#B78AF8", "#201409"];

// ── Dual Doodle outline templates (ArtWorkout-style guides) ───
// Normalized polylines on the 0..1 canvas box. Both players paint
// inside the dashed guide — co-op coloring book, not a contest.

export type OutlineTemplate = { id: string; name: string; strokes: number[][] };

// fit raw flat point arrays into the canvas box, preserving aspect
function fitAll(raw: number[][], wFrac: number, hFrac: number): number[][] {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const flat of raw) {
    for (let i = 0; i < flat.length; i += 2) {
      minX = Math.min(minX, flat[i]);
      maxX = Math.max(maxX, flat[i]);
      minY = Math.min(minY, flat[i + 1]);
      maxY = Math.max(maxY, flat[i + 1]);
    }
  }
  const w = maxX - minX || 1;
  const h = maxY - minY || 1;
  // raw units are square; the canvas is 640x420 — scale in canvas units
  const s = Math.min((640 * wFrac) / w, (420 * hFrac) / h);
  const cx = 320 - ((minX + maxX) / 2) * s;
  const cy = 210 - ((minY + maxY) / 2) * s;
  return raw.map((flat) =>
    flat.map((n, i) => Math.round(((i % 2 === 0 ? n * s + cx : n * s + cy)) * 1000) / 1000)
  );
}

function ellipseArc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, steps = 40): number[] {
  const pts: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
  }
  return pts;
}

function circle(cx: number, cy: number, r: number, steps = 48): number[] {
  return ellipseArc(cx, cy, r, r, 0, Math.PI * 2, steps);
}

function poly(...pts: number[]): number[] {
  return pts;
}

function heartRaw(): number[][] {
  const pts: number[] = [];
  for (let t = 0; t <= Math.PI * 2 + 0.0001; t += Math.PI / 60) {
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    pts.push(x, y);
  }
  return [pts];
}

function starRaw(): number[][] {
  const pts: number[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 1 : 0.44;
    pts.push(r * Math.cos(a), r * Math.sin(a));
  }
  return [pts];
}

function butterflyRaw(): number[][] {
  return [
    poly(0, -0.75, 0, 0.85),
    ellipseArc(-0.58, -0.42, 0.52, 0.4, 0, Math.PI * 2),
    ellipseArc(-0.45, 0.38, 0.38, 0.3, 0, Math.PI * 2),
    ellipseArc(0.58, -0.42, 0.52, 0.4, 0, Math.PI * 2),
    ellipseArc(0.45, 0.38, 0.38, 0.3, 0, Math.PI * 2),
    poly(0, -0.75, -0.22, -1.05),
    poly(0, -0.75, 0.22, -1.05),
  ];
}

function flowerRaw(): number[][] {
  const petals: number[][] = [];
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 - Math.PI / 2;
    petals.push(circle(0.46 * Math.cos(a), -0.28 + 0.46 * Math.sin(a), 0.3));
  }
  return [...petals, circle(0, -0.28, 0.2), poly(0, 0.2, 0, 1.05), ellipseArc(0, 0.62, 0.26, 0.1, 0, Math.PI * 2, 30)];
}

function catRaw(): number[][] {
  return [
    ellipseArc(0, 0.22, 0.62, 0.56, 0, Math.PI * 2),
    poly(-0.4, -0.22, -0.5, -0.66, -0.1, -0.32, -0.4, -0.22),
    poly(0.4, -0.22, 0.5, -0.66, 0.1, -0.32, 0.4, -0.22),
    poly(-0.62, 0.1, -0.95, 0.02),
    poly(-0.62, 0.22, -0.95, 0.22),
    poly(0.62, 0.1, 0.95, 0.02),
    poly(0.62, 0.22, 0.95, 0.22),
  ];
}

function cupcakeRaw(): number[][] {
  return [
    poly(-0.44, 0.25, 0.44, 0.25, 0.32, 0.95, -0.32, 0.95, -0.44, 0.25),
    ellipseArc(0, 0.22, 0.52, 0.3, Math.PI, Math.PI * 2),
    ellipseArc(0, 0.0, 0.34, 0.22, Math.PI, Math.PI * 2),
    ellipseArc(0, -0.16, 0.18, 0.13, Math.PI, Math.PI * 2),
    circle(0, -0.36, 0.09, 24),
  ];
}

function moonRaw(): number[][] {
  return [
    ellipseArc(0.05, 0, 0.62, 0.66, Math.PI * 0.42, Math.PI * 1.58, 60),
    ellipseArc(0.28, 0, 0.5, 0.56, Math.PI * 1.52, Math.PI * 0.48, 60),
  ];
}

export const OUTLINE_TEMPLATES: OutlineTemplate[] = [
  { id: "heart", name: "the heart", strokes: fitAll(heartRaw(), 0.52, 0.78) },
  { id: "star", name: "the shooting star", strokes: fitAll(starRaw(), 0.68, 0.8) },
  { id: "butterfly", name: "the butterfly", strokes: fitAll(butterflyRaw(), 0.6, 0.72) },
  { id: "flower", name: "the flower", strokes: fitAll(flowerRaw(), 0.62, 0.78) },
  { id: "cat", name: "the cat", strokes: fitAll(catRaw(), 0.7, 0.76) },
  { id: "cupcake", name: "the cupcake", strokes: fitAll(cupcakeRaw(), 0.6, 0.74) },
  { id: "moon", name: "the crescent moon", strokes: fitAll(moonRaw(), 0.6, 0.76) },
];

export function outlineTemplate(id: string | null | undefined): OutlineTemplate | null {
  if (!id) return null;
  return OUTLINE_TEMPLATES.find((t) => t.id === id) ?? null;
}
'''

p.write_text(src + new_block)
print("content.ts rewritten — lines:", len((src + new_block).splitlines()))
