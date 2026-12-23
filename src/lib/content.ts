// ─────────────────────────────────────────────────────────────
// unspokenspark content engine
// The vibe deck, themes, spark scoring, icebreakers, rescue topics.
// Onboarding answers feed themes, games and icebreakers.
// ─────────────────────────────────────────────────────────────

export type CardOption = { label: string; icon?: string; theme?: string };
export type CardPair = { a: CardOption; b: CardOption };

export type CardDef = {
  kind: "vibe" | "thisorthat" | "slider" | "word" | "wildcard" | "wildtext" | "multi";
  prompt: string;
  options?: CardOption[];
  pairs?: CardPair[];
  icons?: string[];
  /** multi cards: how many answers can be picked at once (default 3) */
  maxPicks?: number;
};

/** A creator-made wildcard: answer chips (single pick) or a free text field. */
export type WildcardInput = { prompt: string; options: string[]; mode: "chips" | "text" };

export function validWildcard(w: WildcardInput | undefined): boolean {
  if (!w) return false;
  if (w.prompt.trim().length < 4) return false;
  if (w.mode === "text") return true;
  return w.options.filter((o) => o.trim()).length >= 2;
}

// ── Themes ────────────────────────────────────────────────────

export type ThemeDef = {
  key: string;
  name: string;
  icon: string;
  dark?: boolean;
  vars: Record<string, string>;
};

export const THEMES: Record<string, ThemeDef> = {
  sunset: {
    key: "sunset",
    name: "Warm sunset",
    icon: "sun",
    vars: {
      "--bg": "#FFEFDC",
      "--bg2": "#FFE0BF",
      "--surface": "#FFFDF7",
      "--surface2": "#FFF3DD",
      "--ink": "#201409",
      "--muted": "#8A6B4F",
      "--accent": "#FF5C8A",
      "--accent2": "#FF8A3D",
      "--pop": "#B7EC4E",
      "--sun": "#FFD84D",
      "--sky": "#7AC3FF",
      "--on-accent": "#FFFFFF",
      "--border-c": "#201409",
      "--shadow-c": "#201409",
      "--dot": "rgba(32,20,9,0.055)",
      "--bubble-me": "#FF5C8A",
      "--bubble-me-ink": "#FFFFFF",
      "--bubble-other": "#FFFDF7",
      "--bubble-other-ink": "#201409",
      "--glow": "rgba(255,92,138,0.16)",
      "--particle": "rgba(255,138,61,0.5)",
      "--line": "rgba(32,20,9,0.14)",
    },
  },
  neon: {
    key: "neon",
    name: "Late-night neon",
    icon: "city",
    dark: true,
    vars: {
      "--bg": "#1A1425",
      "--bg2": "#221A33",
      "--surface": "#251D38",
      "--surface2": "#2E2444",
      "--ink": "#F3EFFF",
      "--muted": "#9C93C6",
      "--accent": "#C0F04E",
      "--accent2": "#7AE7FF",
      "--pop": "#FF5C8A",
      "--sun": "#FFD84D",
      "--sky": "#7AC3FF",
      "--on-accent": "#1A1425",
      "--border-c": "#F3EFFF",
      "--shadow-c": "#0D0A16",
      "--dot": "rgba(243,239,255,0.05)",
      "--bubble-me": "#C0F04E",
      "--bubble-me-ink": "#1A1425",
      "--bubble-other": "#2E2444",
      "--bubble-other-ink": "#F3EFFF",
      "--glow": "rgba(192,240,78,0.16)",
      "--particle": "rgba(122,231,255,0.45)",
      "--line": "rgba(243,239,255,0.14)",
    },
  },
  cafe: {
    key: "cafe",
    name: "Cozy café",
    icon: "coffee",
    vars: {
      "--bg": "#F7EDDE",
      "--bg2": "#EFE1C7",
      "--surface": "#FFFBF2",
      "--surface2": "#F6EADA",
      "--ink": "#2A1C10",
      "--muted": "#94765C",
      "--accent": "#E8763B",
      "--accent2": "#B07445",
      "--pop": "#B7EC4E",
      "--sun": "#FFD84D",
      "--sky": "#7AC3FF",
      "--on-accent": "#FFFFFF",
      "--border-c": "#2A1C10",
      "--shadow-c": "#2A1C10",
      "--dot": "rgba(42,28,16,0.05)",
      "--bubble-me": "#E8763B",
      "--bubble-me-ink": "#FFFFFF",
      "--bubble-other": "#FFFBF2",
      "--bubble-other-ink": "#2A1C10",
      "--glow": "rgba(232,118,59,0.16)",
      "--particle": "rgba(176,116,69,0.45)",
      "--line": "rgba(42,28,16,0.14)",
    },
  },
  rain: {
    key: "rain",
    name: "Rainy window",
    icon: "rain",
    vars: {
      "--bg": "#EAF2F9",
      "--bg2": "#DCE9F3",
      "--surface": "#FFFFFF",
      "--surface2": "#EDF4FA",
      "--ink": "#14283A",
      "--muted": "#6B89A3",
      "--accent": "#4E8FD6",
      "--accent2": "#7AC3FF",
      "--pop": "#B7EC4E",
      "--sun": "#FFD84D",
      "--sky": "#7AC3FF",
      "--on-accent": "#FFFFFF",
      "--border-c": "#14283A",
      "--shadow-c": "#14283A",
      "--dot": "rgba(20,40,58,0.05)",
      "--bubble-me": "#4E8FD6",
      "--bubble-me-ink": "#FFFFFF",
      "--bubble-other": "#FFFFFF",
      "--bubble-other-ink": "#14283A",
      "--glow": "rgba(78,143,214,0.16)",
      "--particle": "rgba(78,143,214,0.45)",
      "--line": "rgba(20,40,58,0.14)",
    },
  },
};

export function themeOf(key: string | null | undefined): ThemeDef {
  return THEMES[key ?? "sunset"] ?? THEMES.sunset;
}

// ── The deck: Arthur-Aron-style getting-to-know-you cards ──────────
// Ramp: playful → personal → vulnerable → flirty (the intimacy ladder that
// actually works — see Aron's 36 Questions for Increasing Closeness).
// Every card is multi-select (up to 3) — no typing needed, but nobody gets
// boxed into one "official" answer. No mood/theme card, no match scoring.

export const RAINY_CARD: CardDef = {
  kind: "multi",
  prompt: "What's your favorite way to spend a rainy day?",
  maxPicks: 3,
  options: [
    { label: "Films + blankets", icon: "film" },
    { label: "Lo-fi + window seat", icon: "headphones" },
    { label: "Cooking something slow", icon: "pot" },
    { label: "Sleeping to the rain", icon: "moon" },
    { label: "Long call with someone", icon: "call" },
    { label: "Walking in it anyway", icon: "rain" },
    { label: "Reading till it stops", icon: "feather" },
  ],
};

export const SMALL_JOY_CARD: CardDef = {
  kind: "multi",
  prompt: "What's a small, everyday thing that always makes you happy?",
  maxPicks: 3,
  options: [
    { label: "First sip of coffee", icon: "coffee" },
    { label: "Clean sheets night", icon: "moon" },
    { label: "Golden-hour light", icon: "sun" },
    { label: "A song landing at the right second", icon: "music" },
    { label: "Cats crossing the street", icon: "sparkles" },
    { label: "Fresh notebook smell", icon: "feather" },
    { label: "Late-night snacks", icon: "bowl" },
  ],
};

export const MISUNDERSTOOD_CARD: CardDef = {
  kind: "multi",
  prompt: "What's something about you that most people misunderstand?",
  maxPicks: 3,
  options: [
    { label: "I'm quiet, not shy", icon: "moon" },
    { label: "My humor is dry, not mean", icon: "ghost" },
    { label: "I look confident, I overthink", icon: "cloud" },
    { label: "My resting face reads as mad", icon: "zap" },
    { label: "I care way more than I show", icon: "heart" },
    { label: "Not distant — just inside my head", icon: "brain" },
  ],
};

export const CHILDHOOD_CARD: CardDef = {
  kind: "multi",
  prompt: "What did you love as a kid that you dropped as an adult?",
  maxPicks: 3,
  options: [
    { label: "Drawing on everything", icon: "palette" },
    { label: "Building random things", icon: "sparkles" },
    { label: "Dancing in my room", icon: "music" },
    { label: "Making up stories", icon: "feather" },
    { label: "Collecting little treasures", icon: "jar" },
    { label: "Games till the streetlights came on", icon: "gamepad" },
    { label: "Singing at full volume", icon: "mic" },
  ],
};

export const BUTTERFLIES_CARD: CardDef = {
  kind: "multi",
  prompt: "What actually gives you butterflies — beyond looks?",
  maxPicks: 3,
  options: [
    { label: "Someone remembering tiny details", icon: "heart" },
    { label: "Slow dancing in the kitchen", icon: "music" },
    { label: "A handwritten note", icon: "feather" },
    { label: "An unexpected “thinking of you” text", icon: "chat" },
    { label: "Watching them do what they're great at", icon: "star" },
    { label: "Being teased, gently", icon: "sparkles" },
    { label: "Full attention, phone down", icon: "coffee" },
  ],
};

export const THISORTHAT_CARD: CardDef = {
  kind: "thisorthat",
  prompt: "This or that — tap fast, no thinking",
  pairs: [
    { a: { label: "Coffee walk", icon: "coffee" }, b: { label: "Rooftop drive", icon: "city" } },
    { a: { label: "Playlists", icon: "headphones" }, b: { label: "Photo albums", icon: "camera" } },
    { a: { label: "Text all night", icon: "chat" }, b: { label: "Call for hours", icon: "call" } },
    { a: { label: "1am street noodles", icon: "noodle" }, b: { label: "Homemade anything", icon: "pot" } },
    { a: { label: "Plan every stop", icon: "map" }, b: { label: "Just leave already", icon: "plane" } },
  ],
};

export const SLIDER_CARD: CardDef = {
  kind: "slider",
  prompt: "How charged is your battery tonight?",
  icons: ["moon", "sprout", "sparkles", "flame", "star"],
};

export const WORD_CARD: CardDef = {
  kind: "word",
  prompt: "Your perfect Sunday, in one word",
  options: [
    { label: "reboot", icon: "refresh" },
    { label: "chaos", icon: "zap" },
    { label: "slow", icon: "feather" },
    { label: "outside", icon: "cloud" },
    { label: "hungry", icon: "bowl" },
    { label: "offline", icon: "plane" },
    { label: "wander", icon: "map" },
    { label: "cinema", icon: "film" },
  ],
};

export const DEFAULT_WILDCARD: CardDef = {
  kind: "wildcard",
  prompt: "A free month, zero obligations — what do you do with it?",
  options: [
    { label: "Disappear into a new city", icon: "plane" },
    { label: "Road trip with no map", icon: "map" },
    { label: "Learn one thing properly", icon: "sparkles" },
    { label: "Sleep, read, repeat", icon: "moon" },
    { label: "Visit everyone I miss", icon: "heart" },
    { label: "Cook my way through a cookbook", icon: "pot" },
  ],
};

export function buildDeck(wildcards: WildcardInput[]): CardDef[] {
  // playful → personal → vulnerable → flirty → (their wildcards, as many as
  // the creator wants — every one is a window into the other person)
  const deck: CardDef[] = [RAINY_CARD, SMALL_JOY_CARD, MISUNDERSTOOD_CARD, CHILDHOOD_CARD, BUTTERFLIES_CARD];
  const wcs = wildcards.filter(validWildcard);
  if (wcs.length === 0) {
    deck.push(DEFAULT_WILDCARD);
  } else {
    for (const w of wcs) {
      if (w.mode === "text") {
        deck.push({ kind: "wildtext", prompt: w.prompt.trim() });
      } else {
        deck.push({
          kind: "wildcard",
          prompt: w.prompt.trim(),
          options: w.options.filter((o) => o.trim()).map((label) => ({ label })),
        });
      }
    }
  }
  return deck;
}

// ── Answer values ─────────────────────────────────────────────
// vibe / word / wildcard → option label string
// wildtext → the raw typed answer
// multi → JSON array of chosen labels (1..maxPicks)
// thisorthat → JSON array of 0|1 (per pair)
// slider → "1".."5"

export type AnswerValue = string;

export function parseMulti(value: AnswerValue): string[] {
  try {
    const arr = JSON.parse(value);
    return Array.isArray(arr) ? arr.map((v) => String(v)) : [];
  } catch {
    return [];
  }
}

export function answerLabel(card: CardDef, value: AnswerValue): string {
  try {
    if (card.kind === "multi") return parseMulti(value).join("  ·  ");
    if (card.kind === "thisorthat") {
      const arr = JSON.parse(value) as number[];
      return arr
        .map((v, i) => {
          const p = card.pairs?.[i];
          if (!p) return "";
          return v === 0 ? p.a.label : p.b.label;
        })
        .join("  ·  ");
    }
    const opt = card.options?.find((o) => o.label === value);
    return opt ? opt.label : value;
  } catch {
    return value;
  }
}

export function answerParts(card: CardDef, value: AnswerValue): string[] {
  if (card.kind === "multi") return parseMulti(value);
  if (card.kind === "thisorthat") {
    try {
      const arr = JSON.parse(value) as number[];
      return arr.map((v, i) => {
        const p = card.pairs?.[i];
        return p ? (v === 0 ? p.a.label : p.b.label) : "";
      });
    } catch {
      return [value];
    }
  }
  return [answerLabel(card, value)];
}

export function compareAnswers(card: CardDef, a: AnswerValue, b: AnswerValue): { matched: boolean; pct: number } {
  if (card.kind === "multi") {
    const setA = parseMulti(a);
    const setB = parseMulti(b);
    if (!setA.length || !setB.length) return { matched: false, pct: 0 };
    const overlap = setA.filter((x) => setB.includes(x)).length;
    const pct = Math.round((overlap / Math.min(setA.length, setB.length)) * 100);
    return { matched: overlap > 0, pct };
  }
  if (card.kind === "thisorthat") {
    let eq = 0;
    try {
      const arrA = JSON.parse(a) as number[];
      const arrB = JSON.parse(b) as number[];
      const n = Math.max(arrA.length, arrB.length);
      for (let i = 0; i < n; i++) if (arrA[i] === arrB[i]) eq++;
      return { matched: eq === n && n > 0, pct: Math.round((eq / Math.max(n, 1)) * 100) };
    } catch {
      return { matched: false, pct: 0 };
    }
  }
  if (card.kind === "slider") {
    const na = parseInt(a, 10);
    const nb = parseInt(b, 10);
    if (na === nb) return { matched: true, pct: 100 };
    if (Math.abs(na - nb) === 1) return { matched: false, pct: 50 };
    return { matched: false, pct: 0 };
  }
  const matched = a === b;
  return { matched, pct: matched ? 100 : 0 };
}

// ── Spark scoring (no matching, no percentages shown anywhere) ─
// The room warms up as you two actually talk and play — that's it.

export type SparkBreakdown = {
  matchedCards: number;
  gamesDone: number;
  messages: number;
  level: number;
  tier: "flicker" | "glow" | "blaze";
  revealAvailable: boolean;
};

export function computeSpark(
  matchedCards: number,
  gamesDone: number,
  messages: number
): SparkBreakdown {
  void matchedCards; // scoring comes from shared moments, not answer overlap
  const level = Math.min(100, 6 + Math.min(58, gamesDone * 18) + Math.min(36, Math.floor(messages / 4) * 2));
  const tier: SparkBreakdown["tier"] = level < 34 ? "flicker" : level < 67 ? "glow" : "blaze";
  // the big reveal is earned by getting to know each other — two games + ten texts
  const revealAvailable = gamesDone >= 2 && messages >= 10;
  return { matchedCards, gamesDone, messages, level, tier, revealAvailable };
}

export const TIER_LABEL: Record<SparkBreakdown["tier"], string> = {
  flicker: "Flicker",
  glow: "Glow",
  blaze: "Blaze",
};

// ── Icebreakers (pre-filled so nobody stares at an empty box) ─
// Framed as getting-to-know-each-other follow-ups — never a match score.

export function buildIcebreakers(
  cards: { id: string; def: CardDef }[],
  answersByCard: Record<string, Record<string, AnswerValue>>,
  anonA: string,
  anonB: string
): string[] {
  void anonA;
  void anonB;
  const out: string[] = [];
  for (const c of cards) {
    const def = c.def;
    const entry = answersByCard[c.id];
    if (!entry) continue;
    const ids = Object.keys(entry);
    if (ids.length < 2) continue;
    const a = entry[ids[0]];
    const b = entry[ids[1]];
    const la = answerParts(def, a).filter(Boolean);
    const lb = answerParts(def, b).filter(Boolean);
    if (!la.length || !lb.length) continue;
    const overlap = la.find((x) => lb.includes(x));
    if (overlap) {
      out.push(`You both said “${overlap}” — why does that one hit for each of you?`);
    } else if (def.kind === "multi") {
      out.push(`They picked “${lb[0]}” — ask what it looks like on an actual day`);
    } else if (def.kind === "wildcard") {
      out.push(`Swap answers on “${def.prompt}” — 60 seconds each, no editing`);
    } else if (def.kind === "vibe") {
      out.push(`Different kind of nights — describe your perfect one in three sentences`);
    }
  }
  out.push("What's something you've been wanting to be asked about?");
  return out.slice(0, 4);
}

// ── Game constants ────────────────────────────────────────────

export const NUDGE_COOLDOWN_MS = 60_000; // one kitten per minute

// ── Dual Doodle prompts (live, shared canvas) ─────────────────

export const DOODLE_SECONDS = 50;

export const DOODLE_PROMPTS: { prompt: string; seed: string }[] = [
  { prompt: "The perfect late-night food run", seed: "🛵" },
  { prompt: "Our room as a postcard", seed: "📮" },
  { prompt: "A cat running a rooftop bar", seed: "🐈" },
  { prompt: "The weather inside this chat", seed: "🌦️" },
  { prompt: "The car we'd take on a no-destination drive", seed: "🚗" },
  { prompt: "What the spark level would look like as a creature", seed: "✨" },
  { prompt: "The view from the rainy window seat", seed: "🌧️" },
  { prompt: "Sunday morning in one drawing", seed: "🥞" },
];

// ── Kitten answers for free-text wildcard cards ──────────────

export const WILDTEXT_ANSWERS: string[] = [
  "a slow morning with nowhere to be, honestly",
  "the exact playlist I was obsessed with at 17",
  "dinner with three specific people, no phones",
  "re-reading my favorite book in one sitting",
  "a long walk that ends at street food",
  "building something dumb with my hands",
  "the version of me that sleeps before midnight",
  "coffee, rain sounds, and zero notifications",
];

// ── Sketch duel topics (Draw & Rate — 60 seconds, same topic) ─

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
