#!/usr/bin/env bash
# xquest: the beta (dev.liftboard.xquest.dev) runs on a copy of the live data, refreshed every hour
# by liftboard-beta-sync.timer. Whatever is done on the beta is replaced at the next copy, except
# the feedback sent from it.
#
# The copy goes in through a blue/green switch of the beta (scripts/xquest-bluegreen.sh with
# XQ_HANDOVER_HOOK): the old beta api saves and stops, this script swaps the data in, and the new
# api loads it. Nobody on the beta sees an error, only a request that waits a second or two.
#
# Not copied, the beta keeps its own: push subscriptions (dropped, so the beta never notifies
# anyone's phone), `secret` (its sign-ins stay its own), vapid.json, audit.log, the AI Coach's
# credentials (coach.json, coach/) and integrations/ (no Strava or webhook calls from the beta).
# The beta's feedback table is kept.
#
# Passkeys made on the live site work on the beta because the beta's .env has
# RP_ID=liftboard.xquest.dev (its ORIGIN stays https://dev.liftboard.xquest.dev).
#
# Skips the switch when neither site's data changed since the last copy. `--force` copies anyway.
# Run as deploy (it uses sudo for the root-owned data files).
set -euo pipefail
LIVE=/home/deploy/openGym
BETA=/home/deploy/liftboard-beta
STAGE=$BETA/.data-sync          # same filesystem as $BETA/data, so the swap is renames
MARK=$BETA/.data-sync.last

fingerprint() {   # what changed: names, sizes and times of the files that matter
  sudo find "$1" -path "$1/.writer.lock" -prune -o -type f \
    ! -name audit.log ! -name '*.bak' ! -name xquest.backup.db ! -name '.sync.db' \
    -printf '%P %s %T@\n' | sort | sha256sum | cut -c1-16
}

if [ "${1:-}" = swap ]; then
  # The handover hook: the old beta api has saved and let go; the new one is paused.
  sudo python3 -I - "$STAGE" "$BETA/data" <<'PY'
import os, shutil, sqlite3, sys
stage, data = sys.argv[1], sys.argv[2]
# Feedback sent from the beta stays.
old = os.path.join(data, 'xquest.db')
if os.path.exists(old):
    try:
        src = sqlite3.connect(old); dst = sqlite3.connect(os.path.join(stage, 'xquest.db'))
        cols = [r[1] for r in src.execute('pragma table_info(feedback)')]
        if cols and [r[1] for r in dst.execute('pragma table_info(feedback)')]:
            rows = src.execute('select %s from feedback' % ','.join(cols)).fetchall()
            dst.execute('delete from feedback')
            dst.executemany('insert into feedback(%s) values(%s)' % (','.join(cols), ','.join('?' * len(cols))), rows)
            dst.commit()
            print('   beta feedback kept:', len(rows))
        src.close(); dst.close()
    except Exception as e:
        print('   !! beta feedback not carried over:', e)
# Out with what the copy replaces (and the old database's journal), in with the copy.
for n in os.listdir(data):
    if n.startswith('state-') or n in ('db.json', 'db.json.bak', 'org.json', 'org.json.bak',
                                       'xquest.db', 'xquest.db-wal', 'xquest.db-shm',
                                       'share', 'shared', 'uploads'):
        p = os.path.join(data, n)
        shutil.rmtree(p) if os.path.isdir(p) and not os.path.islink(p) else os.unlink(p)
for n in os.listdir(stage):
    os.rename(os.path.join(stage, n), os.path.join(data, n))
for n in ('db.json', 'org.json'):
    if os.path.exists(os.path.join(data, n)):
        shutil.copy2(os.path.join(data, n), os.path.join(data, n + '.bak'))
print('   swapped in:', ' '.join(sorted(os.listdir(data))))
PY
  exit 0
fi

# The beta deploy (xquest-beta-deploy.sh) takes the same lock: no copy while it moves the checkout.
exec 9>>"$BETA/.xq-deploy.lock"
flock -w 1800 9 || { echo "a beta deploy is still running"; exit 1; }

now="$(fingerprint "$LIVE/data") $(fingerprint "$BETA/data")"
if [ "${1:-}" != --force ] && [ "$(cat "$MARK" 2>/dev/null)" = "$now" ]; then
  echo "== no change on either site since the last copy"; exit 0
fi

echo "== copying the live data"
sudo rm -rf "$STAGE"; sudo install -d -m 700 -o root -g root "$STAGE"
# The database through the live api (VACUUM INTO: a consistent copy while it keeps serving).
docker exec -i "$("$LIVE/scripts/xquest-api.sh")" node -e "
  const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs');
  try{fs.unlinkSync('/data/.sync.db')}catch{}
  new DatabaseSync('/data/xquest.db').exec(\"VACUUM INTO '/data/.sync.db'\");
  fs.chmodSync('/data/.sync.db',0o600)"
sudo mv "$LIVE/data/.sync.db" "$STAGE/xquest.db"
sudo bash -c 'cd "$1" && for n in db.json org.json share shared uploads state-*.json; do [ -e "$n" ] && cp -a "$n" "$2/"; done; true' _ "$LIVE/data" "$STAGE"
# No push subscriptions on the beta.
sudo python3 -I - "$STAGE/db.json" <<'PY'
import json, os, sys
p = sys.argv[1]
d = json.load(open(p))
n = len(d.get('subs') or [])
d['subs'] = []
t = p + '.tmp'
with open(t, 'w') as f: json.dump(d, f)
os.chmod(t, 0o600); os.rename(t, p)
print('   users %d, passkeys %d, push subscriptions dropped %d' % (len(d.get('users') or []), len(d.get('creds') or []), n))
PY

echo "== switching the beta onto it"
ok=1
# bluegreen runs the hook as one program: give it a wrapper without arguments.
HOOK=$(mktemp); printf '#!/bin/sh\nexec "%s" swap\n' "$BETA/scripts/xquest-beta-sync.sh" > "$HOOK"; chmod 755 "$HOOK"
XQ_HANDOVER_HOOK=$HOOK "$BETA/scripts/xquest-bluegreen.sh" beta || ok=0
rm -f "$HOOK"; sudo rm -rf "$STAGE"
[ "$ok" = 1 ] || { echo "!! the switch failed; the beta keeps its data"; exit 1; }
echo "$(fingerprint "$LIVE/data") $(fingerprint "$BETA/data")" > "$MARK"
echo "== done"
