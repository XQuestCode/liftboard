<div align="center">

# Liftboard

**Lift more when your friends can see it.**

Liftboard is a free, open-source workout tracker and food diary. It logs your sets and meals,
ranks you against your friends every week, and lets your AI assistant (Claude, ChatGPT or Gemini)
do the typing.

<p>
<a href="https://liftboard.xquest.dev"><b>Open Liftboard →</b></a>
&nbsp;·&nbsp;
<a href="#connect-your-ai">Connect your AI</a>
&nbsp;·&nbsp;
<a href="#run-your-own">Run your own</a>
&nbsp;·&nbsp;
<a href="XQUEST.md">What's inside</a>
</p>

<a href="https://ko-fi.com/W0F72CE6HB"><img src="https://img.shields.io/badge/Support%20me%20on-Ko--fi-0d0f0a?style=for-the-badge&logo=kofi&logoColor=c8f031&labelColor=0d0f0a&color=0d0f0a" alt="Support me on Ko-fi"></a>
<a href="https://discord.gg/5zGUgKpjDf"><img src="https://img.shields.io/badge/Discord-join%20the%20community-0d0f0a?style=for-the-badge&logo=discord&logoColor=c8f031&labelColor=0d0f0a&color=0d0f0a" alt="Join the Liftboard Discord"></a>
<a href="https://buymeacoffee.com/xquestcodes"><img src="https://img.shields.io/badge/Buy%20me%20a-coffee-0d0f0a?style=for-the-badge&logo=buymeacoffee&logoColor=c8f031&labelColor=0d0f0a&color=0d0f0a" alt="Buy me a coffee"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-c8f031?style=for-the-badge&labelColor=0d0f0a" alt="AGPL-3.0"></a>

<br><br>

<img src="assets/readme/liftboard/landing.png" alt="Liftboard's landing page: load a barbell plate by plate and log the set" width="100%">

</div>

## What it is

A gym log, a food diary and a weekly leaderboard in one app, made to be run by your AI as much
as by your thumbs. Sign up in the browser, put it on your home screen, and it behaves like an
app: full screen, works offline, and stays signed in.

<table>
<tr>
<td width="50%"><img src="assets/readme/liftboard/welcome.png" alt="The three-step welcome after signing up"></td>
<td width="50%"><img src="assets/readme/liftboard/home.png" alt="Home with the Getting started checklist"></td>
</tr>
<tr>
<td align="center"><sub>A short welcome: what it does, how much to show, how to start</sub></td>
<td align="center"><sub>One checklist on Home instead of a wall of cards</sub></td>
</tr>
</table>

## Features

**Train**
- Plan your week or just log as you go. Over 5,600 exercises with animated demos, starter plans,
  a plate calculator, warm-ups, a rest timer, supersets and personal records.
- Progress charts, strength levels, body weight and measurements, streaks and challenges.

**Eat**
- A Diet tab for meals, calories and macros, water, and supplements, with daily targets.
- Or skip the typing: tell your assistant what you ate and it logs and counts it for you.

**Compete**
- Add friends with a code like `FR-ABCD-EFGH` and climb a weekly board of who trained most.
- You choose, per friend, what they can see.

**Let your AI run it**
- Claude, ChatGPT or Gemini connect to your account over MCP. They can log workouts, meals, water,
  supplements and body weight, build and change your plan, and look at your progress.
- You approve exactly what each assistant may read and change, and can cut it off anytime.

**Everywhere**
- Installs to the home screen on iPhone, Android and desktop; works offline and syncs between
  your phone and computer.
- Passkey sign-in (or a password), and one account on all your devices.

## Connect your AI

1. Sign in at [liftboard.xquest.dev](https://liftboard.xquest.dev) and open **Connect an AI**
   (on Home, or in Settings).
2. In Claude, ChatGPT or Gemini, add a custom connector with this address:

   ```
   https://liftboard.xquest.dev/mcp
   ```

3. Sign in to Liftboard when the assistant asks, and choose what it may see and change.

Then just talk to it: *"Log chicken, rice and broccoli for lunch"*, *"I did 3×5 at 80 kg on
squat"*, *"Build me a 4-day upper/lower plan"*. The details are in
[docs/MCP_REMOTE.md](docs/MCP_REMOTE.md).

## Community on Discord

Join the [Liftboard Discord](https://discord.gg/5zGUgKpjDf) to chat, get help, report bugs and see
what's coming. Its bot works with your account: `/link` once, then log food, water, weight and
lifts, see your day with `/today`, and compete with friends using `/compare` (you vs a friend)
and `/board` (a leaderboard for one lift), drawn as picture cards.

## Put it on your phone

- **iPhone / iPad:** open the site in Safari → Share → **Add to Home Screen**.
- **Android:** open it in Chrome → menu → **Install app**.
- **Desktop Chrome or Edge:** the install icon in the address bar.

## Run your own

Liftboard is open source, so you can host your own copy. You need a machine with Docker and a
domain with HTTPS (passkeys need it).

```bash
git clone https://github.com/XQuestCode/liftboard
cd liftboard
cp .env.example .env            # set ORIGIN, RP_ID and RP_NAME for your domain
docker compose build            # builds Liftboard's own images (docker-compose.override.yml)
docker compose up -d
```

It listens on port 8080; put your web server or tunnel in front of it.
[docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) covers HTTPS, Cloudflare Tunnel, Caddy, Traefik and
nginx. For the AI connector, add `COMPOSE_PROFILES=mcp` and `MCP=on` to `.env`. Everything
Liftboard adds, and where, is listed in [XQUEST.md](XQUEST.md).

**How it's built:** a React app (Vite), a small Node API and an MCP server, in three containers.
Training data is kept in per-profile files and Liftboard's own data (diet, friends, activity
counts) in SQLite, all under `./data`.

```bash
cd api && npm test          # API tests
cd frontend && npm test     # app tests
cd mcp && npm test          # MCP tool tests
```

## Support

Liftboard is free, with no ads and no tracking. If it helps you lift, you can
[support me on Ko-fi](https://ko-fi.com/W0F72CE6HB) or
[buy me a coffee](https://buymeacoffee.com/xquestcodes).

Built by [Aditya | XQuest](https://xquest.dev).

## Credits and license

Liftboard is built on [**openGym**](https://github.com/DuarteSantos8/openGym) by Duarte Santos and
its contributors, the self-hosted gym tracker that does the heavy lifting underneath: plans,
logging, the exercise library, sync and much more. Thank you.

The code is licensed under the [GNU AGPL v3.0](LICENSE), like openGym's. If you run a modified
version as a network service, you have to offer its source under the same license.

> [!IMPORTANT]
> **The exercise media are not covered by that license.** The stills and animations are
> © Aliaksandr Makatserchyk, [Gym visual](https://gymvisual.com/), licensed for openGym and
> non-commercial forks that keep them unmodified with their notice. Anything else needs your own
> licence from gymvisual.com. Full third-party notices are in [NOTICE.md](NOTICE.md).
