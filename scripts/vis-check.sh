#!/usr/bin/env bash
# Visual verification v2: mini player fold/unfold in tool row, typing hearts.
set -u
cd /home/z/my-project/unspokenspark/.next/standalone
DATABASE_URL="file:/tmp/vis.db" PORT=3000 HOSTNAME=127.0.0.1 node server.js > /tmp/vis-server.log 2>&1 &
SRV=$!
cleanup() { kill $SRV 2>/dev/null; agent-browser close >/dev/null 2>&1; }
trap cleanup EXIT

for i in $(seq 1 40); do
  curl -s -o /dev/null http://127.0.0.1:3000/ && break
  sleep 0.5
done
echo "server up"

cd /home/z/my-project/unspokenspark
OUT=$(DATABASE_URL="file:/tmp/vis.db" node scripts/seed-visual.mjs 2>&1 | tail -1)
echo "SEED: $OUT"
CODE=$(echo "$OUT" | python3 -c "import sys,json;print(json.load(sys.stdin)['code'])")
SESSA=$(echo "$OUT" | python3 -c "import sys,json;print(json.load(sys.stdin)['sessA'])")

# flip the room into a kitten demo room (kitten = invitee) so bot typing + replies fire
DATABASE_URL="file:/tmp/vis.db" node -e "
const { PrismaClient } = require('@prisma/client');
(async () => {
  const db = new PrismaClient();
  const bot = await db.user.upsert({
    where: { telegramUsername: 'unspokenspark_kitten' },
    create: { telegramUsername: 'unspokenspark_kitten', displayName: 'The Unknown Kitten' },
    update: {},
  });
  await db.room.update({ where: { code: '$CODE' }, data: { demo: true, inviteeId: bot.id } });
  await db.\$disconnect();
})();
"

rm -rf /tmp/vis && mkdir -p /tmp/vis
AB="agent-browser"
$AB set viewport 390 844
$AB open "http://127.0.0.1:3000/" >/dev/null
$AB cookies set spark_session "$SESSA" >/dev/null
$AB open "http://127.0.0.1:3000/r/$CODE" >/dev/null
sleep 4

refs() {
  $AB snapshot -i -c --json 2>/dev/null | python3 -c "
import sys, json
d = json.load(sys.stdin)
refs = (d.get('data') or {}).get('refs') or {}
for r, n in refs.items():
    print(f\"{r}|{n.get('name') or ''}|{n.get('role') or ''}\")"
}

echo "=== shot 01: card open ==="
$AB screenshot /tmp/vis/01-open.png >/dev/null

FOLD=$(refs | grep -iE '^[^|]+\|fold($| )' | head -1 | cut -d'|' -f1)
echo "fold ref: $FOLD"
[ -n "$FOLD" ] && $AB click "$FOLD" >/dev/null
sleep 1.2

echo "=== shot 02: folded (mini bar only) ==="
$AB screenshot /tmp/vis/02-folded.png >/dev/null

UNFOLD=$(refs | grep -i 'unfold the full player' | head -1 | cut -d'|' -f1)
echo "unfold ref: $UNFOLD"
[ -n "$UNFOLD" ] && $AB click "$UNFOLD" >/dev/null
sleep 1.2
echo "=== shot 03: unfolded again ==="
$AB screenshot /tmp/vis/03-unfolded.png >/dev/null

# fold again, then chat → hearts
FOLD2=$(refs | grep -iE '^[^|]+\|fold($| )' | head -1 | cut -d'|' -f1)
[ -n "$FOLD2" ] && $AB click "$FOLD2" >/dev/null
sleep 0.8
INP=$(refs | grep -m1 '|textbox' | cut -d'|' -f1)
echo "textbox ref: $INP"
[ -n "$INP" ] && $AB fill "$INP" "heyyy this room is cute" >/dev/null
SEND=$(refs | grep -iE '^[^|]*\|send($|\|)' | head -1 | cut -d'|' -f1)
echo "send ref: $SEND"
[ -n "$SEND" ] && $AB click "$SEND" >/dev/null
sleep 1.3

echo "=== shot 04: typing hearts ==="
$AB screenshot /tmp/vis/04-hearts.png >/dev/null
sleep 5.5

echo "=== shot 05: kitten replied ==="
$AB screenshot /tmp/vis/05-replied.png >/dev/null

$AB set viewport 360 700
sleep 1.2
echo "=== shot 06: 360px ==="
$AB screenshot /tmp/vis/06-360.png >/dev/null

echo "=== errors ==="
$AB errors 2>&1 | tail -3
echo "DONE"
