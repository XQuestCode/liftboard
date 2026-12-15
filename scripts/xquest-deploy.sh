#!/usr/bin/env bash
# xquest: what a push to GitHub runs on the VPS. GitHub Actions logs in with a key that can run
# nothing but this script (authorized_keys: restrict,command=...), so whatever it is sent, this is
# all it does: fast-forward to origin/xquest, rebuild, restart, check health.
#
# Already running that commit (scripts/xquest-update.sh pushes after it deployed): nothing to do.
# Health check fails: goes back to the commit that was running and rebuilds that.
set -euo pipefail
cd "$(dirname "$0")/.."
# The same key deploys the beta: GitHub sends "beta" for a push to the beta branch
# (scripts/xquest-beta-deploy.sh, its own checkout and containers). Anything else is the live site.
if [ "${SSH_ORIGINAL_COMMAND:-}" = beta ]; then exec scripts/xquest-beta-deploy.sh; fi
exec 9>.xq-deploy.lock
flock -w 1800 9

git fetch -q origin xquest
want=$(git rev-parse origin/xquest)
have=$(cat .xq-deployed 2>/dev/null || true)
if [ "$want" = "$have" ] && [ "$(git rev-parse HEAD)" = "$want" ]; then
  echo "== already running ${want:0:8}"; exit 0
fi
[ "$(git rev-parse --abbrev-ref HEAD)" = "xquest" ] || { echo "!! the VPS checkout is not on xquest"; exit 1; }
git diff --quiet && git diff --cached --quiet || { echo "!! uncommitted changes on the VPS: commit and push them first"; exit 1; }
prev=$(git rev-parse HEAD)
git merge -q --ff-only origin/xquest || { echo "!! the VPS has commits GitHub lacks: push them from the VPS first"; exit 1; }
echo "== ${prev:0:8} -> ${want:0:8}"
git log --oneline "$prev..$want" | head -20

if scripts/xquest-update.sh --rebuild; then
  echo "$want" > .xq-deployed; echo "== live: https://liftboard.xquest.dev"; exit 0
fi
echo "!! deploy failed: going back to ${prev:0:8}"
git reset -q --hard "$prev"
# A failed no-downtime switch leaves the running copy serving: then going back is only the checkout.
up=$(sed -n 's/.*127\.0\.0\.1:\([0-9]*\);.*/\1/p' /etc/nginx/liftboard/live-upstream.conf 2>/dev/null || true)
if [ -n "$up" ] && curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$up/api/health"; then
  echo "== ${prev:0:8} is still serving"; echo "$prev" > .xq-deployed; exit 1
fi
scripts/xquest-update.sh --rebuild && echo "$prev" > .xq-deployed
exit 1
