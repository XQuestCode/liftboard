# Liftboard Discord bot

Runs on the VPS as the `liftboard-discord` systemd service (user `deploy`). Secrets are in
`/etc/liftboard-discord/bot.env` (root only, read by systemd): `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`,
`DISCORD_GUILD_ID`. Never commit them.

- `node setup.js` lays out the server (roles, channels, permissions, welcome/rules/role messages,
  Community mode). Safe to run again; ids go to `~/.local/state/liftboard-discord/state.json`.
- `node bot.js` is the bot: `/status`, `/app`, `/changelog`, and for the Team `/stats`, `/announce`,
  `/backup`; role buttons in #get-roles; uptime checks every minute, disk/backup checks, deploys,
  commits and releases from GitHub, and daily insights in #insights (`INSIGHTS_HOUR_UTC`, default 13).
- `guides.js` holds the **#guides** "How do I…" menus: setup.js posts (and on a rerun updates) the
  message; picking a question answers with an embed only that person sees. Add a guide there, then
  rerun setup.js and restart the bot.
- `node notify.js "text" [channel] [--ping]` posts one line (used by the backup's failure hook).

Stats come from the app's own analytics through `docker compose exec api node xquest/stats.js`.
Set `MEMBERS_INTENT=1` after turning on "Server Members Intent" in the Discord developer portal to
welcome new members by name in #general.

## Member commands (after `/link`)

`/today`, `/food`, `/water`, `/supplement`, `/weight`, `/lift`, `/lastworkout` (+ Share), `/friends`,
and the competitive ones, drawn as pictures by `cards.js` (Satori lays the card out like HTML/CSS,
resvg renders the PNG; font Archivo from `fonts/`):

- `/compare friend|member`: you vs a Liftboard friend, best estimated 1RM per lift (last 120 days).
- `/board exercise`: one lift, you and your friends ranked.

Each member's data is read with their own token, and a friend appears only as they share with them.
A picture can be shared in #wins-and-prs only when everyone on it is a linked member of the server.
