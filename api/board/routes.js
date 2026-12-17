/* xquest: the global leaderboard. Opt-in: a profile is on the board only after it joins, and the
 * board shows a joined profile's name and its board numbers (trainers/projections.js boardNumbers),
 * nothing else. Someone who has not joined still sees where they would stand.
 *
 *   GET  /api/board?today         the three boards (top 50 each), my place on each, joined or not
 *   POST /api/board/join { on }   join or leave
 *
 * Boards: `week` (workouts this week, ties by streak), `streak` (weeks in a row, ties by this
 * week), `strength` (best squat + bench + deadlift over bodyweight, only for whoever has all four).
 */
import { boardNumbers } from '../trainers/projections.js';

const DAY = 86400000;
const isISO = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const BOARD_TOP = 50;
export const BOARDS = ['week', 'streak', 'strength'];

export function createBoardStore(db, { now = Date.now } = {}) {
  const q = {
    has: db.prepare('SELECT 1 AS x FROM board_optin WHERE uid = ?'),
    add: db.prepare('INSERT OR IGNORE INTO board_optin (uid, at) VALUES (?, ?)'),
    del: db.prepare('DELETE FROM board_optin WHERE uid = ?'),
    all: db.prepare('SELECT uid FROM board_optin'),
  };
  return {
    joined: uid => !!q.has.get(uid),
    set(uid, on) { if (on) q.add.run(uid, now()); else q.del.run(uid); },
    list: () => q.all.all().map(r => r.uid),
    removeUser: uid => { q.del.run(uid); },
  };
}

// The value a board sorts by, then its tie-break; null keeps the row off that board.
const KEYS = {
  week: n => (n.week > 0 ? [n.week, n.streak] : null),
  streak: n => (n.streak > 0 ? [n.streak, n.week] : null),
  strength: n => (n.strength > 0 ? [n.strength, 0] : null),
};
const cmp = (a, b) => b.key[0] - a.key[0] || b.key[1] - a.key[1] || a.name.localeCompare(b.name);

/** The boards from [{ uid, name, numbers }]: rows ranked with ties sharing a place, the top
 *  `top` of each, and where `me` (numbers) would stand. */
export function rankBoards(people, me, { top = BOARD_TOP } = {}) {
  const boards = {}, mine = {};
  for (const b of BOARDS) {
    const rows = people.map(p => ({ ...p, key: p.numbers && KEYS[b](p.numbers) })).filter(p => p.key).sort(cmp);
    let place = 0;
    const ranked = rows.map((p, i) => {
      if (i === 0 || rows[i - 1].key[0] !== p.key[0] || rows[i - 1].key[1] !== p.key[1]) place = i + 1;
      return { rank: place, uid: p.uid, name: p.name, value: p.key[0], tie: p.key[1] };
    });
    boards[b] = { total: ranked.length, rows: ranked.slice(0, top) };
    const key = me?.numbers && KEYS[b](me.numbers);
    if (!key) { mine[b] = null; continue; }
    const at = ranked.find(r => r.uid === me.uid);
    const ahead = ranked.filter(r => r.uid !== me.uid && (r.value > key[0] || (r.value === key[0] && r.tie > key[1]))).length;
    mine[b] = { rank: at ? at.rank : ahead + 1, value: key[0], tie: key[1] };
  }
  return { boards, mine };
}

export function boardRoutes({ json, readBody, readSession, store, userById, readState, cacheMs = 60000, now = Date.now }) {
  const query = req => new URL(req.url, 'http://x').searchParams;
  const todayOf = req => {
    const q = query(req).get('today');
    const server = new Date(now()).toISOString().slice(0, 10);
    return isISO(q) && Math.abs(Date.parse(q) - Date.parse(server)) <= 1.5 * DAY ? q : server;
  };
  const live = id => { const u = userById(id); return u && !u.disabled ? u : null; };
  const numbersOf = (uid, today) => { try { return boardNumbers(readState(uid), today); } catch { return null; } };
  // Everyone's numbers for a day, read once a minute at most: the board is a glance, not a feed.
  const cache = new Map();
  function people(today) {
    const hit = cache.get(today);
    if (hit && now() - hit.at < cacheMs) return hit.rows;
    const rows = [];
    for (const uid of store.list()) {
      const u = live(uid);
      if (u) rows.push({ uid, name: u.name || '', numbers: numbersOf(uid, today) });
    }
    cache.clear();
    cache.set(today, { at: now(), rows });
    return rows;
  }
  const signedIn = fn => async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    await fn(req, res, user);
  };
  const strip = b => ({ total: b.total, rows: b.rows.map(({ uid, ...r }) => r) });
  return {
    'GET /api/board': signedIn(async (req, res, user) => {
      const today = todayOf(req);
      const joined = store.joined(user.id);
      // My own row is always read fresh (I may have just logged); the others come from the cache.
      const numbers = numbersOf(user.id, today);
      const rows = people(today).filter(r => r.uid !== user.id);
      if (joined) rows.push({ uid: user.id, name: user.name || '', numbers });
      const { boards, mine } = rankBoards(rows, { uid: user.id, numbers });
      const out = { today, joined, name: user.name || '', mine, boards: {} };
      for (const b of BOARDS) {
        out.boards[b] = strip(boards[b]);
        out.boards[b].rows.forEach((r, i) => { if (boards[b].rows[i].uid === user.id) r.me = true; });
      }
      json(res, 200, out);
    }),
    'POST /api/board/join': signedIn(async (req, res, user) => {
      const body = await readBody(req);
      if (!body || typeof body.on !== 'boolean') return json(res, 400, { error: 'on must be true or false' });
      store.set(user.id, body.on);
      cache.clear();
      json(res, 200, { ok: true, joined: body.on });
    }),
  };
}
