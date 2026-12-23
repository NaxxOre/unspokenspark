import { NextRequest, NextResponse } from "next/server";

// ─────────────────────────────────────────────────────────────
// Stickers + GIF search — server-side proxy over Tenor's public
// site (their old API keys are discontinued; the site itself still
// serves structured search pages we can parse).
//
//   mode=sticker → animated transparent webp (Telegram-style)
//   mode=gif     → classic gifs (webp fallback)
//
// Media is NEVER hotlinked from the client: every url we return
// points at our own /api/stickers/media?u=… proxy, so phones only
// ever need THIS domain (some mobile networks can't even resolve
// t.me — we're not going to bet the sticker picker on tenor.com).
// ─────────────────────────────────────────────────────────────

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";

// Fallback searches when the box is empty — always cheerful, never blank.
const DEFAULTS: Record<"sticker" | "gif", string[]> = {
  sticker: ["hug", "happy", "love", "thumbs up", "laughing", "dance", "high five", "wink", "cry", "clap"],
  gif: ["excited", "lol", "hug", "dance", "happy dance", "omg", "awkward", "party", "miss you", "no way"],
};

export type StickerItem = {
  id: string;
  name: string;
  url: string; // proxied through /api/stickers/media
  media: "webp" | "gif";
};

function proxy(url: string): string {
  return `/api/stickers/media?u=${encodeURIComponent(url)}`;
}

async function scrape(kind: "sticker" | "gif", query: string): Promise<StickerItem[]> {
  // Tenor slug: lowercase, dashes. Empty query → rotate the defaults.
  const term = query.trim().toLowerCase();
  const slug = term
    ? term.replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-") || "happy"
    : DEFAULTS[kind][Math.floor(Math.random() * DEFAULTS[kind].length)];
  const page = `https://tenor.com/search/${encodeURIComponent(slug)}-${kind === "sticker" ? "stickers" : "gifs"}`;

  const res = await fetch(page, {
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(9_000),
    cache: "no-store",
  });
  if (!res.ok) return [];
  const html = await res.text();

  // media urls look like:
  //   https://media.tenor.com/<id><size>/name.gif|webp|mp4|png
  // where <id> is the stable 11-char id and <size> (AAAAM/AAAAm/…) picks
  // the rendition. Group by id so each result appears once.
  type Ent = { gif?: string; webp?: string; mp4?: string; name?: string };
  const items = new Map<string, Ent>();
  const re = /https:\/\/media\.tenor\.com\/([A-Za-z0-9_-]{8,})([A-Za-z0-9]{5,6})\/([A-Za-z0-9_-]+?)\.(gif|webp|mp4|png)/g;
  for (const m of html.matchAll(re)) {
    const [, id, , name, ext] = m;
    const full = m[0];
    const e = items.get(id) ?? {};
    if (ext === "gif" && !e.gif) e.gif = full;
    else if (ext === "webp" && !e.webp) e.webp = full;
    else if (ext === "mp4" && !e.mp4) e.mp4 = full;
    e.name = name;
    items.set(id, e);
  }

  const out: StickerItem[] = [];
  for (const [id, e] of items) {
    if (kind === "sticker") {
      // transparent animated stickers ship as webp — skip anything else
      if (!e.webp) continue;
      out.push({ id, name: (e.name ?? "sticker").slice(0, 60), url: proxy(e.webp), media: "webp" });
    } else {
      const media = e.gif ?? e.webp;
      if (!media) continue;
      out.push({
        id,
        name: (e.name ?? "gif").slice(0, 60),
        url: proxy(media),
        media: media.endsWith(".gif") ? "gif" : "webp",
      });
    }
    if (out.length >= 30) break;
  }
  return out;
}

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60);
  const modeRaw = (req.nextUrl.searchParams.get("mode") ?? "sticker").toLowerCase();
  const mode: "sticker" | "gif" = modeRaw === "gif" ? "gif" : "sticker";

  try {
    const items = await scrape(mode, q);
    return NextResponse.json({ ok: true, mode, items });
  } catch {
    return NextResponse.json({ ok: false, items: [], error: "Couldn't reach the sticker shelf — try again" }, { status: 502 });
  }
}
