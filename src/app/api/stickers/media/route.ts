import { NextRequest } from "next/server";

// ─────────────────────────────────────────────────────────────
// Media proxy for the sticker/GIF picker. Only ever fetches from
// media.tenor.com (strict host check — no SSRF), streams the bytes
// back with long-lived cache headers. The phone never talks to
// tenor.com directly: one domain serves the whole app.
// ─────────────────────────────────────────────────────────────

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("u") ?? "";
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return new Response("bad-url", { status: 400 });
  }
  if (parsed.protocol !== "https:" || parsed.host !== "media.tenor.com") {
    return new Response("bad-url", { status: 400 });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: { "User-Agent": UA, Referer: "https://tenor.com/", "Accept-Language": "en-US,en;q=0.9" },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!upstream.ok || !upstream.body) {
      return new Response("upstream-error", { status: 502 });
    }
    const headers = new Headers();
    headers.set("Content-Type", upstream.headers.get("content-type") ?? "image/webp");
    headers.set("Cache-Control", "public, max-age=604800, immutable");
    return new Response(upstream.body, { status: 200, headers });
  } catch {
    return new Response("upstream-error", { status: 502 });
  }
}
