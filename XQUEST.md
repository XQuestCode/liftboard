# Liftboard (xquest): this copy of openGym

This is the `xquest` branch of [openGym](https://github.com/DuarteSantos8/openGym) as run at
**https://liftboard.xquest.dev** under the name **Liftboard** (fit.xquest.dev and gym.xquest.dev
forward there). `main` stays exactly upstream; everything added is on `xquest`, kept
in new files where possible, and every line changed in an upstream file carries an `xquest` comment
so a merge conflict is easy to place.

## The Liftboard brand

- **Name**: `lib/brand.js`. Upstream's copy says "openGym" in hundreds of strings and 18 languages;
  `t()` (lib/i18n-core.js) swaps the word at run time once `main.jsx` calls `_setBrand`, so the
  strings stay upstream's and merges stay clean. Tests run without the swap. The service worker
  does the same for push notifications; `RP_NAME=Liftboard` (.env) names the passkeys and the
  OAuth resource, `APP_TITLE` (compose override) the Claude connector.
- **Logo**: a barbell over a three-step podium (`components/BrandLogo.jsx`, the same shapes in
  `lib/card-draw.js` for share pictures and in the `index.html` loading animation). Icons in
  `frontend/public/` (icon-180, icon-512, badge-96). The native app-icon variants
  (`public/app-icons/`) are upstream's generated set and stay as they are.
- **The board first**: Home opens with this week's board (you and your friends), then Diet.
- **Kept on purpose**: "built on openGym" and the AGPL line in Settings → About, the exercise media
  notice word for word (the media is licensed for non-commercial forks of openGym only; a paid
  Liftboard would need its own licence from gymvisual.com), and openGym's data formats (backups,
  CSV, FIT files) so they still import elsewhere.

## What it adds: Diet (food, water, supplements)

- **The Diet tab** (between Start and Stats) and a **Diet card on Home**: kcal and macros against
  daily targets, water with one-tap +250/+500/+750 ml, a supplement checklist (creatine to start
  with), the last 7 days, daily targets.
- **Storage**: the `nutrition` table of `data/xquest.db` (see Database), beside the synced profile
  (not inside it, so openGym's sync rules stay untouched). Deleted with the profile. The old
  `data/nutrition/*.json` files are imported once and the folder renamed `nutrition.imported`.
- **API**: `GET/POST /api/nutrition` (the app) and `GET/POST /api/token/nutrition` (scoped tokens).
- **Token category "Nutrition"** (See / Change directly) in API tokens and on the Claude sign-in screen.
- **MCP tools** for Claude: `get_nutrition`, `log_food`, `update_food`, `log_water`,
  `log_supplement`, `delete_nutrition_entry`, `set_nutrition_targets`, `save_supplement`,
  `remove_supplement`.

| Where | Files |
|---|---|
| api | `api/nutrition/` (core.js, store.js, routes.js), `api/test/nutrition.test.js`, `api/test/server-nutrition.test.js` |
| app | `frontend/src/views/Nutrition.jsx`, `views/nutrition.css`, `components/NutritionHomeCard.jsx`, `lib/nutrition.js` |
| mcp | `mcp/src/nutrition-tools.js` |
| hooks in upstream files | `api/server.js`, `api/tokens.js`, `api/Dockerfile`, `api/openapi.yaml`, `frontend/src/App.jsx`, `components/TabBar.jsx`, `views/Home.jsx`, `lib/api-tokens.js`, `mcp/src/server.js`, and the tests that count tabs and token categories |

## What it adds: Friends (see each other's lifts)

- Anyone can make a profile on fit.xquest.dev (open sign-up; passkey or, with `PASSWORD_LOGIN=1`,
  name and password). Each profile is private until its owner adds friends.
- **Friend codes**: every profile has one (`FR-XXXX-XXXX`) and a link
  (`https://fit.xquest.dev/#/friends?add=…`). Typing a code sends a request; the other person
  accepts or declines. Asking back someone who asked is a yes. A new code can be made any time.
  Wrong codes are throttled like trainer codes (per address and per account).
- **What a friend sees** is decided by each side, per friend: key numbers and workouts to start
  with; plans, body weight and measurements only when switched on. Notes, photos and the diet are
  never shared. The friend page is openGym's own trainer view (`TrainerMember`) in read-only form,
  on the server's trainer projection, so nothing outside the switched-on categories leaves.
- **The Friends page** (`/friends`, the Friends card on Home): requests, this week's board
  (sessions this week), friends with last workout, streak and PRs, your code.
- **API**: `/api/friends` (+ `/add`, `/answer`, `/remove`, `/share`, `/code`, `/view`),
  `/api/token/friends` and `/api/token/friends/view` (token category "Friends", See).
- **MCP tools** for Claude (read only): `list_friends`, `get_friend`.

| Where | Files |
|---|---|
| api | `api/friends/` (store.js, routes.js), `api/test/server-friends.test.js` |
| app | `frontend/src/views/Friends.jsx`, `views/friends.css`, `components/FriendsHomeCard.jsx`, `lib/friends.js` |
| mcp | `mcp/src/friends-tools.js` |
| hooks in upstream files | the same as Diet, plus `components/TrainerMember.jsx` (a `sub` prop), `lib/sharing-api.js` (the "Friends" label), `views/ApiTokens.jsx` (two icons) |

## Database

`data/xquest.db`, SQLite through Node's built-in `node:sqlite` (no extra container or package),
opened by `api/xquest/db.js` with numbered migrations on `PRAGMA user_version`. It holds only this
fork's data (`nutrition`, `friend_codes`, `friendships`, `friend_shares`); upstream openGym keeps
its own JSON files (`db.json`, `state-<id>.json`), so upstream merges stay clean. The backup in
`scripts/xquest-update.sh` first writes a consistent copy (`VACUUM INTO data/xquest.backup.db`),
then archives `data/`. To look inside: `sudo sqlite3 data/xquest.db` or
`docker compose exec api node -e "…"`.

## Running it

`docker-compose.override.yml` makes compose use images built from this branch
(`xquest/opengym-*:local`) instead of the prebuilt upstream ones.

```bash
scripts/xquest-update.sh            # merge upstream main, test, back up data/, build, restart
scripts/xquest-update.sh v1.4.7     # the same for a release tag
scripts/xquest-update.sh --rebuild  # just rebuild and restart this branch
```

It stops before touching the running app on a merge conflict or a failing API/MCP test. Frontend
failures are listed; upstream has date-bound tests (its December theme tests fail on `main` too),
so after checking them `XQ_IGNORE_FE=1 scripts/xquest-update.sh` goes on.

To go back to plain openGym: remove `docker-compose.override.yml`, `git checkout main`,
`docker compose pull && docker compose up -d`. The diet files in `data/nutrition/` stay put.

## Deploying: one push

GitHub (public): `XQuestCode/liftboard`, branch `xquest`. A push there runs
`.github/workflows/xquest-deploy.yml`: API and MCP tests, then an SSH login to the VPS with a key
that can run only `scripts/xquest-deploy.sh` (forced command in `~/.ssh/authorized_keys`).
That script fast-forwards the VPS checkout to `origin/xquest`, backs up `data/`, rebuilds, restarts
and checks `/api/health`. If the health check fails it goes back to the previous commit and
rebuilds that. Secrets: `VPS_HOST`, `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS`. Upstream's own workflows
are disabled in that repo (they publish images and mirror releases), and
`.github/dependabot.yml` is removed here: dependencies arrive with upstream merges.

Upstream releases still come in with `scripts/xquest-update.sh` on the VPS. It pushes the merge to
GitHub when it is done, and the deploy that push starts sees the commit is already live.

## What it leaves out

Liftboard is the web app and its server, deployed by its own workflow. Upstream's native apps
(`frontend/android`, `frontend/ios`, `frontend/garmin`, the Zepp watch app), its website, Helm,
Kubernetes, Cloudflare and fastlane files, its GitLab and GitHub release workflows, and the tests
and scripts that read those are taken out. The list is `scripts/xquest-removed.txt`;
`scripts/xquest-update.sh` removes them again after every upstream merge and settles a merge
conflict that sits only in them. Tests that check a web part against a native file
skip themselves when `frontend/android` is missing (`NO_NATIVE`). The Capacitor code in
`frontend/src` stays: upstream's files import it, and a web build never runs it.

## Community, feedback, search

- **Send feedback** (components/Feedback.jsx, api/xquest/feedback.js): signed-in members send an
  idea, problem or other note; it is stored in `xquest.db` (table `feedback`) and posted to the Team's
  private `#feedback` Discord channel through the webhook in `.env` `FEEDBACK_WEBHOOK_URL`. Settings
  has a Community section, Home a dismissible card (components/CommunityHomeCard.jsx).
- **Search and previews:** the head of `frontend/index.html` (title, description, canonical, Open
  Graph, JSON-LD), `public/og-image.png`, `public/robots.txt`, `public/sitemap.xml`. Add new public
  pages to the sitemap. The JSON-LD block is data, so the CSP and boot tests skip `type=` scripts.

## Backlog

1. **Steps from Apple Health** (first): an iOS Shortcut automation posts today's steps (and
   active kcal, weight, sleep) to a token endpoint, `POST /api/token/health`, scope
   `health:apply`. Steps on the Diet tab and the Home card with a daily goal, a `log_health`
   MCP tool so Claude sees them. Apple has no web API, so the Shortcut is the way in.
2. Reminders through the app's push: water when behind by midday, supplements at their time.
3. Food search (Open Food Facts) in the Log sheet; Claude does the maths already, so this is
   only for logging by hand.
4. Automatic offsite backups of `data/` (WebDAV or the GitHub repo's releases, encrypted).
5. Show the app as "XQuest Fit" (name, icon, manifest) if wanted.
6. Clean up subshare leftovers: the `subshare` / `*.subshare` DNS records and those names on the
   shared `xquest.dev` certificate.

## Licence

openGym is AGPL-3.0-or-later, and so are these changes. Anyone who uses this instance over the
network is entitled to its source, this branch included.

## Landing page, install as an app, staying signed in, AI connection

- **Landing page** (`frontend/src/views/Landing.jsx`, `landing.css`): signed-out visitors at the
  site root see it first; Get started / Sign in go to the usual sign-in screen. Skipped in the
  installed app, on deep links (`#/connect/…` for an assistant's sign-in, invites), after it was
  passed once in the tab, and in the mobile/demo builds and unit tests.
- **Install as an app (PWA)**: `lib/install.js` keeps Chrome's `beforeinstallprompt`;
  `components/InstallHomeCard.jsx` on Home offers Install (Chrome/Edge/Android) or the Safari
  Share → Add to Home Screen steps (iPhone/iPad). Manifest has `id`, 192/512 icons, a maskable
  icon and shortcuts (Start workout, Diet, Friends).
- **Stays signed in**: `SESSION_DAYS=365` in `.env`, and `GET /api/me` (every app start) reissues
  a browser cookie that is past half its life, so only a year without opening the app signs out.
  "Sign out everywhere" still ends every session.
- **AI**: `components/AiHomeCard.jsx` on Home shows the MCP address (`https://liftboard.xquest.dev/mcp`)
  and leads to Coach → Use your subscription (Claude / ChatGPT / Gemini connector with OAuth; each
  user approves what their assistant may see and change). It hides once an assistant has used
  its connection. MCP tool `log_bodyweight` (upstream's since 1.4.7, `mcp/src/bodyweight-tools.js`).
- Landing redesign (2026-12-14): lime / iron / chalk bands, Archivo (self-hosted, OFL, `assets/fonts`),
  an interactive barbell (bumper plates, reps, "Log this set") that moves you up an example board,
  and an assistant chat you drive by tapping messages, which fills the kcal/protein tiles.

## Admin analytics
`#/admin/analytics` (admins only): users, DAU/WAU/MAU, sign-ups, workouts, feature adoption, AI
connectors and requests, weekly retention, devices and installs, CSV export. Counts only, from the
`activity` table in xquest.db (api/analytics/). Opens, installs and AI requests are counted from the
release that added it; sign-ups, workouts and meals have full history.

## Onboarding
A new profile gets a three-step welcome (components/Welcome.jsx) in place of upstream's
"How much app / tour?" card: what Liftboard is for, how much to show (module presets), how to start
(starter plan / own plan / just log). The 1-minute tour is still one tap away. Home then shows one
"Getting started" checklist (components/StartHereCard.jsx: plan, first workout, friend, AI, home
screen; each skippable, Hide for good) and holds back the cards it covers, the Advent card and the
streak question until the first workout.

## Boot screen
index.html's boot mark is HTML boxes plus one SVG, animated as whole elements, so it keeps moving
on phones while the app's scripts start (SVG child shapes animated on the main thread and froze).

## Versioning

Liftboard has its own version in `frontend/liftboard.json` (`__LIFTBOARD_VERSION__` in the app),
shown in Settings → About with the openGym base under it (`__APP_VERSION__`, from
`frontend/package.json`, which stays upstream's so merges do not conflict). Notes go in
`LIFTBOARD-CHANGELOG.md`; releases are tagged `liftboard-vX.Y.Z`. Bump the version with every
deploy people would notice. `frontend/.env.production` points bug reports at XQuestCode/liftboard.

## Discord bot

`discord/` is Liftboard's Discord bot (see its README): it lays out the community server
(`setup.js`), and `bot.js` runs as the `liftboard-discord` systemd service with `/status`, `/app`,
`/changelog`, Team-only `/stats`, `/announce`, `/backup`, role buttons, uptime/disk/backup alerts,
deploy, commit and release feeds, and daily insights. Stats come from the admin analytics through
the api's admin socket (`api/xquest/stats.js`). Server alerts also reach admins' phones as a push
(`api/xquest/notify-admins.js`).
