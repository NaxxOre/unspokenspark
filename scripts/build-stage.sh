#!/usr/bin/env bash
# Rebuild the ZCode Sites stage for unspokenspark from scratch.
# - production build (standalone)
# - flatten every symlink (the deploy packager mangles them)
# - fresh schema-only seed db
# - start.sh from the master template
set -euo pipefail
cd "$(dirname "$0")/.."

echo "[1/6] production build"
npx next build >/dev/null

echo "[2/6] fresh stage dir"
rm -rf .zcode-site/stage
mkdir -p .zcode-site/stage

echo "[3/6] copy standalone output (dereferenced)"
cp -rL .next/standalone/. .zcode-site/stage/
cp -rL .next/static .zcode-site/stage/.next/static
cp -rL public .zcode-site/stage/public
# never ship local env files
rm -f .zcode-site/stage/.env .zcode-site/stage/.env.local .zcode-site/stage/.env.production

echo "[4/6] flatten remaining symlinks"
while IFS= read -r -d '' l; do
  target="$(readlink "$l")"
  rm "$l"
  cp -rL "$target" "$l" 2>/dev/null || cp -rL "${target%/}" "$l"
done < <(find .zcode-site/stage -type l -print0)
[ "$(find .zcode-site/stage -type l | wc -l)" = "0" ] || { echo "symlinks remain!"; exit 1; }

echo "[5/7] fresh seed db + bot token + start.sh"
rm -f /tmp/seed-spark.db
DATABASE_URL="file:/tmp/seed-spark.db" npx prisma db push --skip-generate >/dev/null
# the deployer never packages env files — ship the bot token inside the seed
# db's Setting table instead (the app's designed runtime store)
if [ -f .deploy-secret ]; then
  # shellcheck disable=SC1091
  set -a; . ./.deploy-secret; set +a
fi
DATABASE_URL="file:/tmp/seed-spark.db" node scripts/seed-bot-setting.mjs
mkdir -p .zcode-site/stage/seed
cp /tmp/seed-spark.db .zcode-site/stage/seed/spark.db
cp scripts/start.sh.master .zcode-site/stage/start.sh
chmod +x .zcode-site/stage/start.sh

echo "[6/7] done — $(find .zcode-site/stage -type f | wc -l) files, $(find .zcode-site/stage -type l | wc -l) symlinks"
