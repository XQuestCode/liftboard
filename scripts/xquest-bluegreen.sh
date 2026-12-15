#!/usr/bin/env bash
# xquest: a deploy with no downtime. Runs in a checkout already moved to the commit to deploy
# (xquest-beta-deploy.sh does that for the beta) and exits non-zero if it could not switch, with
# the version that was running still serving.
#
# Two copies of the stack, "blue" and "green", each its own compose project on its own port,
# sharing the checkout's ./data. The host nginx sends visitors to whichever is named in its
# upstream file. A deploy:
#   1. builds the images while the running copy keeps serving;
#   2. starts the other copy. Its api takes the port and waits on standby (api/boot.js), because
#      the running api holds the data directory (api/writer-lock.js);
#   3. checks the new copy answers (pages, connector, api on standby), then points nginx at it
#      (a reload: no connection is dropped). Requests now reach the new api and are held there;
#   4. stops the old api: it finishes what it is doing, saves, and lets go of the data directory.
#      The new api takes it within ~50 ms, loads, and answers what it held;
#   5. checks the new api is live, then stops the rest of the old copy. Its containers are kept
#      (stopped), so the next failed deploy can start them again as they were.
# If the new api does not come up live in step 5, the old api is started again, nginx goes back
# to the old copy, and the new one is stopped: the only case with a few seconds' gap.
#
# The first run in a checkout still on one plain compose project ("legacy", from before this
# script) moves it to green the same way: that api takes no lock, so the script holds one for it
# until it has stopped and saved.
#
# Usage: scripts/xquest-bluegreen.sh beta|live
set -euo pipefail
site=${1:?usage: xquest-bluegreen.sh beta|live}
case $site in
  beta)
    DIR=/home/deploy/liftboard-beta; BASE=liftboard-beta
    FILES=(-f docker-compose.yml -f docker-compose.override.yml -f docker-compose.beta.yml)
    PORT_blue=8090; PORT_green=8091; UPSTREAM=/etc/nginx/liftboard/beta-upstream.conf ;;
  live)
    DIR=/home/deploy/openGym; BASE=opengym
    FILES=(-f docker-compose.yml -f docker-compose.override.yml)
    PORT_blue=8080; PORT_green=8081; UPSTREAM=/etc/nginx/liftboard/live-upstream.conf ;;
  *) echo "!! unknown site $site"; exit 2 ;;
esac
cd "$DIR"
# One deploy (or beta data copy, scripts/xquest-beta-sync.sh) at a time per checkout.
exec 7<"$DIR"
flock -w 900 7 || { echo "!! [$site] another deploy is still running"; exit 1; }

say() { echo "== [$site] $*"; }
port() { local v="PORT_$1"; echo "${!v}"; }
other() { [ "$1" = blue ] && echo green || echo blue; }
dc() { local c=$1; shift; WEB_PORT="127.0.0.1:$(port "$c")" docker compose -p "$BASE-$c" "${FILES[@]}" "$@"; }
legacy() { docker compose -p "$BASE" "${FILES[@]}" "$@"; }
state() { curl -fsS -m 2 "http://127.0.0.1:$1/api/boot-state" 2>/dev/null | sed -n 's/.*"state":"\([a-z]*\)".*/\1/p'; }
# wait_for <port> <state...> <seconds>
wait_for() {
  local p=$1 secs=${*: -1} want=("${@:2:$#-2}") i s
  for ((i = 0; i < secs * 5; i++)); do
    s=$(state "$p")
    for w in "${want[@]}"; do [ "$s" = "$w" ] && return 0; done
    sleep 0.2
  done
  return 1
}
point_nginx() {
  printf 'server 127.0.0.1:%s;\n' "$1" > "$UPSTREAM.tmp" && mv "$UPSTREAM.tmp" "$UPSTREAM"
  sudo nginx -t -q && sudo systemctl reload nginx
}

cur=$(cat .xq-color 2>/dev/null || true)
if [ -z "$cur" ]; then cur=legacy; next=green; else next=$(other "$cur"); fi
NP=$(port "$next")
say "running: $cur, deploying to: $next (127.0.0.1:$NP)"

say "build"
dc "$next" build

LOCK=data/.writer.lock
HB=
release_for_legacy() {   # the single project's api has stopped and saved: the next api may load
  [ -n "$HB" ] && { kill "$HB" 2>/dev/null || true; HB=; }
  grep -q '^single project' "$LOCK" 2>/dev/null && rm -f "$LOCK"
  return 0
}
if [ "$cur" = legacy ]; then
  # Its api takes no lock, so this script holds one for it (and keeps it fresh) until it has
  # stopped: the next api waits on standby exactly as it would behind a blue or green one.
  [ -e "$LOCK" ] && { echo "!! [$site] $LOCK exists, but no copy is recorded as running: look first"; exit 1; }
  say "one-time move off the single project: holding the data directory for its api"
  printf 'single project %s, held by xquest-bluegreen.sh\n' "$BASE" > "$LOCK"
  ( while sleep 1; do touch -c "$LOCK"; done ) & HB=$!
  trap 'release_for_legacy' EXIT
fi

say "start $next"
dc "$next" up -d --force-recreate --remove-orphans

back_out() {   # before the switch: the running copy never stopped serving
  echo "!! [$site] $*: $next is stopped, $cur keeps serving"
  dc "$next" stop -t 10 || true
  exit 1
}

wait_for "$NP" standby live 90 || back_out "the new api did not start"
for i in $(seq 1 60); do curl -fsS -m 2 -o /dev/null "http://127.0.0.1:$NP/" && break; sleep 0.5; done
curl -fsS -m 2 -o /dev/null "http://127.0.0.1:$NP/" || back_out "the new web does not answer"
if docker compose -p "$BASE-$next" "${FILES[@]}" ps --services 2>/dev/null | grep -qx mcp; then
  for i in $(seq 1 60); do curl -fsS -m 2 -o /dev/null "http://127.0.0.1:$NP/mcp/health" && break; sleep 0.5; done
  curl -fsS -m 2 -o /dev/null "http://127.0.0.1:$NP/mcp/health" || back_out "the new connector does not answer"
fi

say "switch nginx to $next"
point_nginx "$NP" || back_out "nginx did not take the new upstream"
sleep 1   # nginx's old workers finish the requests they had

say "hand over: stopping the $cur api"
# XQ_HANDOVER_HOOK (the beta's hourly data copy): a program run after the old api has saved and
# let go, before the new api loads. The new api is paused meanwhile, so it cannot take the data
# directory early; requests wait in its connection queue and are answered once it loads.
HOOK=${XQ_HANDOVER_HOOK:-}
if [ -n "$HOOK" ]; then docker pause "$BASE-$next-api-1" >/dev/null; fi
if [ "$cur" = legacy ]; then docker stop -t 20 "$BASE-api-1" >/dev/null; release_for_legacy
else docker stop -t 20 "$BASE-$cur-api-1" >/dev/null; fi
if [ -n "$HOOK" ]; then
  say "handover hook: $HOOK"
  "$HOOK" || echo "!! [$site] the handover hook failed (the new api loads what is there)"
  docker unpause "$BASE-$next-api-1" >/dev/null
fi

if ! wait_for "$NP" live 60 || ! curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$NP/api/health"; then
  echo "!! [$site] the new api did not come up live: going back to $cur"
  docker stop -t 10 "$BASE-$next-api-1" >/dev/null || true
  if [ "$cur" = legacy ]; then
    legacy start api
    point_nginx "$(port blue)" || true   # the single project served on the blue port
  else
    docker start "$BASE-$cur-api-1" >/dev/null
    wait_for "$(port "$cur")" live 60 || echo "!! [$site] the old api is not live either"
    point_nginx "$(port "$cur")" || true
  fi
  dc "$next" stop -t 10 || true
  exit 1
fi

say "$next is live; stopping $cur"
if [ "$cur" = legacy ]; then legacy down --remove-orphans
else dc "$cur" stop -t 20; fi
echo "$next" > .xq-color
say "done"
