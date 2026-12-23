# unspokenspark

A cozy, cartoon-warm, card-based anonymous 1v1 chat. Create a room → send the
link to exactly one person → answer a vibe deck together → chat, play inline
games, and unlock the memory capsule.

Hard rules: every user binds a real Telegram account, and every room is a
2-person whitelist. No third seat, ever.

## Run locally

```bash
npm install
cp .env.example .env      # SQLite defaults work out of the box
npx prisma db push        # create dev.db
npm run dev
```

Open the app → Connect Telegram → paste a bot token from @BotFather (or set
`TELEGRAM_BOT_TOKEN` in `.env`).

## Deploy on Vercel (no VPS needed)

The app is serverless-ready: realtime is database-backed polling (no
in-memory state), presence/typing/claim tokens all live in the database, and
the Telegram bot receives updates via webhook (registered automatically when
you save the token on the deployed site).

1. Push this repo to GitHub.
2. Create a free Postgres database — [Neon](https://neon.tech) or
   **Vercel → Storage → Postgres** (one click, sets `DATABASE_URL` for you).
3. Import the repo on [vercel.com/new](https://vercel.com/new). Add env vars:
   - `DATABASE_URL` — the Postgres connection string (with `?sslmode=require`)
   - `TELEGRAM_WEBHOOK_SECRET` — optional but recommended, any long random string
4. Deploy. The build auto-switches Prisma to Postgres and creates the tables
   (`scripts/vercel-prebuild.mjs` runs before every build).
5. Open your deployed site → Connect Telegram → paste the bot token. On a
   Vercel URL this also registers the Telegram webhook automatically — the
   bot goes live instantly.

## Custom domain

1. Vercel project → **Settings → Domains** → add your domain (e.g. `app.yourdomain.com`).
2. At your registrar, add the DNS records Vercel shows you:
   - subdomain (`app.`): a **CNAME** record → `cname.vercel-dns.com`
   - apex (`yourdomain.com`): either an **A** record → `76.76.21.21`, or let
     Vercel manage the zone's nameservers.
3. Wait for DNS (usually minutes), Vercel issues HTTPS automatically.
4. Re-save the bot token on the new domain once — the webhook + deep links
   then point at the real domain.

## Architecture notes

- Realtime: the room client polls `GET /api/rooms/[code]` (2.5s visible,
  10s background). Each poll doubles as the presence heartbeat, so messages,
  reactions, presence, typing hearts and game states all ride one request.
- Prisma provider is swapped at build time by `scripts/vercel-prebuild.mjs`
  (SQLite locally, Postgres when `DATABASE_URL` is a `postgres:` URL).
- Telegram receive paths: long-polling on long-running hosts, webhook on
  serverless (`/api/telegram/webhook`).
