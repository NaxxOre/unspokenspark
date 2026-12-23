// ─────────────────────────────────────────────────────────────
// Client helpers: open the real Telegram APP instead of t.me web links.
//
// Why: on many mobile networks t.me fails DNS entirely
// (DNS_PROBE_FINISHED_NXDOMAIN — "This site can't be reached"). The tg://
// scheme fires the installed app directly — no DNS, no browser hop.
// Web links stay as the desktop / app-not-installed fallback, and links
// typed INSIDE a Telegram chat still work (Telegram resolves t.me itself).
// ─────────────────────────────────────────────────────────────

export function tgResolveLink(botUsername: string, startParam?: string): string {
  return startParam
    ? `tg://resolve?domain=${botUsername}&start=${encodeURIComponent(startParam)}`
    : `tg://resolve?domain=${botUsername}`;
}

export function tgShareLink(url: string, text: string): string {
  return `tg://msg_url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}

/** Map an https://t.me/<bot>?start=<payload> link onto its tg:// twin. */
export function tgFromWebInvite(webLink: string): string | null {
  const m = webLink.match(/^https?:\/\/t\.me\/([^/?#]+)\?start=([^&#]+)$/);
  if (!m) return null;
  try {
    return tgResolveLink(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
  } catch {
    return null;
  }
}

export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

/**
 * Open Telegram the way phones actually behave:
 *  · mobile → fire tg:// straight at the installed app; the page itself NEVER
 *    navigates away, so any poll loop on it keeps running and the bind
 *    completes while the user is inside Telegram
 *  · if the app didn't take over within ~1.5s → the web link opens in a NEW
 *    TAB (never this one — navigating away used to kill the poll loop and the
 *    account "never connected" until the user walked back into the same tab)
 *  · desktop → web link in a new tab (Telegram desktop grabs t.me itself)
 *
 * Returns false only when the mobile web fallback was popup-blocked — the
 * caller should then surface a manual tap-to-open link.
 */
export function openTelegram(tgLink: string, webFallback: string): boolean {
  if (typeof window === "undefined") return false;
  if (!isMobileDevice()) {
    window.open(webFallback, "_blank", "noopener");
    return true;
  }
  const before = Date.now();
  window.location.href = tgLink;
  window.setTimeout(() => {
    // still visible after 1.5s → the app didn't open (missing/blocked);
    // hand the user to the web link in a SEPARATE tab so this page survives
    if (!document.hidden && Date.now() - before >= 1400) {
      const w = window.open(webFallback, "_blank", "noopener");
      if (!w) {
        // popup blocked (the timer broke the user-gesture chain) — do NOT
        // navigate this tab away; let the UI offer a manual tap instead
        window.dispatchEvent(new CustomEvent("spark:tg-fallback-blocked", { detail: { url: webFallback } }));
        return false;
      }
    }
    return true;
  }, 1500);
  return true;
}
