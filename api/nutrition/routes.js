/* The nutrition routes (xquest addition, core.js):
 *
 *   GET  /api/nutrition?from&to          the signed-in profile (the app)
 *   POST /api/nutrition  { ops | op... }  one op or { ops: [...] }; answers the change and the fresh view
 *   GET  /api/token/nutrition?from&to    a scoped token with Nutrition at See (the MCP tools)
 *   POST /api/token/nutrition            ... at Change directly
 *   GET  /api/token/nutrition/photo?hash  a meal's photo, for the AI to look at (Nutrition at See)
 *
 * A meal's photo is uploaded first like any other (PUT /api/media/{hash}); an op naming a photo
 * the profile's uploads do not have is refused (409 photo-missing).
 */
import { NutritionError, photosInOps } from './core.js';
import { allows } from '../tokens.js';

export function nutritionRoutes({ json, readBody, readSession, tokenAuth, takeWrite, store, audit = () => {}, changed = () => {}, photoFile = () => null, sendPhoto = null }) {
  const rangeOf = req => {
    const q = new URL(req.url, 'http://x').searchParams;
    return { from: q.get('from') || undefined, to: q.get('to') || undefined };
  };
  const opsOf = body => (Array.isArray(body?.ops) ? body.ops : body?.op ? body : null);
  const guard = fn => async (req, res) => {
    try { await fn(req, res); }
    catch (e) {
      if (!(e instanceof NutritionError)) throw e;
      json(res, e.status, { error: e.message, code: e.code });
    }
  };
  const write = (req, res, uid, body) => {
    const ops = opsOf(body);
    if (!ops) return json(res, 400, { error: 'send { op: ... } or { ops: [...] }', code: 'invalid' });
    for (const p of photosInOps(ops)) {
      const f = photoFile(uid, p.hash);
      if (!f) return json(res, 409, { error: `photo ${p.hash} is not uploaded yet: PUT /api/media/{hash} first`, code: 'photo-missing' });
      if (f.mime !== p.mime) return json(res, 400, { error: `photo ${p.hash} is a ${f.mime}, not a ${p.mime}`, code: 'invalid' });
    }
    const out = store.apply(uid, ops);
    try { changed(uid); } catch { /* the open apps hear it at their next read */ }
    // The days the change touched, read back so the caller shows what is stored now.
    const dates = out.results.map(r => r.date).filter(Boolean).sort();
    const range = dates.length ? { from: dates[0], to: dates.at(-1) } : rangeOf(req);
    json(res, 200, { ok: true, ...out, view: store.get(uid, range) });
  };

  return {
    'GET /api/nutrition': guard(async (req, res) => {
      const user = readSession(req);
      if (!user) return json(res, 401, { error: 'not signed in' });
      json(res, 200, store.get(user.id, rangeOf(req)));
    }),
    'POST /api/nutrition': guard(async (req, res) => {
      const user = readSession(req);
      if (!user) return json(res, 401, { error: 'not signed in' });
      write(req, res, user.id, await readBody(req));
    }),
    'GET /api/token/nutrition': guard(async (req, res) => {
      const t = tokenAuth(req, res); if (!t) return;
      if (!allows(t.row.scopes, 'nutrition', 'view')) return json(res, 403, { error: 'this token may not see nutrition', code: 'scope' });
      json(res, 200, store.get(t.user.id, rangeOf(req)));
    }),
    'GET /api/token/nutrition/photo': guard(async (req, res) => {
      const t = tokenAuth(req, res); if (!t) return;
      if (!allows(t.row.scopes, 'nutrition', 'view')) return json(res, 403, { error: 'this token may not see nutrition', code: 'scope' });
      const hash = new URL(req.url, 'http://x').searchParams.get('hash') || '';
      // Only a photo one of the profile's meals names: the token sees meals, not every upload.
      const named = store.photoHashes(t.user.id);
      const f = named && named.has(hash) ? photoFile(t.user.id, hash) : null;
      if (!f || !sendPhoto) return json(res, 404, { error: 'no such meal photo', code: 'not-found' });
      await sendPhoto(res, f, hash);
    }),
    'POST /api/token/nutrition': guard(async (req, res) => {
      const t = tokenAuth(req, res); if (!t) return;
      if (!allows(t.row.scopes, 'nutrition', 'apply')) {
        audit(req, 'token.denied', { ok: false, user: t.user, msg: t.row.name });
        return json(res, 403, { error: 'this token may not change nutrition', code: 'scope' });
      }
      const wait = takeWrite(t.row.id);
      if (wait) return json(res, 429, { error: 'too many writes, try again later' }, { 'Retry-After': String(wait) });
      write(req, res, t.user.id, await readBody(req));
    }),
  };
}
