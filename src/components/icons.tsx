"use client";

// ─────────────────────────────────────────────────────────────
// unspokenspark icon set — cute, rounded, consistent.
// One stroke style: 24px grid, stroke-width 2, round caps/joins.
// Emojis are banned from the UI; this is the only icon source.
// ─────────────────────────────────────────────────────────────

export type IconName =
  | "spark"
  | "zap"
  | "heart"
  | "match"
  | "flame"
  | "moon"
  | "coffee"
  | "rain"
  | "sun"
  | "city"
  | "headphones"
  | "camera"
  | "chat"
  | "call"
  | "noodle"
  | "pot"
  | "map"
  | "plane"
  | "sprout"
  | "sparkles"
  | "star"
  | "refresh"
  | "feather"
  | "cloud"
  | "film"
  | "bowl"
  | "music"
  | "palette"
  | "ghost"
  | "target"
  | "brain"
  | "gamepad"
  | "jar"
  | "gift"
  | "mic"
  | "lock"
  | "send"
  | "door"
  | "key"
  | "link"
  | "users"
  | "check"
  | "x"
  | "trophy"
  | "crown"
  | "candle"
  | "scale"
  | "arrow"
  | "search"
  | "sticker"
  | "reply"
  | "trash"
  | "copy"
  | "dots";

const P: Record<IconName, React.ReactNode> = {
  // peeling sticker square with a smile — the sticker picker
  sticker: (
    <>
      <path d="M20.5 12.6c.3 4.7-3.4 8.4-8.2 7.9C7.4 20 3.9 16.6 3.5 11.7 3.1 6.9 6.8 3.2 11.5 3.5" />
      <path d="M20.5 12.6c-3.4.5-5.6-.8-5.9-3.9-.3-2.8-.9-4.6-3.1-5.2" />
      <path d="M8.6 13.6c1 1.1 2.1 1.7 3.4 1.7 1.3 0 2.4-.6 3.4-1.7" />
      <circle cx="9" cy="9.6" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="9.6" r="1.05" fill="currentColor" stroke="none" />
    </>
  ),
  // curved reply arrow
  reply: (
    <>
      <path d="M9.5 5 4.5 10l5 5" />
      <path d="M4.5 10h8.2c4.6 0 7.8 3 7.8 7.6V19" />
    </>
  ),
  // trash can
  trash: (
    <>
      <path d="M4.5 6.5h15" />
      <path d="M9.2 6.5V5c0-.8.6-1.4 1.4-1.4h2.8c.8 0 1.4.6 1.4 1.4v1.5" />
      <path d="M6.6 6.5 7.5 19.1c.1 1 .9 1.9 2 1.9h5c1.1 0 1.9-.9 2-1.9l.9-12.6" />
    </>
  ),
  // copy sheets
  copy: (
    <>
      <rect x="8.8" y="8.8" width="11.2" height="11.2" rx="2.6" />
      <path d="M6.5 15.2H6A2.5 2.5 0 0 1 3.5 12.7V6A2.5 2.5 0 0 1 6 3.5h6.7A2.5 2.5 0 0 1 15.2 6v.5" />
    </>
  ),
  // horizontal kebab dots
  dots: (
    <>
      <circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none" />
    </>
  ),
  // magnifier — music search
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </>
  ),
  // the brand mark — a chubby four-point spark with a tiny orbit dot
  spark: (
    <>
      <path
        d="M12 2.6c1.6 4.6 3 6.2 7.6 7.8-4.6 1.6-6 3.2-7.6 7.8-1.6-4.6-3-6.2-7.6-7.8 4.6-1.6 6-3.2 7.6-7.8Z"
        fill="currentColor"
        stroke="none"
      />
      <circle cx="19" cy="19" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  zap: (
    <path d="M13 2.5 5.5 13.5h5L10.5 21.5 18.5 10h-5.2L13 2.5Z" />
  ),
  heart: <path d="M12 20s-7.5-4.6-9-9c-1-3 1-6.5 4.5-6.5 2.2 0 3.6 1.2 4.5 2.7.9-1.5 2.3-2.7 4.5-2.7 3.5 0 5.5 3.5 4.5 6.5-1.5 4.4-9 9-9 9Z" />,
  match: (
    <>
      <path d="M9.5 18.5S3.5 15 2.4 11.4C1.6 9 3.2 6.3 6 6.3c1.7 0 2.8.9 3.5 2 .7-1.1 1.8-2 3.5-2 2.8 0 4.4 2.7 3.6 5.1-.3 1-.9 1.9-1.6 2.8" />
      <path d="M15.5 15.5s4.5-2.8 5.4-5.4" strokeOpacity="0.45" />
      <path d="M17.5 14.2c.9 2.6 4.3 4.6 4.3 4.6" strokeOpacity="0.9" />
    </>
  ),
  flame: <path d="M12 21c-3.9 0-6.5-2.3-6.5-5.6 0-2.5 1.6-4.1 2.9-5.9.5-.7.9-1.5 1-2.5 1.6.9 2.4 2 2.6 3.5 1-.6 1.7-1.7 1.9-3 2.5 1.7 4.6 4.3 4.6 7.9 0 3.3-2.6 5.6-6.5 5.6Z" />,
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />,
  coffee: (
    <>
      <path d="M5 9h11v6.5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 15.5V9Z" />
      <path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16" />
      <path d="M8 5.5c0-1 .8-1 .8-2M11.7 5.5c0-1 .8-1 .8-2" strokeOpacity="0.6" />
    </>
  ),
  rain: (
    <>
      <path d="M7 15a4.5 4.5 0 0 1-.5-9 5.5 5.5 0 0 1 10.6 1.6A4 4 0 0 1 17 15H7Z" />
      <path d="m8.5 18-.7 2M12.5 18l-.7 2M16.5 18l-.7 2" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
    </>
  ),
  city: (
    <>
      <path d="M4 20V9l5-2.5V20M9 20V4l7 3v13M16 20h4v-7l-4-2" />
      <path d="M12 8.5v1.5M12 12.5v1.5M12 16.5v1.5M6 12.5v1.5M6 16v1.5" strokeOpacity="0.7" />
      <path d="M3 20h18" />
    </>
  ),
  headphones: (
    <>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="13.5" width="4" height="6" rx="2" />
      <rect x="17" y="13.5" width="4" height="6" rx="2" />
    </>
  ),
  camera: (
    <>
      <rect x="3.5" y="7" width="17" height="13" rx="3" />
      <path d="M9 7l1.2-2h3.6L15 7" />
      <circle cx="12" cy="13.5" r="3.2" />
    </>
  ),
  chat: <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-4.2 3.4c-.5.4-.8.1-.8-.4V6.5Z" />,
  call: <path d="M6.8 3.8 9 6.2c.5.6.5 1.4-.1 2L7.7 9.4c.9 2 2.9 4 4.9 4.9l1.2-1.2c.6-.6 1.4-.6 2-.1l2.4 2.2c.6.6.6 1.5 0 2.1l-1.3 1.3c-.7.7-1.7 1-2.6.7-5-1.7-9-5.7-10.7-10.7-.3-.9 0-1.9.7-2.6l1.3-1.3c.6-.6 1.6-.6 2.2.1Z" />,
  noodle: (
    <>
      <path d="M4 11h16a8 8 0 0 1-16 0Z" />
      <path d="M8 11V6.5M12 11V6M16 11V6.5" strokeOpacity="0.7" />
      <path d="M7 4.5 17 3M7.5 2.5l9.5 2.5" strokeOpacity="0.45" />
    </>
  ),
  pot: (
    <>
      <path d="M5 11h14v4.5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V11Z" />
      <path d="M3 11h18M9 7.5c0-1.2 1-1.2 1-2.5M13.5 7.5c0-1.2 1-1.2 1-2.5" strokeOpacity="0.6" />
    </>
  ),
  map: (
    <>
      <path d="m3.5 6.5 5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2v-13Z" />
      <path d="M9 4.5v13M15 6.5v13" strokeOpacity="0.5" />
    </>
  ),
  plane: <path d="M10.5 13.5 4 11.5l-1.5-1.5L21 4.5l-5.5 16.5-1.5-1.5-2-6.5-1.5.5Z" transform="rotate(8 12 12)" />,
  sprout: (
    <>
      <path d="M12 20v-7" />
      <path d="M12 13c0-3.5-2.5-6-6.5-6C5.5 10.5 8 13 12 13Z" />
      <path d="M12 13c0-3.5 2.5-6 6.5-6 0 3.5-2.5 6-6.5 6Z" />
      <path d="M8 20.5h8" strokeOpacity="0.5" />
    </>
  ),
  sparkles: (
    <>
      <path d="M10 4.5c1 2.8 1.8 3.7 4.5 4.5-2.7.8-3.5 1.7-4.5 4.5-1-2.8-1.8-3.7-4.5-4.5 2.7-.8 3.5-1.7 4.5-4.5Z" fill="currentColor" stroke="none" />
      <path d="M17 14c.6 1.7 1.1 2.2 2.7 2.7-1.6.5-2.1 1-2.7 2.7-.6-1.7-1.1-2.2-2.7-2.7 1.6-.5 2.1-1 2.7-2.7Z" fill="currentColor" stroke="none" />
    </>
  ),
  star: <path d="m12 3.5 2.4 5.4 5.6.6-4.2 3.9 1.2 5.7-5-3-5 3 1.2-5.7-4.2-3.9 5.6-.6L12 3.5Z" />,
  refresh: (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.7" />
      <path d="M20 3.5V8h-4.5" />
    </>
  ),
  feather: (
    <>
      <path d="M20 4c-6 0-11 4-13 10l-2 6" />
      <path d="M20 4c0 6-4 10-9 10H7.5" />
      <path d="m10 20 4-4" strokeOpacity="0.5" />
    </>
  ),
  cloud: <path d="M7 18a4.5 4.5 0 0 1-.5-9 5.5 5.5 0 0 1 10.6 1.6A4 4 0 0 1 17 18H7Z" />,
  film: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <path d="M8 5v14M16 5v14M3.5 9.5h4.5M3.5 14.5h4.5M16 9.5h4.5M16 14.5h4.5" strokeOpacity="0.6" />
    </>
  ),
  bowl: (
    <>
      <path d="M4 12h16a8 8 0 0 1-16 0Z" />
      <path d="M9 9.5c1-1 1.5-2 1.5-3.5M14.5 9.5c-1-1.5-1.5-2.5-1-4" strokeOpacity="0.55" />
    </>
  ),
  music: (
    <>
      <path d="M9 17.5V5.5l10-2v12" />
      <circle cx="7" cy="17.5" r="2.3" />
      <circle cx="17" cy="15.5" r="2.3" />
    </>
  ),
  palette: (
    <>
      <path d="M12 21a9 9 0 1 1 9-9c0 2.5-2 3.5-4 3.5h-1.5a2 2 0 0 0-1.4 3.4c.5.5.4 2.1-2.1 2.1Z" />
      <circle cx="8" cy="10" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="7.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="16" cy="10" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  ghost: (
    <>
      <path d="M5 20V11a7 7 0 0 1 14 0v9l-2.3-1.6-2.3 1.6-2.4-1.6L9.6 20l-2.3-1.6L5 20Z" />
      <circle cx="9.5" cy="11" r="1" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="11" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" strokeOpacity="0.6" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  brain: (
    <>
      <path d="M12 4.5a3 3 0 0 0-3 3c-1.8.3-3 1.6-3 3.4 0 1 .3 1.8.9 2.4-.6.5-.9 1.3-.9 2.2a3.4 3.4 0 0 0 3.4 3.4c.7 0 1.4-.2 1.9-.6L12 4.5Z" />
      <path d="M12 4.5a3 3 0 0 1 3 3c1.8.3 3 1.6 3 3.4 0 1-.3 1.8-.9 2.4.6.5.9 1.3.9 2.2a3.4 3.4 0 0 1-3.4 3.4c-.7 0-1.4-.2-1.9-.6L12 4.5Z" />
    </>
  ),
  gamepad: (
    <>
      <path d="M7 8h10a5 5 0 0 1 5 5.2c-.1 2.4-1.6 4.3-3.8 4.3-1.4 0-2.3-.7-3.2-1.8L14 14.5h-4l-1 1.2c-.9 1.1-1.8 1.8-3.2 1.8C3.6 17.5 2.1 15.6 2 13.2A5 5 0 0 1 7 8Z" />
      <path d="M8 11v3M6.5 12.5h3" strokeOpacity="0.8" />
      <circle cx="16" cy="11.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="18" cy="13.5" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  jar: (
    <>
      <path d="M7 7h10v11a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3V7Z" />
      <path d="M6.5 7h11M9 4.5h6c.6 0 1 .4 1 1V7H8V5.5c0-.6.4-1 1-1Z" strokeOpacity="0.7" />
      <path d="M7 12.5c1.5-1 3-1 4.5 0s3 1 4.5 0" strokeOpacity="0.5" />
    </>
  ),
  gift: (
    <>
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M3 10h18M12 10v10" />
      <path d="M12 10c-1.5-3-3-4.5-4.5-4.5a2 2 0 0 0 0 4.5M12 10c1.5-3 3-4.5 4.5-4.5a2 2 0 0 1 0 4.5" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3.5" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
      <circle cx="12" cy="15.2" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  send: <path d="M21 3.5 3.5 10.8c-.9.4-.8 1.6.1 1.9l6 1.9 1.9 6c.3.9 1.5 1 1.9.1L21 3.5Z" transform="rotate(-6 12 12)" />,
  door: (
    <>
      <path d="M6 20V5.5A1.5 1.5 0 0 1 7.5 4h9A1.5 1.5 0 0 1 18 5.5V20" />
      <path d="M4 20h16" />
      <circle cx="14.5" cy="12" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="8" r="4.5" />
      <path d="m11 11 9 9M17 17l2-2M14.5 14.5l2-2" />
    </>
  ),
  link: (
    <>
      <path d="M9.5 14.5 14.5 9.5" />
      <path d="M7.8 12.2 5.4 14.6a3.8 3.8 0 0 0 5.4 5.4l2.4-2.4M16.2 11.8l2.4-2.4a3.8 3.8 0 0 0-5.4-5.4l-2.4 2.4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M3.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
      <path d="M16 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.8.7 3 2.3 3 4.6" strokeOpacity="0.6" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  trophy: (
    <>
      <path d="M8 4h8v6a4 4 0 0 1-8 0V4Z" />
      <path d="M8 5.5H5a3 3 0 0 0 3 4.5M16 5.5h3a3 3 0 0 1-3 4.5" strokeOpacity="0.7" />
      <path d="M12 14v3M8.5 20h7M9.5 20c0-2 1-3 2.5-3s2.5 1 2.5 3" strokeOpacity="0.7" />
    </>
  ),
  crown: (
    <>
      <path d="M4 18h16M4.5 16 3 8l5 3 4-6 4 6 5-3-1.5 8" />
      <circle cx="12" cy="13" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  candle: (
    <>
      <rect x="8.5" y="10" width="7" height="10.5" rx="1.6" />
      <path d="M12 3.5c1.3 1.6 2 2.6 2 3.9a2 2 0 1 1-4 0c0-1.3.7-2.3 2-3.9Z" fill="currentColor" stroke="none" />
    </>
  ),
  scale: (
    <>
      <path d="M12 4v16M6 20h12" />
      <path d="M5 8.5 2.8 13a2.6 2.6 0 0 0 4.4 0L5 8.5ZM19 8.5 16.8 13a2.6 2.6 0 0 0 4.4 0L19 8.5Z" />
      <path d="M4 8.5h16" />
    </>
  ),
  arrow: (
    <>
      <path d="M5 12h13" />
      <path d="m13 6.5 5.5 5.5-5.5 5.5" />
    </>
  ),
};

export function Icon({
  name,
  size = 18,
  className,
  style,
}: {
  name: IconName;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden
    >
      {P[name]}
    </svg>
  );
}

// Brand logo: sticker-style spark — chunky ink outline, sun-yellow fill.
export function SparkLogo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path
        d="M12 2.2c1.7 4.9 3.2 6.5 8.1 8.2-4.9 1.7-6.4 3.3-8.1 8.2-1.7-4.9-3.2-6.5-8.1-8.2 4.9-1.7 6.4-3.3 8.1-8.2Z"
        fill="#FFD84D"
        stroke="#201409"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="18.9" cy="18.6" r="2.1" fill="#FF5C8A" stroke="#201409" strokeWidth="1.8" />
    </svg>
  );
}

// Wordmark used in navs.
export function Wordmark({ size = 22 }: { size?: number }) {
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

// Map legacy emoji (from stored data) to icons where it matters.
export const EMOJI_ICON: Record<string, IconName> = {
  "❤️": "heart",
  "🔥": "flame",
  "😂": "sparkles",
  "✨": "sparkles",
  "💫": "sparkles",
  "🎯": "target",
  "🧠": "brain",
  "💞": "match",
  "🎁": "gift",
  "⚡": "zap",
  "🌅": "sun",
  "🌃": "city",
  "☕": "coffee",
  "🌧️": "rain",
};

export function ReactionIcon({ emoji, size = 14 }: { emoji: string; size?: number }) {
  const known = EMOJI_ICON[emoji];
  if (known) return <Icon name={known} size={size} />;
  return <span style={{ fontSize: size }}>{emoji}</span>;
}
