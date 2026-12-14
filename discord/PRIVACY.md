# Liftboard Discord bot: privacy

- **What it stores:** for members who run `/link`, the Liftboard access token that sign-in gives it
  (and its refresh token), on the Liftboard server only, readable by nobody else. Nothing else
  about you is kept; the bot does not read messages in the server.
- **What it can do:** only what you allowed on Liftboard's consent page, with your own account.
  Answers about your data are shown only to you. A picture is posted in public only when you
  press Share, and only when everyone on it is a linked member of the server.
- **Friends:** the bot sees a friend's numbers only as that friend shares them with you in Liftboard.
- **Stopping:** `/unlink` deletes the token and revokes it; you can also revoke it in Liftboard →
  Settings → Connect your AI.
- **Server staff:** the Team sees totals in `/stats` (counts, never one person's data).

Source: https://github.com/XQuestCode/liftboard/tree/xquest/discord
