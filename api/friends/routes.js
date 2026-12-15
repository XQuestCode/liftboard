/* xquest: the friends routes (friends/store.js). What a friend sees of a profile is the trainer
 * projection (trainers/projections.js) at the levels that profile granted that friend: the same
 * filter the trainer dashboard trusts, so nothing outside the granted categories ever leaves.
 *
 *   GET  /api/friends?today              my code, friends (with a summary each), requests
 *   POST /api/friends/add      { code }  ask someone (asking back someone who asked = accept)
 *   POST /api/friends/answer   { id, accept }
 *   POST /api/friends/remove   { uid }   unfriend, cancel or decline
 *   POST /api/friends/share    { uid, levels }  what I let that friend see
 *   POST /api/friends/code               a new personal code (the old one stops working)
 *   GET  /api/friends/view?uid&before&today     one friend, as they share it
 *   GET  /api/token/friends, /api/token/friends/view   the same two reads for a token with Friends at See
 */
import { FriendsError, FRIEND_CATS } from './store.js';
import { allows } from '../tokens.js';
import { project, summarize } from '../trainers/projections.js';
import { CATEGORY_IDS } from '../trainers/scopes.js';

const DAY = 86400000;
const isISO = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function friendsRoutes({ json, readBody, readSession, tokenAuth, store, userById, readState, origin, codeGuard, addressOf, audit = () => {}, notify = () => {}, changed = () => {} }) {
  // A push to the other person's devices (server.js sendPush): someone asked, someone said yes.
  // Never awaited and never fatal: the request itself has already happened.
  const moved = (...uids) => { for (const u of uids) if (u) try { changed(u); } catch { /* best effort */ } };
  const tell = (uid, body) => { try { Promise.resolve(notify(uid, { title: 'Liftboard', body, tag: 'friends', url: '#/friends' })).catch(() => {}); } catch { /* no push */ } };
  const query = req => new URL(req.url, 'http://x').searchParams;
  const todayOf = req => {
    const q = query(req).get('today');
    const server = new Date().toISOString().slice(0, 10);
    return isISO(q) && Math.abs(Date.parse(q) - Date.parse(server)) <= 1.5 * DAY ? q : server;
  };
  const live = id => { const u = userById(id); return u && !u.disabled ? u : null; };
  const person = u => ({ id: u.id, name: u.name || '' });
  // The projection wants every trainer category; the ones friends never get are off.
  const fullLevels = lv => Object.fromEntries(CATEGORY_IDS.map(c => [c, FRIEND_CATS.includes(c) && lv?.[c] === 'view' ? 'view' : 'off']));

  const guard = fn => async (req, res) => {
    try { await fn(req, res); }
    catch (e) {
      if (!(e instanceof FriendsError)) throw e;
      json(res, e.status, { error: e.message, code: e.code });
    }
  };
  const signedIn = fn => guard(async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    await fn(req, res, user);
  });
  const viaToken = fn => guard(async (req, res) => {
    const t = tokenAuth(req, res); if (!t) return;
    if (!allows(t.row.scopes, 'friends', 'view')) return json(res, 403, { error: 'this token may not see friends', code: 'scope' });
    await fn(req, res, t.user);
  });

  function overview(req, user) {
    const today = todayOf(req);
    const friends = [], incoming = [], outgoing = [];
    for (const r of store.list(user.id)) {
      const o = live(r.uid);
      if (!o) continue;
      if (r.status === 'pending') { (r.incoming ? incoming : outgoing).push({ id: r.id, user: person(o), at: r.created }); continue; }
      const theirs = store.sharesOf(o.id, user.id) || {};
      const S = readState(o.id);
      friends.push({
        id: r.id, user: person(o), since: r.accepted, mine: store.sharesOf(user.id, o.id),
        theirs: FRIEND_CATS.filter(c => theirs[c] === 'view'),
        summary: S ? summarize(S, fullLevels(theirs), { today }) : null,
      });
    }
    const code = store.codeOf(user.id);
    // My own numbers, for the week's board beside theirs.
    const own = readState(user.id);
    const me = { user: person(user), summary: own ? summarize(own, fullLevels({ metrics: 'view', workouts: 'view' }), { today }) : null };
    return { today, code, link: `${origin}/#/friends?add=${code}`, me, friends, incoming, outgoing };
  }
  function view(req, res, user) {
    const uid = query(req).get('uid') || '';
    const o = live(uid);
    const lv = o && store.sharesOf(o.id, user.id);
    if (!lv) return json(res, 404, { error: 'not a friend', code: 'not-friends' });
    const today = todayOf(req), before = query(req).get('before');
    const levels = fullLevels(lv);
    const S = readState(o.id) || {};
    json(res, 200, { member: person(o), today, levels, ...project(S, levels, { today, before: isISO(before) ? before : null, limit: 20 }) });
  }

  return {
    'GET /api/friends': signedIn((req, res, user) => json(res, 200, overview(req, user))),
    'GET /api/friends/view': signedIn((req, res, user) => view(req, res, user)),
    'POST /api/friends/add': signedIn(async (req, res, user) => {
      const body = await readBody(req);
      const addr = addressOf(req);
      const wait = Math.max(codeGuard.addr.retryAfter(addr), codeGuard.acct.retryAfter(user.id));
      if (wait) return json(res, 429, { error: 'too many wrong codes, try again later', code: 'code-paused', retryAfter: wait }, { 'Retry-After': String(wait) });
      const to = store.ownerOf(body?.code);
      const o = to && live(to);
      if (!o) {
        codeGuard.addr.fail(addr); codeGuard.acct.fail(user.id);
        return json(res, 404, { error: 'no profile has that code', code: 'code-invalid' });
      }
      codeGuard.acct.clear(user.id);
      const out = store.request(user.id, o.id);
      if (!out.already) {
        audit(req, out.status === 'accepted' ? 'friends.accept' : 'friends.request', { user, msg: o.id });
        tell(o.id, out.status === 'accepted' ? `${user.name || 'Someone'} accepted your friend request` : `${user.name || 'Someone'} wants to be friends`);
      }
      if (!out.already) moved(user.id, o.id);
      json(res, 200, { ok: true, ...out, user: person(o) });
    }),
    'POST /api/friends/answer': signedIn(async (req, res, user) => {
      const body = await readBody(req);
      const out = store.answer(user.id, body?.id, !!body?.accept);
      audit(req, 'friends.' + (out.status === 'accepted' ? 'accept' : 'decline'), { user, msg: out.uid });
      if (out.status === 'accepted') tell(out.uid, `${user.name || 'Someone'} accepted your friend request`);
      moved(user.id, out.uid);
      json(res, 200, { ok: true, ...out });
    }),
    'POST /api/friends/remove': signedIn(async (req, res, user) => {
      const body = await readBody(req);
      const gone = store.remove(user.id, String(body?.uid || ''));
      if (gone) { audit(req, 'friends.remove', { user, msg: String(body.uid) }); moved(user.id, String(body.uid)); }
      json(res, 200, { ok: true, removed: gone });
    }),
    'POST /api/friends/share': signedIn(async (req, res, user) => {
      const body = await readBody(req);
      const levels = store.setShares(user.id, String(body?.uid || ''), body?.levels);
      moved(String(body?.uid || ''));
      json(res, 200, { ok: true, levels });
    }),
    'POST /api/friends/code': signedIn(async (req, res, user) => {
      const code = store.resetCode(user.id);
      audit(req, 'friends.code', { user });
      json(res, 200, { ok: true, code, link: `${origin}/#/friends?add=${code}` });
    }),
    'GET /api/token/friends': viaToken((req, res, user) => {
      const { code, link, ...rest } = overview(req, user);   // a token never hands out the code
      json(res, 200, rest);
    }),
    'GET /api/token/friends/view': viaToken((req, res, user) => view(req, res, user)),
  };
}
