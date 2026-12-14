// xquest: usage counts behind the admin's Analytics page. One row per UTC day, profile and kind,
// counting how often: an app start ('open'), one from the home-screen app ('pwa'), the device
// type ('plat:ios' | 'plat:android' | 'plat:desktop'), a request from an assistant or another
// token ('ai', and 'ai:claude' etc. for a connector). Nothing about what was done or said.
export const KINDS = /^(open|pwa|ai|plat:(ios|android|desktop)|ai:(claude|chatgpt|gemini|other))$/;
export const dayUTC = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

export function createActivityStore(db) {
  const bump = db.prepare(`INSERT INTO activity (day, uid, kind, n) VALUES (?, ?, ?, 1)
    ON CONFLICT (day, uid, kind) DO UPDATE SET n = n + 1`);
  const since = db.prepare('SELECT day, uid, kind, n FROM activity WHERE day >= ? ORDER BY day');
  const drop = db.prepare('DELETE FROM activity WHERE uid = ?');
  return {
    /** Counts one `kind` for `uid` today. Unknown kinds are ignored; a failure never breaks a request. */
    record(uid, kind, t = Date.now()) {
      if (!uid || typeof uid !== 'string' || !KINDS.test(kind)) return false;
      try { bump.run(dayUTC(t), uid, kind); return true; } catch { return false; }
    },
    rows(fromDay) { return since.all(fromDay); },
    removeUser(uid) { drop.run(uid); },
  };
}
