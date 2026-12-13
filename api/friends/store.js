/* xquest: friends, in xquest.db (xquest/db.js).
 *
 * Every profile has a personal code (FR-XXXX-XXXX). Typing someone's code sends them a request;
 * they accept or decline. Once friends, each side decides on their own what the other may see
 * (friend_shares, owner -> viewer), starting at key numbers and workouts: lifts, not the body.
 * Removing a friend, or a profile, removes both directions at once. */
import crypto from 'node:crypto';

// No 0/O, 1/I/L: a code is read aloud and typed from a screenshot.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const FRIEND_CATS = ['metrics', 'workouts', 'plans', 'bodyweight', 'measurements'];
export const FRIEND_DEFAULTS = { metrics: 'view', workouts: 'view', plans: 'off', bodyweight: 'off', measurements: 'off' };
export const MAX_FRIENDS = 200, MAX_PENDING_OUT = 50;

export class FriendsError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export function makeFriendCode(rand = crypto.randomBytes) {
  const b = rand(8);
  const c = [...b].map(x => ALPHABET[x % ALPHABET.length]).join('');
  return `FR-${c.slice(0, 4)}-${c.slice(4)}`;
}
/** Whatever was typed or scanned -> FR-XXXX-XXXX, or null. */
export function normalizeFriendCode(v) {
  const s = String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^FR/, '');
  if (s.length !== 8 || [...s].some(ch => !ALPHABET.includes(ch))) return null;
  return `FR-${s.slice(0, 4)}-${s.slice(4)}`;
}
/** Only the friend categories, each 'view' or 'off'. */
export function cleanLevels(input, base = FRIEND_DEFAULTS) {
  const out = { ...base };
  if (input && typeof input === 'object') for (const c of FRIEND_CATS) if (c in input) out[c] = input[c] === 'view' || input[c] === true ? 'view' : 'off';
  return out;
}
const pair = (x, y) => (x < y ? [x, y] : [y, x]);

export function createFriendsStore(db, { now = Date.now, rand = crypto.randomBytes } = {}) {
  const q = {
    code: db.prepare('SELECT code FROM friend_codes WHERE uid = ?'),
    codeOwner: db.prepare('SELECT uid FROM friend_codes WHERE code = ?'),
    putCode: db.prepare(`INSERT INTO friend_codes (uid, code, created) VALUES (?, ?, ?)
      ON CONFLICT (uid) DO UPDATE SET code = excluded.code, created = excluded.created`),
    row: db.prepare('SELECT * FROM friendships WHERE a = ? AND b = ?'),
    byId: db.prepare('SELECT * FROM friendships WHERE id = ?'),
    mine: db.prepare('SELECT * FROM friendships WHERE a = ? OR b = ? ORDER BY created DESC'),
    count: db.prepare(`SELECT
      SUM(status = 'accepted') AS friends,
      SUM(status = 'pending' AND requested_by = ?) AS out
      FROM friendships WHERE a = ? OR b = ?`),
    insert: db.prepare('INSERT INTO friendships (id, a, b, status, requested_by, created) VALUES (?, ?, ?, \'pending\', ?, ?)'),
    accept: db.prepare('UPDATE friendships SET status = \'accepted\', accepted = ? WHERE id = ?'),
    del: db.prepare('DELETE FROM friendships WHERE id = ?'),
    share: db.prepare('SELECT levels FROM friend_shares WHERE owner = ? AND viewer = ?'),
    putShare: db.prepare(`INSERT INTO friend_shares (owner, viewer, levels) VALUES (?, ?, ?)
      ON CONFLICT (owner, viewer) DO UPDATE SET levels = excluded.levels`),
    addShare: db.prepare('INSERT OR IGNORE INTO friend_shares (owner, viewer, levels) VALUES (?, ?, ?)'),
    delShares: db.prepare('DELETE FROM friend_shares WHERE (owner = ? AND viewer = ?) OR (owner = ? AND viewer = ?)'),
    dropUser: [
      db.prepare('DELETE FROM friend_codes WHERE uid = ?'),
      db.prepare('DELETE FROM friendships WHERE a = ?1 OR b = ?1'),
      db.prepare('DELETE FROM friend_shares WHERE owner = ?1 OR viewer = ?1'),
    ],
  };
  const other = (r, uid) => (r.a === uid ? r.b : r.a);
  const shape = (r, uid) => ({ id: r.id, uid: other(r, uid), status: r.status, incoming: r.status === 'pending' && r.requested_by !== uid, created: r.created, accepted: r.accepted || null });

  function codeOf(uid) {
    const r = q.code.get(uid);
    return r ? r.code : resetCode(uid);
  }
  function resetCode(uid) {
    for (let i = 0; i < 20; i++) {
      const c = makeFriendCode(rand);
      if (q.codeOwner.get(c)) continue;
      q.putCode.run(uid, c, now());
      return c;
    }
    throw new FriendsError(503, 'busy', 'could not make a new code, try again');
  }
  const ownerOf = code => { const c = normalizeFriendCode(code); return c ? q.codeOwner.get(c)?.uid || null : null; };

  function areFriends(x, y) {
    if (!x || !y || x === y) return false;
    return q.row.get(...pair(x, y))?.status === 'accepted';
  }
  /** What `owner` lets `viewer` see: friend categories only, or null when they are not friends. */
  function sharesOf(owner, viewer) {
    if (!areFriends(owner, viewer)) return null;
    const r = q.share.get(owner, viewer);
    let lv = null; try { lv = r && JSON.parse(r.levels); } catch { /* fall back */ }
    return cleanLevels(lv || FRIEND_DEFAULTS);
  }
  function befriend(r, t) {
    q.accept.run(t, r.id);
    q.addShare.run(r.a, r.b, JSON.stringify(FRIEND_DEFAULTS));
    q.addShare.run(r.b, r.a, JSON.stringify(FRIEND_DEFAULTS));
  }

  return {
    codeOf, resetCode, ownerOf, areFriends, sharesOf,
    list(uid) { return q.mine.all(uid, uid).map(r => shape(r, uid)); },
    /** `from` asks `to`. Answers { status: 'pending' | 'accepted', id, already } */
    request(from, to) {
      if (!to || from === to) throw new FriendsError(400, 'self', 'that is your own code');
      return db.tx(() => {
        const [a, b] = pair(from, to);
        const r = q.row.get(a, b);
        if (r?.status === 'accepted') return { status: 'accepted', id: r.id, already: true };
        if (r && r.requested_by === from) return { status: 'pending', id: r.id, already: true };
        const c = q.count.get(from, from, from);
        if ((c.friends || 0) >= MAX_FRIENDS) throw new FriendsError(409, 'too-many', `at most ${MAX_FRIENDS} friends`);
        // They asked first: asking back is a yes.
        if (r) { befriend(r, now()); return { status: 'accepted', id: r.id, already: false }; }
        if ((c.out || 0) >= MAX_PENDING_OUT) throw new FriendsError(429, 'too-many-pending', 'too many open requests; wait for some answers');
        const id = 'fr_' + crypto.randomBytes(9).toString('base64url');
        q.insert.run(id, a, b, from, now());
        return { status: 'pending', id, already: false };
      });
    },
    /** The one asked says yes or no. */
    answer(uid, id, accept) {
      return db.tx(() => {
        const r = q.byId.get(String(id || ''));
        if (!r || (r.a !== uid && r.b !== uid) || r.status !== 'pending' || r.requested_by === uid) throw new FriendsError(404, 'not-found', 'no such request');
        if (accept) befriend(r, now()); else q.del.run(r.id);
        return { status: accept ? 'accepted' : 'declined', uid: other(r, uid) };
      });
    },
    /** Unfriend, cancel one's own request or decline one: the row and both shares go. */
    remove(uid, otherUid) {
      return db.tx(() => {
        if (!otherUid || otherUid === uid) return false;
        const r = q.row.get(...pair(uid, otherUid));
        if (!r) return false;
        q.del.run(r.id);
        q.delShares.run(uid, otherUid, otherUid, uid);
        return true;
      });
    },
    setShares(owner, viewer, levels) {
      if (!areFriends(owner, viewer)) throw new FriendsError(404, 'not-friends', 'not friends');
      const lv = cleanLevels(levels, sharesOf(owner, viewer));
      q.putShare.run(owner, viewer, JSON.stringify(lv));
      return lv;
    },
    removeUser(uid) { db.tx(() => { for (const s of q.dropUser) s.run(uid); }); },
  };
}
