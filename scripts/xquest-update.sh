#!/usr/bin/env bash
# xquest: bring in a new openGym release, check it, rebuild and restart.
#
#   scripts/xquest-update.sh            merge upstream main
#   scripts/xquest-update.sh v1.4.7     merge a release tag
#   scripts/xquest-update.sh --rebuild  only rebuild and restart this branch
#
# Stops before touching the running app if the merge has conflicts or a test fails. Data in
# ./data (profiles, and ./data/nutrition) is never touched; a backup is taken first anyway.
set -euo pipefail
cd "$(dirname "$0")/.."

ref="${1:-upstream/main}"
if [ "$ref" != "--rebuild" ]; then
  [ "$(git rev-parse --abbrev-ref HEAD)" = "xquest" ] || { echo "not on the xquest branch"; exit 1; }
  git diff --quiet && git diff --cached --quiet || { echo "uncommitted changes: commit or stash them first"; exit 1; }
  git fetch upstream --tags
  git branch -f main upstream/main
  echo "== merging $ref into xquest"
  # xquest: upstream paths Liftboard does not ship (scripts/xquest-removed.txt) are taken out again
  # after the merge; a conflict that sits only in them settles itself.
  removed() {
    grep -v '^#' scripts/xquest-removed.txt | grep . | while read -r p; do
      git ls-files -- "$p"
    done
    git ls-files -- .github/workflows | grep -vx .github/workflows/xquest-deploy.yml
  }
  if ! git merge --no-edit "$ref"; then
    removed | sort -u | xargs -r git rm -q -f --ignore-unmatch --
    if [ -n "$(git diff --name-only --diff-filter=U)" ]; then
      echo "!! merge conflicts: resolve them (the xquest parts are marked 'xquest'), commit, then run with --rebuild"
      exit 2
    fi
    git commit --no-edit -q
  fi
  if [ -n "$(removed)" ]; then
    removed | sort -u | xargs -r git rm -q --
    git commit -q -m "Take out upstream paths Liftboard does not ship (scripts/xquest-removed.txt)"
  fi
  echo "== tests"
  (cd api && npm ci --silent && npm test >/dev/null) || { echo "!! api tests fail"; exit 3; }
  (cd mcp && npm ci --silent && npm test >/dev/null) || { echo "!! mcp tests fail"; exit 3; }
  if ! (cd frontend && npm ci --silent --no-audit --no-fund && npx vitest run > ../.xq-fe-test.log 2>&1); then
    grep -E "^ FAIL " .xq-fe-test.log | sort -u | head -20
    # Upstream has date-bound tests (the December themes fail every December on main too), so a
    # failure here is shown and can be passed on purpose: XQ_IGNORE_FE=1 scripts/xquest-update.sh
    [ "${XQ_IGNORE_FE:-}" = 1 ] || { echo "!! frontend tests fail (see above; .xq-fe-test.log). Check them against upstream main, then rerun with XQ_IGNORE_FE=1 to go on"; exit 3; }
    echo "== frontend failures passed on purpose (XQ_IGNORE_FE=1)"
  fi
fi

echo "== backup of ./data"
# xquest.db (friends, diet) copied consistently first, whatever the api is writing meanwhile.
docker exec -i "$(scripts/xquest-api.sh)" node -e "const {DatabaseSync}=require('node:sqlite');const fs=require('node:fs');try{fs.unlinkSync('/data/xquest.backup.db')}catch{};if(fs.existsSync('/data/xquest.db')){new DatabaseSync('/data/xquest.db').exec(\"VACUUM INTO '/data/xquest.backup.db'\");fs.chmodSync('/data/xquest.backup.db',0o600)}" 2>/dev/null || echo "   (api not running: the database file is copied as it is)"
mkdir -p ../backups
out="../backups/opengym-data-$(date +%Y%m%d-%H%M%S).tgz"
sudo tar czf "$out" data && sudo chown "$(id -u):$(id -g)" "$out" && chmod 600 "$out"
if [ -x scripts/xquest-bluegreen.sh ]; then
  # No downtime: the next copy starts beside the running one and takes over. If it cannot, the
  # running copy keeps serving and this exits non-zero.
  scripts/xquest-bluegreen.sh live
else
  echo "== build"
  docker compose build
  echo "== restart"
  docker compose up -d --force-recreate
  sleep 8
  docker compose ps
  curl -fsS http://127.0.0.1:8080/api/health && echo
fi
git rev-parse HEAD > .xq-deployed
# A merge done here goes to GitHub too, so GitHub stays the copy to work from. The deploy that
# push starts sees this commit is already running and does nothing.
if [ "$ref" != "--rebuild" ] && git remote get-url origin >/dev/null 2>&1; then
  git push -q origin xquest && echo "== pushed to GitHub"
fi
