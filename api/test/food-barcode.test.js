// xquest: packaged foods by barcode (nutrition/barcode.js, ported from openNutrition) and the
// food routes (nutrition/foods-routes.js), against a stand-in for Open Food Facts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBarcode, isValidGtin, expandUpcE, foodFromOff, createBarcodeLookup } from '../nutrition/barcode.js';
import { foodRoutes } from '../nutrition/foods-routes.js';
import { openXquestDb } from '../xquest/db.js';

const NUTELLA = {
  product_name: 'Nutella', brands: 'Ferrero, Nutella', product_quantity_unit: 'g', serving_quantity: 15, serving_size: '15 g',
  nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, sugars_100g: 56.3, fat_100g: 30.9, 'saturated-fat_100g': 10.6, sodium_100g: 0.043, 'vitamin-d_serving': 0.0000006 },
};

test('barcodes: check digits, UPC-A and UPC-E spellings', () => {
  assert.ok(isValidGtin('3017624010701'));
  assert.ok(!isValidGtin('3017624010702'));
  assert.deepEqual(normalizeBarcode('3017624010701'), { canonical: '3017624010701', aliases: [] });
  assert.deepEqual(normalizeBarcode('036000291452'), { canonical: '0036000291452', aliases: ['036000291452'] });
  assert.equal(expandUpcE('04252614'), '042100005264');
  assert.equal(normalizeBarcode('04252614').canonical, '0042100005264');
  assert.equal(normalizeBarcode('96385074').canonical, '96385074');   // a real EAN-8 stays 8 digits
  assert.equal(normalizeBarcode('12345'), null);
  assert.equal(normalizeBarcode('abc'), null);
});

test('an Open Food Facts product becomes a food per 100 g in our units', () => {
  const f = foodFromOff(NUTELLA, '3017624010701');
  assert.equal(f.id, 'off:3017624010701');
  assert.equal(f.brand, 'Ferrero');
  assert.equal(f.per, '100g');
  assert.deepEqual([f.kcal, f.protein, f.carbs, f.fat, f.sugar], [539, 6.3, 57.5, 30.9, 56.3]);
  assert.equal(f.n.sodium, 43);                 // g → mg
  assert.equal(f.n['saturated-fat'], 10.6);
  assert.equal(f.n['vitamin-d'], 4);            // per serving only: 0.6 mcg in 15 g → 4 per 100 g
  assert.deepEqual(f.portions, [{ label: '15 g', g: 15 }]);
  // kJ only, salt only, a drink
  const d = foodFromOff({ product_name: 'Juice', quantity: '1 L', nutriments: { 'energy-kj_100g': 418.4, salt_100g: 0.025 } }, '1');
  assert.equal(d.per, '100ml'); assert.equal(d.kcal, 100); assert.equal(d.n.sodium, 10);
  assert.equal(foodFromOff({ product_name: 'Empty', nutriments: {} }, '1'), null);
  assert.equal(foodFromOff({ nutriments: NUTELLA.nutriments }, '1'), null);
});

function fakeOff(products) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, ua: init.headers['User-Agent'] });
    const code = url.match(/product\/(\d+)\.json/)[1];
    const p = products[code];
    return { ok: true, status: 200, json: async () => (p ? { status: 1, product: p } : { status: 0 }) };
  };
  return { calls, fetchImpl };
}

test('lookups are cached: found for a month, missing for a day; UPC tried under both spellings', async () => {
  const db = openXquestDb(null, { file: ':memory:' });
  let t = Date.parse('2026-12-16T00:00:00Z');
  const off = fakeOff({ '3017624010701': NUTELLA, '036000291452': { product_name: 'Tissues', nutriments: { 'energy-kcal_100g': 0 } } });
  const look = createBarcodeLookup({ db, fetchImpl: off.fetchImpl, now: () => t });
  assert.equal((await look.lookup('3017624010701')).food.name, 'Nutella');
  assert.equal((await look.lookup('3017624010701')).cached, true);
  assert.equal(off.calls.length, 1);
  assert.match(off.calls[0].ua, /^Liftboard/);
  assert.doesNotMatch(off.calls[0].ua, /@/);    // no one's email goes to Open Food Facts
  // a UPC-A that OFF files under 12 digits: asked as 13 first, then 12
  assert.equal((await look.lookup('036000291452')).food.id, 'off:0036000291452');
  assert.equal(off.calls.length, 3);
  // missing: remembered for a day
  assert.equal((await look.lookup('5000000000005')).food, null);
  assert.equal((await look.lookup('5000000000005')).food, null);
  assert.equal(off.calls.length, 4);
  t += 86400000 + 1;
  await look.lookup('5000000000005');
  assert.equal(off.calls.length, 5);
  await assert.rejects(look.lookup('123'), e => e.status === 400);
});

test('Open Food Facts down or slow: a clear error, nothing cached', async () => {
  const db = openXquestDb(null, { file: ':memory:' });
  const look = createBarcodeLookup({ db, fetchImpl: async () => ({ ok: false, status: 500 }) });
  await assert.rejects(look.lookup('3017624010701'), e => e.status === 502);
  const slow = createBarcodeLookup({ db, timeoutMs: 20, fetchImpl: (u, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted')))) });
  await assert.rejects(slow.lookup('3017624010701'), e => e.status === 504);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM food_barcodes').get().n, 0);
  const busy = createBarcodeLookup({ db, perMinute: 1, fetchImpl: fakeOff({}).fetchImpl });
  await busy.lookup('3017624010701');
  await assert.rejects(busy.lookup('036000291452'), e => e.status === 503);
});

test('food routes: signed in or a See token; scans are limited per profile', async () => {
  const sent = [];
  const json = (res, status, body) => sent.push({ status, body });
  const catalog = { search: (q, o) => [{ id: 'usda:1', name: q, usage: o.usage.get('usda:1') || 0, limit: o.limit }] };
  const barcodes = { lookup: async code => ({ food: code === '3017624010701' ? { id: 'off:' + code } : null }) };
  const r = foodRoutes({ json, catalog, barcodes, perMinute: 2,
    readSession: req => (req.headers.cookie ? { id: 'u1' } : null),
    tokenAuth: req => ({ user: { id: 'u1' }, row: { scopes: req.headers.scope } }),
    usage: () => new Map([['usda:1', 3]]) });
  const req = (url, headers = { cookie: 'x' }) => ({ url, headers });
  await r['GET /api/foods/search'](req('/api/foods/search?q=apple&limit=500'), {});
  assert.deepEqual(sent.pop(), { status: 200, body: { foods: [{ id: 'usda:1', name: 'apple', usage: 3, limit: 50 }], source: 'USDA FoodData Central (CC0)' } });
  await r['GET /api/foods/search'](req('/api/foods/search?q=a'), {});
  assert.equal(sent.pop().status, 400);
  await r['GET /api/foods/search'](req('/api/foods/search?q=apple', {}), {});
  assert.equal(sent.pop().status, 401);
  await r['GET /api/foods/barcode'](req('/api/foods/barcode?code=3017624010701'), {});
  assert.equal(sent.pop().body.food.id, 'off:3017624010701');
  await r['GET /api/foods/barcode'](req('/api/foods/barcode?code=5000000000005'), {});
  assert.equal(sent.pop().status, 404);
  await r['GET /api/foods/barcode'](req('/api/foods/barcode?code=5000000000005'), {});
  assert.equal(sent.pop().status, 429);
  await r['GET /api/token/foods/search'](req('/api/token/foods/search?q=apple', { scope: { training: 'view' } }), {});
  assert.equal(sent.pop().status, 403);
});
