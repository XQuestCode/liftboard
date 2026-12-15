#!/usr/bin/env bash
# xquest: the name of the api container serving this checkout, for `docker exec` (the Discord bot's
# stats, the database copy before a deploy, recover.js). With blue and green copies
# (scripts/xquest-bluegreen.sh) it is the one .xq-color names; before them, the single project's.
#   docker exec -it "$(scripts/xquest-api.sh)" node recover.js "Your name"
set -euo pipefail
cd "$(dirname "$0")/.."
color=$(cat .xq-color 2>/dev/null || true)
names=$(docker ps --filter label=com.docker.compose.service=api --filter "label=com.docker.compose.project.working_dir=$PWD" --format '{{.Names}}')
if [ -n "$color" ]; then n=$(grep -- "-$color-api-1\$" <<<"$names" | head -1 || true); else n=$(head -1 <<<"$names"); fi
[ -n "$n" ] || { echo "no running api container for $PWD" >&2; exit 1; }
echo "$n"
