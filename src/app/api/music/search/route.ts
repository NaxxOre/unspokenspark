import { NextRequest, NextResponse } from "next/server";

// ─────────────────────────────────────────────────────────────
// Music Room search — server-side, three sources deep:
//   1. YouTube (InnerTube web client) → FULL songs, played through the
//      embedded YouTube player in both browsers
//   2. Piped public instances → same, when InnerTube is having a moment
//   3. iTunes Search API → 30-second previews as the last resort
// Every result carries whatever playable source it has; the Music Room
// client prefers videoId (full song) and falls back to the preview mp3.
// ─────────────────────────────────────────────────────────────

export type TrackResult = {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  preview: string;
  videoId?: string;
  durationMs?: number;
  source: "youtube" | "piped" | "preview";
};

const MAX_TRACKS = 12;

function parseDuration(text: string): number {
  // "3:45" / "1:02:11" → seconds
  const parts = text.split(":").map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p)) || parts.length < 2) return 0;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

function cleanArtist(name: string): string {
  return name
    .replace(/ - Topic$/i, "")
    .replace(/ - Title$/i, "")
    .replace(/VEVO$/i, "")
    .trim()
    .slice(0, 140) || "Unknown artist";
}

async function ytSearch(q: string): Promise<TrackResult[]> {
  const res = await fetch("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36",
      "X-YouTube-Client-Name": "1",
      "X-YouTube-Client-Version": "2.20240304.00.00",
      "Accept-Language": "en-US,en;q=0.9",
    },
    body: JSON.stringify({
      context: { client: { clientName: "WEB", clientVersion: "2.20240304.00.00", hl: "en", gl: "US" } },
      query: q,
    }),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    contents?: {
      twoColumnSearchResultsRenderer?: {
        primaryContents?: {
          sectionListRenderer?: {
            contents?: {
              itemSectionRenderer?: { contents?: Record<string, never>[] };
            }[];
          };
        };
      };
    };
  };
  const sections =
    data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents ?? [];
  const tracks: TrackResult[] = [];
  for (const section of sections) {
    for (const item of (section as { itemSectionRenderer?: { contents?: Record<string, unknown>[] } }).itemSectionRenderer?.contents ?? []) {
      const v = item.videoRenderer as
        | {
            videoId?: string;
            title?: { runs?: { text?: string }[]; simpleText?: string };
            ownerText?: { runs?: { text?: string }[] };
            longBylineText?: { runs?: { text?: string }[] };
            lengthText?: { simpleText?: string };
            thumbnail?: { thumbnails?: { url?: string }[] };
            badges?: { metadataBadgeRenderer?: { style?: string; label?: string } }[];
            upcomingEventData?: unknown;
            badge?: unknown;
          }
        | undefined;
      if (!v?.videoId) continue;
      // skip live streams, premieres and upcoming videos — no steady duration
      if (v.upcomingEventData) continue;
      if ((v.badges ?? []).some((b) => /live|premiere/i.test(b.metadataBadgeRenderer?.style ?? ""))) continue;
      const secs = parseDuration(v.lengthText?.simpleText ?? "");
      if (!secs || secs > 30 * 60) continue;
      const title = v.title?.runs?.[0]?.text ?? v.title?.simpleText ?? "";
      if (!title) continue;
      tracks.push({
        id: `yt:${v.videoId}`,
        title: title.slice(0, 140),
        artist: cleanArtist(v.ownerText?.runs?.[0]?.text ?? v.longBylineText?.runs?.[0]?.text ?? ""),
        artwork: v.thumbnail?.thumbnails?.slice(-1)?.[0]?.url ?? "",
        preview: "",
        videoId: v.videoId,
        durationMs: secs * 1000,
        source: "youtube",
      });
      if (tracks.length >= MAX_TRACKS) return tracks;
    }
  }
  return tracks;
}

const PIPED_HOSTS = [
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.adminforge.de",
  "https://api.piped.private.coffee",
];

async function pipedSearch(q: string): Promise<TrackResult[]> {
  for (const host of PIPED_HOSTS) {
    try {
      const res = await fetch(`${host}/search?q=${encodeURIComponent(q)}&filter=music_songs`, {
        signal: AbortSignal.timeout(5_000),
        cache: "no-store",
        headers: { "User-Agent": "unspokenspark/1.0 (music room)" },
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        items?: {
          url?: string;
          title?: string;
          uploaderName?: string;
          thumbnail?: string;
          duration?: number;
        }[];
      };
      const tracks: TrackResult[] = [];
      for (const it of data.items ?? []) {
        const videoId = (it.url ?? "").split("v=").pop() ?? "";
        if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) continue;
        if (!it.title || !it.duration || it.duration > 30 * 60) continue;
        tracks.push({
          id: `yt:${videoId}`,
          title: it.title.slice(0, 140),
          artist: cleanArtist(it.uploaderName ?? ""),
          artwork: it.thumbnail ?? "",
          preview: "",
          videoId,
          durationMs: Math.round(it.duration * 1000),
          source: "piped",
        });
        if (tracks.length >= MAX_TRACKS) return tracks;
      }
      if (tracks.length) return tracks;
    } catch {
      // next instance
    }
  }
  return [];
}

type ITunesResult = {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
};

async function previewSearch(q: string): Promise<TrackResult[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=${MAX_TRACKS}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(8_000),
    headers: { "User-Agent": "unspokenspark/1.0 (music room)" },
    cache: "no-store",
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: ITunesResult[] };
  return (data.results ?? [])
    .filter((r) => r.previewUrl && r.trackName)
    .map((r) => ({
      id: `itunes:${r.trackId ?? `${r.trackName}-${r.artistName}`}`,
      title: String(r.trackName).slice(0, 140),
      artist: String(r.artistName ?? "Unknown artist").slice(0, 140),
      artwork: (r.artworkUrl100 ?? "").replace("100x100bb", "300x300bb"),
      preview: String(r.previewUrl),
      durationMs: 30_000,
      source: "preview" as const,
    }));
}

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (!q) return NextResponse.json({ error: "Type something to search" }, { status: 400 });

  try {
    let results: TrackResult[] = [];
    let source: TrackResult["source"] = "preview";
    try {
      results = await ytSearch(q);
      source = "youtube";
    } catch {
      results = [];
    }
    if (!results.length) {
      try {
        results = await pipedSearch(q);
        source = "piped";
      } catch {
        results = [];
      }
    }
    if (!results.length) {
      results = await previewSearch(q);
      source = "preview";
    }
    return NextResponse.json({ ok: true, results, source });
  } catch {
    return NextResponse.json({ error: "Couldn't reach the music index — try again" }, { status: 502 });
  }
}
