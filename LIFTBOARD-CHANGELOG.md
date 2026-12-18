# Liftboard changelog

Liftboard has its own version, in `frontend/liftboard.json`, shown in Settings → About.
The openGym release it is built on is shown under it ("Built on openGym v…"). openGym's own
notes are in CHANGELOG.md.

Numbering (semantic versioning):
- **major** (2.0.0): a change people must act on, such as data moved or a feature removed;
- **minor** (1.1.0): something new people can see or use;
- **patch** (1.0.1): fixes and small polish.

Each release is tagged `liftboard-vX.Y.Z` (not `vX.Y.Z`, which are openGym's tags).

## v1.9.1 (2026-12-18), built on openGym 1.4.7

- **iPhone: scrolling mid-workout no longer jitters** (openGym #2127 by @cubetes): the page only
  corrects its position just after the keyboard closes, a field loses focus or you come back to
  the app, not in the middle of your own scroll. The tab bar fix from 1.9.0 stays.
- **Plates** (openGym #2118 by @dagov42): when your plates cannot make the exact weight, the line
  names the exact per-side target and what the plates make, e.g. "25.25 per side (25 with
  plates)", instead of showing the same load for two different targets. Translated.
- Portuguese (Brazil): "{0} wk" reads "{0} sem." again.

## v1.9.0 (2026-12-17), built on openGym 1.4.7

- **Global leaderboard** on the Friends page, for everyone who joins: workouts this week, streak
  in weeks, and strength (best squat + bench + deadlift of the last 120 days over your
  bodyweight). Opt-in, off by default; only your name and those three numbers are shown. Before
  joining you can see where you would stand.
- **Supersets through your AI** (openGym #2084 by George Harris): `log_workout` logs supersets
  and tri-sets with a label per exercise, and `get_workout` shows them.
- **Desktop layout (Beta)** (openGym #2056 by @triplebrocode): a sidebar for wide screens, off by
  default, in Settings → Desktop layout.
- **iPhone:** the tab bar no longer stays stuck mid-screen after the keyboard closes.

## v1.8.0 (2026-12-17), built on openGym 1.4.7

- **Food search and barcodes** (from openNutrition): search 13,500 foods by name, in your
  language, or scan a packet's barcode (Open Food Facts). The food comes with its calories,
  macros and micronutrients for the amount you pick. Your AI can use `search_foods` too.
- **Time between sets:** a dotted line in the workout shows how long passed between two ticked
  sets, and above an exercise how long after the last one it started. Settings → Buttons on the
  workout screen turns it off.
- **Past workouts keep their own clock:** logging yesterday's workout late at night times the
  sets from the start you picked, not from now. Entered too fast, the app offers to spread them
  out. Any set's time can be changed from its menu, and your AI can do it with `edit_set_times`.
- **Smart-scale metrics on a weigh-in** (first version by @xOscarCodes): body fat, muscle mass,
  body water, BMR and more, in your unit, shown in the weigh-in list. Your AI can log them.
- **Records:** an exercise done for the first time no longer earns a PR.
- **Notifications:** the test notification goes only to the device that sent it.
- **Videos:** the setup video and the Liftboard YouTube channel, in Start here, Connect your AI
  and Settings.

## v1.7.1 (2026-12-16), built on openGym 1.4.7

- **No more promotions from openGym's family:** the openNutrition door in the advent calendar
  and the Sister apps section in Integrations are gone.
- **Support Liftboard** in Settings now points to Liftboard's own Buy Me a Coffee and Ko-fi; the
  rating and sponsor rows for openGym's apps are gone.
- **The built-in AI Coach is off** (`COACH_DISABLED`), so it no longer asks to be set up, on the
  admin page or anywhere else. Claude through the connector does that job.

## v1.7.0 (2026-12-15), built on openGym 1.4.7

- **Meals:** the Diet tab groups the day into breakfast, lunch, dinner and snacks, each with
  its own total. **Log a meal** logs several foods at once. An empty meal offers
  **Same as yesterday**.
- **Photos of the plate:** up to six on each meal, from the meal's camera button or while
  logging it. Photos are shrunk and stripped of their metadata on the phone, then kept on the
  server for as long as a meal names them. A meal can be just a photo for now; fill it in later.
- **For your AI:** `log_meal` logs a meal of several foods, `copy_meal` repeats one, and
  `get_meal_photos` shows it the photos so it can log what is on the plate.

## v1.6.0 (2026-12-15), built on openGym 1.4.7

- **Caffeine and micronutrients:** a list of what you track beyond the macros. Caffeine sits
  beside the calories (400 mg a day as a limit); sodium, potassium, calcium, iron, magnesium,
  zinc and vitamins C, D and B12 in a **Micronutrients** card. Each has a unit and a daily goal
  or limit; add your own (fiber, omega-3, ...) or remove any. Foods carry amounts for them.
- **For your AI:** `log_food` and `update_food` take nutrient amounts; `save_nutrient` and
  `remove_nutrient` change the list.
- **Live refresh:** when your AI (or another device, or a friend) changes something, the open app
  reads it again at once (`GET /api/events`, server-sent events).
- **Pull to refresh** at the top of a page.

## v1.5.0 (2026-12-15), built on openGym 1.4.7

- **Friends tab:** Friends has its own tab in the bar, with a dot while a friend request waits.
- **Notifications bell** on Home: friend requests (accept or decline in place), new friends,
  records, who trained today and who leads the week. A push when someone asks to be friends or
  says yes.
- **Build my week:** pick your training days and what each one is (Pull, Push, Legs in any order,
  Upper, Lower, Full body or your own), on Plan and in the starter plan chooser; plus requests to
  copy for your AI.
- **Connect your AI** explains how it works: you talk to Claude, ChatGPT or Gemini in their own
  app; Liftboard has no chat box. Examples to copy.
- **Passkeys recommended:** a Recommended badge on passkey sign-in, "Passkey (recommended)" when
  creating a profile.
- **Add this device:** the code goes in three boxes that move on by themselves; no dashes to type,
  and a pasted code fills all three.
- **Onboarding:** the welcome card no longer shows a stray green ring, and the step dashes are
  one length.
- **No downtime on updates:** a deploy starts the new version beside the running one and hands
  over (scripts/xquest-bluegreen.sh, api/boot.js, api/writer-lock.js).
- **Beta site** at dev.liftboard.xquest.dev, labelled Beta everywhere, with its own icon.

## v1.4.1 (2026-12-14), built on openGym 1.4.7

- **Friends:** the weekly board says "You lead with 3" instead of "You leads with 3" (all 30 languages).

## v1.4.0 (2026-12-14), built on openGym 1.4.7

- **Community and feedback, easy to find:** a **Community** section on the Settings home (Join the
  Liftboard Discord, Send feedback), a Home card with both, and Send feedback in About too.
- **Send feedback:** idea, problem or other, with an optional way to reply. It goes to the team's
  private #feedback channel on Discord (`FEEDBACK_WEBHOOK_URL`) and is kept with the account, which
  removes it on delete. Five an hour per person. The privacy policy says so.
- **Search and link previews:** a real page title and description, canonical address, Open Graph
  and Twitter cards with a preview image (`og-image.png`), schema.org data (WebSite and
  WebApplication), `robots.txt`, `sitemap.xml`, and a short text for readers without JavaScript.
- **Discord:** a **#guides** channel with "How do I…" menus answered privately by the bot.

## v1.3.2 (2026-12-14), built on openGym 1.4.7

- **Assistants page:** says that any AI app with MCP works, and points to **Other apps**;
  "Other apps" and "your app" are translated.
- **Repository:** upstream's native apps, website, Kubernetes/Helm/Cloudflare files and release
  workflows are taken out (about 1,200 files); see "What it leaves out" in XQUEST.md.
- **Security:** private vulnerability reports go to the Liftboard repository (SECURITY.md).
- **Tests:** a video test that failed when run on its own now passes; the What's new test no
  longer depends on the current version.

## v1.3.1 (2026-12-14), built on openGym 1.4.7

- **Privacy policy and terms of use** (`/legal/privacy.html`, `/legal/terms.html`), linked from
  the landing page and Settings → About.
- **iPhone notifications:** in Safari, Settings says to add Liftboard to the Home Screen first
  (instead of "not supported"); the home-screen card says it is what makes notifications work.
- **Videos:** picking one says it stays on this phone and doesn't sync.
- **Translations:** the 196 Liftboard-only strings (diet, friends, onboarding, AI assistants,
  legal) in all 29 languages.
- **Fixed:** on a phone, the sign-in page's logo sat under the Back button and language picker.

## v1.3.0 (2026-12-14), built on openGym 1.4.7

- **Set times and rests from the AI:** `log_workout` takes `rest_sec` on the session, an exercise
  or a set, and a set's own `time`. Every logged set gets its time (`at`), placed from the start
  with the set's length plus its rest (2 minutes by default). A session without a duration now
  lasts as long as its sets and rests instead of a flat hour.
- **Per-set routines from the AI:** `create_routine` / `update_routine` take `reps_per_set`,
  `rest_per_set_sec` and `weight_per_set` (the app's pyramid sets).
- **Any MCP app:** an "Other apps" card in Settings → AI assistants for Le Chat, Perplexity,
  Cursor, VS Code, Claude Desktop, LM Studio and the like.
- Claude, Gemini and Discord logos in the app; the connector shows the Liftboard logo
  (favicons); the "Copy first message" button is readable again.

## v1.2.0 (2026-12-14), built on openGym 1.4.7

- **Discord community** (discord.gg/5zGUgKpjDf), linked from the landing page and Settings → About.
- **The Liftboard bot**: `/link` your account, then `/today`, `/food`, `/water`, `/supplement`,
  `/weight`, `/lift`, `/lastworkout` and `/friends`; compete with `/compare` and `/board`, drawn
  as picture cards you can share in #wins-and-prs.
- **Fixed:** the AI connector stopped working after 1.1.0 (a renamed openGym file); a new test
  loads it the way the server does, and the bot now alerts the team if it goes down.

## v1.1.0 (2026-12-14), built on openGym 1.4.7

- **openGym 1.4.7 merged in**: 5/3/1 and other training-max plans, back-off sets as a % of your top
  set, sets to failure, a rest timer that keeps counting after the rest, hold-each-rep, a short rest
  between superset exercises, a preview with pictures before you start, "Different from your
  routine" at the end, several routines on one date, a long share image, a measurements card on
  Home, pinned key lifts, and many sync fixes.
- **Your AI** can now log weigh-ins, create your own exercises, list your favourites and read
  workout notes. It calls the app Liftboard everywhere (it used to read "openGym").
- **What's new** shows Liftboard's own notes, numbered by Liftboard's version.
- **Alerts for the server owner**: a push to the admin's phone if the nightly backup fails or the
  site goes down (and when it is back).
- Settings no longer offers openGym's Android app; test notifications say Liftboard.
- Fixed the tests that had been failing (calendar near a month end, admin wording, back arrows).

## v1.0.0 (2026-12-14), built on openGym 1.4.6

The first numbered Liftboard release: everything added on top of openGym so far.

- **Diet**: food, water and supplements, with calories and protein, logged by hand or by your AI.
- **Friends**: add friends and see each other's lifts.
- **Connect your AI**: Claude, ChatGPT or Gemini as a connector, with step-by-step help, a copyable
  "walk me through it" message and a first message to send. A connector gets full access
  (see and change) by default; you can still turn any part down before allowing it.
- **Landing page** for visitors, install-as-an-app steps, and staying signed in.
- **Onboarding**: a 3-step welcome and a Getting started checklist (home screen first).
- **Admin analytics** for the server owner.
- **Speed**: visitors get only the landing page first, the app loads in the background; Brotli
  and HTTP/2; first paint on a slow phone went from 8 s to under 1 s.
- **Media**: photos, GIFs and sounds upload (50 MB per person); videos stay on the phone that
  recorded them.
- **Bug reports** from Settings now go to the Liftboard repository.
- Nightly encrypted backups (server side).
