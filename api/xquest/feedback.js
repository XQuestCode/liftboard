/* xquest: feedback from the app (Settings → Send feedback, the Home community card).
 *
 *   POST /api/xquest/feedback  { kind: 'idea'|'problem'|'other', text, reply?, version?, device? }
 *
 * Signed in only, at most 5 an hour per profile. Kept in xquest.db (removed with the account) and,
 * when FEEDBACK_WEBHOOK_URL is set (a Discord webhook into the Team's private #feedback channel),
 * posted there so the Team sees it at once. A webhook that fails never loses the message. */
const KINDS = { idea: '💡 Idea', problem: '🐞 Problem', other: '💬 Feedback' };
const COLOR = { idea: 0xC6F432, problem: 0xE5484D, other: 0x5865F2 };
const HOUR = 3600000;
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

export function createFeedbackStore(db) {
  const add = db.prepare('INSERT INTO feedback (uid, at, kind, text, reply, version, device) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const recent = db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE uid = ? AND at > ?');
  const drop = db.prepare('DELETE FROM feedback WHERE uid = ?');
  const list = db.prepare('SELECT * FROM feedback ORDER BY at DESC LIMIT ?');
  return {
    add: f => Number(add.run(f.uid, f.at, f.kind, f.text, f.reply || null, f.version || null, f.device || null).lastInsertRowid),
    countSince: (uid, since) => recent.get(uid, since).n,
    removeUser: uid => { drop.run(uid); },
    latest: (n = 50) => list.all(n),
  };
}

export function feedbackEmbed(f, name) {
  return {
    title: KINDS[f.kind] || KINDS.other,
    description: f.text.slice(0, 4000),
    color: COLOR[f.kind] || COLOR.other,
    fields: [
      { name: 'From', value: (name || 'a member').slice(0, 100), inline: true },
      ...(f.reply ? [{ name: 'Reply to', value: f.reply, inline: true }] : []),
      ...(f.version || f.device ? [{ name: 'App', value: [f.version && 'Liftboard ' + f.version, f.device].filter(Boolean).join(' · ').slice(0, 200), inline: false }] : []),
    ],
    footer: { text: `#${f.id}` },
    timestamp: new Date(f.at).toISOString(),
  };
}

export function feedbackRoutes({ json, readBody, readSession, store, webhook = process.env.FEEDBACK_WEBHOOK_URL || '', fetchImpl = globalThis.fetch, now = Date.now, log = console.error }) {
  return {
    'POST /api/xquest/feedback': async (req, res) => {
      const user = readSession(req);
      if (!user) return json(res, 401, { error: 'not signed in' });
      const b = await readBody(req);
      const text = clip(b.text, 2000);
      if (text.length < 3) return json(res, 400, { error: 'say a little more', code: 'short' });
      const at = now();
      if (store.countSince(user.id, at - HOUR) >= 5) return json(res, 429, { error: 'that is a lot of feedback for one hour, thank you! Try again later', code: 'rate' });
      const f = { uid: user.id, at, kind: KINDS[b.kind] ? b.kind : 'other', text, reply: clip(b.reply, 100), version: clip(b.version, 20), device: clip(b.device, 60) };
      f.id = store.add(f);
      let posted = false;
      if (webhook) {
        try {
          const r = await fetchImpl(webhook, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
            body: JSON.stringify({ username: 'Liftboard feedback', allowed_mentions: { parse: [] }, embeds: [feedbackEmbed(f, user.name)] }) });
          posted = r.ok;
          if (!r.ok) log('feedback webhook', r.status);
        } catch (e) { log('feedback webhook', e.message); }
      }
      json(res, 200, { ok: true, id: f.id, posted });
    },
  };
}
