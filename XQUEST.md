# xquest: this copy of openGym

This is the `xquest` branch of [openGym](https://github.com/DuarteSantos8/openGym) as run at
**https://fit.xquest.dev**. `main` stays exactly upstream; everything added is on `xquest`, kept
in new files where possible, and every line changed in an upstream file carries an `xquest` comment
so a merge conflict is easy to place.

## What it adds: Diet (food, water, supplements)

- **The Diet tab** (between Start and Stats) and a **Diet card on Home**: kcal and macros against
  daily targets, water with one-tap +250/+500/+750 ml, a supplement checklist (creatine to start
  with), the last 7 days, daily targets.
- **Storage**: `data/nutrition/<profile id>.json`, one file per profile, beside the synced profile
  (not inside it, so openGym's sync rules stay untouched). Backed up with the rest of `data/`.
  Deleted with the profile.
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

## Licence

openGym is AGPL-3.0-or-later, and so are these changes. Anyone who uses this instance over the
network is entitled to its source, this branch included.
