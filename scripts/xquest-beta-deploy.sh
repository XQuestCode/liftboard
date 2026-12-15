#!/usr/bin/env bash
# xquest: the beta, https://dev.liftboard.xquest.dev, from the `beta` branch.
#
# A push to `beta` makes GitHub Actions call the VPS deploy key with "beta"; xquest-deploy.sh hands
# that to this script. It runs in its own checkout (~/liftboard-beta), with its own .env, ./data,
# images (docker-compose.beta.yml) and compose project (liftboard-beta) on 127.0.0.1:8090, so
# nothing it does reaches the live site. Health check fails: back to the commit that was running.
set -euo pipefail
B=/home/deploy/liftboard-beta
cd "$B"
exec 9>.xq-deploy.lock
flock -w 1800 9

dc() { docker compose -p liftboard-beta -f docker-compose.yml -f docker-compose.override.yml -f docker-compose.beta.yml "$@"; }
up() {
  dc build
  dc up -d --force-recreate
  for i in $(seq 1 20); do sleep 3; curl -fsS http://127.0.0.1:8090/api/health >/dev/null 2>&1 && return 0; done
  return 1
}

git fetch -q origin beta
want=$(git rev-parse origin/beta)
prev=$(git rev-parse HEAD)
if [ "$want" = "$(cat .xq-deployed 2>/dev/null || true)" ] && [ "$prev" = "$want" ]; then
  echo "== beta already running ${want:0:8}"; exit 0
fi
echo "== beta ${prev:0:8} -> ${want:0:8}"
git reset -q --hard "$want"
# No downtime (scripts/xquest-bluegreen.sh, from the beta's own checkout): the next copy starts beside
# the running one and takes over. If it cannot, the running copy never stopped, so going back is
# only the checkout. A commit from before that script deploys the old way.
if [ -x scripts/xquest-bluegreen.sh ]; then
  if scripts/xquest-bluegreen.sh beta; then echo "$want" > .xq-deployed; echo "== live: https://dev.liftboard.xquest.dev"; exit 0; fi
  echo "!! beta deploy failed: ${prev:0:8} keeps running"
  git reset -q --hard "$prev"
  exit 1
fi
if up; then echo "$want" > .xq-deployed; echo "== live: https://dev.liftboard.xquest.dev"; exit 0; fi
echo "!! beta deploy failed: going back to ${prev:0:8}"
git reset -q --hard "$prev"
up && echo "$prev" > .xq-deployed
exit 1
