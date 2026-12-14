# Liftboard Discord bot

Runs on the VPS as the `liftboard-discord` systemd service (user `deploy`). Secrets are in
`/etc/liftboard-discord/bot.env` (root only, read by systemd): `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`,
`DISCORD_GUILD_ID`. Never commit them.

- `node setup.js` lays out the server (roles, channels, permissions, welcome/rules/role messages,
  Community mode). Safe to run again; ids go to `~/.local/state/liftboard-discord/state.json`.
- `node bot.js` is the bot: `/status`, `/app`, `/changelog`, and for the Team `/stats`, `/announce`,
  `/backup`; role buttons in #get-roles; uptime checks every minute, disk/backup checks, deploys,
  commits and releases from GitHub, and daily insights in #insights (`INSIGHTS_HOUR_UTC`, default 13).
- `node notify.js "text" [channel] [--ping]` posts one line (used by the backup's failure hook).

Stats come from the app's own analytics through `docker compose exec api node xquest/stats.js`.
Set `MEMBERS_INTENT=1` after turning on "Server Members Intent" in the Discord developer portal to
welcome new members by name in #general.
