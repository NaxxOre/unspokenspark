#!/usr/bin/env bash
# End-to-end verification of unspokenspark on the deployed site:
#  1. real device-link: /api/auth/link -> synthetic Telegram /start bind_<code> -> poll claims
#  2. username whitelist: room reserved for @astro_505 rejects another account with 403 reserved-for-other
#  3. creator sees the room; invite link + bot join deep link exist
set -uo pipefail
BASE="https://unspokenspark-njb8.zai-ai.site"

echo "== 1. create link request (browser side) =="
LINK=$(curl -s -X POST "$BASE/api/auth/link" -c /tmp/ck_a.txt)
CODE=$(echo "$LINK" | python3 -c "import json,sys; print(json.load(sys.stdin)['code'])")
TGLINK=$(echo "$LINK" | python3 -c "import json,sys; print(json.load(sys.stdin)['tgLink'])")
echo "code=$CODE"
echo "tgLink=$TGLINK"

echo "== 2. synthetic Telegram /start bind_<code> (what the real bot receives) =="
curl -s -X POST "$BASE/api/telegram/webhook" -H "Content-Type: application/json" -d "{
  \"update_id\": 777001,
  \"message\": {\"chat\": {\"id\": 990001, \"type\": \"private\"},
    \"from\": {\"id\": 990001, \"username\": \"webhook_selftest\", \"first_name\": \"Webhook\", \"last_name\": \"Selftest\"},
    \"text\": \"/start bind_$CODE\"}
}" | head -c 120; echo

echo "== 3. browser polls the bind code -> should mint a session =="
POLL=$(curl -s -b /tmp/ck_a.txt -c /tmp/ck_a.txt "$BASE/api/auth/poll?bind=$CODE")
echo "$POLL" | head -c 200; echo
ME=$(curl -s -b /tmp/ck_a.txt "$BASE/api/auth/me")
echo "me: $ME" | head -c 200; echo

echo "== 4. creator (selftest user) creates a room reserved for @astro_505 =="
ROOM=$(curl -s -b /tmp/ck_a.txt -X POST "$BASE/api/rooms" -H "Content-Type: application/json" -d '{
  "inviteeHandle": "astro_505", "inviteeName": "astro_505",
  "wildcards": [{"prompt": "What song lives in your head right now?", "options": ["a ballad", "hyperpop", "silence"], "mode": "chips"},
                {"prompt": "Describe your dream Sunday in one line.", "options": [], "mode": "text"}]
}')
echo "$ROOM" | head -c 200; echo
RCODE=$(echo "$ROOM" | python3 -c "import json,sys; print(json.load(sys.stdin).get('code',''))")

echo "== 5. second account (wrong username) opens the room -> 403 reserved =="
LINK2=$(curl -s -X POST "$BASE/api/auth/link")
CODE2=$(echo "$LINK2" | python3 -c "import json,sys; print(json.load(sys.stdin)['code'])")
curl -s -X POST "$BASE/api/telegram/webhook" -H "Content-Type: application/json" -d "{
  \"update_id\": 777002,
  \"message\": {\"chat\": {\"id\": 990002, \"type\": \"private\"},
    \"from\": {\"id\": 990002, \"username\": \"not_the_one\", \"first_name\": \"Wrong\"},
    \"text\": \"/start bind_$CODE2\"}
}" | head -c 60; echo
curl -s -b /tmp/ck_b.txt -c /tmp/ck_b.txt "$BASE/api/auth/poll?bind=$CODE2" > /dev/null
HTTP=$(curl -s -o /tmp/blocked.json -w "%{http_code}" -b /tmp/ck_b.txt "$BASE/api/rooms/$RCODE")
echo "GET room as wrong user -> HTTP $HTTP  body: $(head -c 120 /tmp/blocked.json)"

echo "== 6. creator opens own room -> 200 waiting =="
HTTPC=$(curl -s -o /tmp/creator.json -w "%{http_code}" -b /tmp/ck_a.txt "$BASE/api/rooms/$RCODE")
python3 - <<EOF
import json
d = json.load(open('/tmp/creator.json'))
print("HTTP $HTTPC; status:", d['room']['status'], "| reserved for:", '@'+d['room']['inviteeHandle'],
      "| cards:", len(d['cards']), "| wildcards in deck:", sum(1 for c in d['cards'] if c['custom']))
EOF
echo "DONE"
