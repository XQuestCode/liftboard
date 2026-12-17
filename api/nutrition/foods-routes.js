/* The food catalogue routes (xquest addition, ported from openNutrition):
 *
 *   GET /api/foods/search?q&limit           USDA foods by name (catalog.js), the ones you log often first
 *   GET /api/foods/barcode?code             a packaged food from Open Food Facts (barcode.js)
 *   GET /api/token/foods/search, /barcode   the same for a token with Nutrition at See (the MCP tools)
 *
 * Foods come per 100 g (or 100 ml) with portions in grams; the app scales them to what was eaten
 * and logs the result as an ordinary food with ref: { id, g }.
 */
import { allows } from '../tokens.js';

export function foodRoutes({ json, readSession, tokenAuth, catalog, barcodes, usage = () => new Map(), perMinute = 30, now = Date.now }) {
  const scans = new Map();   // uid → [window start, count]: barcode lookups reach another site
  const allowScan = uid => {
    const t = now(), s = scans.get(uid);
    if (!s || t - s[0] > 60000) { scans.set(uid, [t, 1]); if (scans.size > 5000) scans.clear(); return true; }
    return ++s[1] <= perMinute;
  };
  const params = req => new URL(req.url, 'http://x').searchParams;

  const search = (res, uid, req) => {
    if (!catalog) return json(res, 503, { error: 'the food catalogue is not loaded', code: 'unavailable' });
    const q = params(req).get('q') || '';
    if (q.trim().length < 2) return json(res, 400, { error: 'q needs at least 2 letters', code: 'invalid' });
    const limit = Math.min(Math.max(Number(params(req).get('limit')) || 20, 1), 50);
    const locale = params(req).get('locale') || undefined;
    json(res, 200, { foods: catalog.search(q.slice(0, 100), { limit, locale, usage: usage(uid) }), source: 'USDA FoodData Central (CC0)' });
  };
  const barcode = async (res, uid, req) => {
    if (!barcodes) return json(res, 503, { error: 'barcode lookup is off', code: 'unavailable' });
    if (!allowScan(uid)) return json(res, 429, { error: 'too many scans, try again in a minute' }, { 'Retry-After': '60' });
    try {
      const { food } = await barcodes.lookup(params(req).get('code') || '');
      if (!food) return json(res, 404, { error: 'Open Food Facts does not know this product yet', code: 'not-found' });
      json(res, 200, { food, source: 'Open Food Facts (ODbL)' });
    } catch (e) {
      if (!e.status) throw e;
      json(res, e.status, { error: e.message, code: e.code });
    }
  };
  const viaToken = fn => async (req, res) => {
    const t = tokenAuth(req, res); if (!t) return;
    if (!allows(t.row.scopes, 'nutrition', 'view')) return json(res, 403, { error: 'this token may not see nutrition', code: 'scope' });
    await fn(res, t.user.id, req);
  };
  const viaSession = fn => async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    await fn(res, user.id, req);
  };
  return {
    'GET /api/foods/search': viaSession(search),
    'GET /api/foods/barcode': viaSession(barcode),
    'GET /api/token/foods/search': viaToken(search),
    'GET /api/token/foods/barcode': viaToken(barcode),
  };
}
