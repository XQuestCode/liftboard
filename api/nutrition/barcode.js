/* Packaged foods by barcode, from Open Food Facts (xquest addition).
 *
 * Ported from openNutrition (github.com/DuarteSantos8/openNutrition, AGPL-3.0): its GTIN rules
 * (src/lib/barcode.ts) and its Open Food Facts adapter (src/modules/sources/off.ts), cut down to
 * what a diet log needs. Open Food Facts data is ODbL 1.0: every food it gives carries
 * `source: 'off'` and the app shows "Open Food Facts" beside it.
 *
 * API etiquette (openfoodfacts.github.io/openfoodfacts-server/api): a User-Agent that names the
 * app, at most 100 product reads a minute. Answers are kept in xquest.db (food_barcodes): a found
 * product for 30 days, a missing one for a day, so a shelf of scans does not ask twice.
 */

// ---------- GTIN: EAN-13, EAN-8, UPC-A, UPC-E ----------

export function gtinCheckDigit(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += (body.charCodeAt(body.length - 1 - i) - 48) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}
export function isValidGtin(code) {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false;
  return gtinCheckDigit(code.slice(0, -1)) === Number(code.at(-1));
}
/** An 8-digit UPC-E (number system, 6 digits, check) as its 12-digit UPC-A. */
export function expandUpcE(upce) {
  if (!/^[01]\d{7}$/.test(upce)) return null;
  const ns = upce[0], d = upce.slice(1, 7), check = upce[7], last = d[5];
  let body;
  if (last <= '2') body = d.slice(0, 2) + last + '0000' + d.slice(2, 5);
  else if (last === '3') body = d.slice(0, 3) + '00000' + d.slice(3, 5);
  else if (last === '4') body = d.slice(0, 4) + '00000' + d[4];
  else body = d.slice(0, 5) + '0000' + last;
  const upca = ns + body + check;
  return isValidGtin(upca) ? upca : null;
}
/** → { canonical, aliases } or null. UPC-A and EAN-13 become 13 digits; EAN-8 stays 8. */
export function normalizeBarcode(raw) {
  const digits = String(raw ?? '').replace(/[\s-]/g, '');
  if (!/^\d{8,14}$/.test(digits)) return null;
  if (digits.length === 8) {
    if (!isValidGtin(digits)) {
      const upca = expandUpcE(digits);
      return upca ? { canonical: '0' + upca, aliases: [upca, digits] } : null;
    }
    const upca = expandUpcE(digits);
    return { canonical: digits, aliases: upca ? ['0' + upca] : [] };
  }
  if (digits.length === 12) return isValidGtin(digits) ? { canonical: '0' + digits, aliases: [digits] } : null;
  if (digits.length === 13) return isValidGtin(digits) ? { canonical: digits, aliases: digits.startsWith('0') ? [digits.slice(1)] : [] } : null;
  if (digits.length === 14) return isValidGtin(digits) && digits.startsWith('0') ? normalizeBarcode(digits.slice(1)) : null;
  return null;
}

// ---------- an Open Food Facts product as a food ----------

/** OFF nutriment → [our key, factor from OFF's grams to our unit]. */
const OFF_MAP = {
  proteins: ['protein', 1], carbohydrates: ['carbs', 1], fat: ['fat', 1], fiber: ['fiber', 1], sugars: ['sugar', 1],
  'saturated-fat': ['saturated-fat', 1], cholesterol: ['cholesterol', 1e3],
  sodium: ['sodium', 1e3], potassium: ['potassium', 1e3], calcium: ['calcium', 1e3], iron: ['iron', 1e3],
  magnesium: ['magnesium', 1e3], zinc: ['zinc', 1e3], phosphorus: ['phosphorus', 1e3], copper: ['copper', 1e3],
  manganese: ['manganese', 1e3], selenium: ['selenium', 1e6], iodine: ['iodine', 1e6],
  'vitamin-a': ['vitamin-a', 1e6], 'vitamin-b1': ['vitamin-b1', 1e3], 'vitamin-b2': ['vitamin-b2', 1e3],
  'vitamin-pp': ['vitamin-b3', 1e3], 'pantothenic-acid': ['vitamin-b5', 1e3], 'vitamin-b6': ['vitamin-b6', 1e3],
  biotin: ['vitamin-b7', 1e6], 'vitamin-b9': ['folate', 1e6], 'vitamin-b12': ['vitamin-b12', 1e6],
  'vitamin-c': ['vitamin-c', 1e3], 'vitamin-d': ['vitamin-d', 1e6], 'vitamin-e': ['vitamin-e', 1e3],
  'vitamin-k': ['vitamin-k', 1e6], 'omega-3-fat': ['omega-3', 1], alcohol: ['alcohol', 1], caffeine: ['caffeine', 1e3],
};
const MACROS = ['protein', 'carbs', 'fat', 'fiber', 'sugar'];
export const OFF_FIELDS = 'code,product_name,product_name_en,generic_name,brands,nutriments,serving_quantity,serving_size,product_quantity_unit,quantity';

const numOf = v => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};
const round = (v, key) => {
  const d = key === 'kcal' ? 0 : v >= 10 ? 1 : v >= 1 ? 2 : 3;
  return Math.round(v * 10 ** d) / 10 ** d;
};
function readNutrients(nm, suffix) {
  const out = {};
  for (const [k, [key, f]] of Object.entries(OFF_MAP)) {
    const v = numOf(nm[k + suffix]);
    if (v !== null) out[key] = v * f;
  }
  const kcal = numOf(nm['energy-kcal' + suffix]);
  const kj = numOf(nm['energy-kj' + suffix]) ?? numOf(nm['energy' + suffix]);
  if (kcal !== null) out.kcal = kcal; else if (kj !== null) out.kcal = kj / 4.184;
  if (out.sodium === undefined) {
    const salt = numOf(nm['salt' + suffix]);
    if (salt !== null) out.sodium = salt / 2.5 * 1000;
  }
  return out;
}
const isLiquid = p => {
  const u = String(p.product_quantity_unit ?? '').toLowerCase();
  if (['ml', 'l', 'cl'].includes(u)) return true;
  if (['g', 'kg'].includes(u)) return false;
  return /\d\s*(ml|cl|dl|l)\b/i.test(String(p.quantity ?? ''));
};

/** An OFF product as a catalogue food (per 100 g or 100 ml); null without a name or numbers. */
export function foodFromOff(p, code) {
  if (!p || typeof p !== 'object') return null;
  const name = String(p.product_name || p.product_name_en || p.generic_name || '').trim().slice(0, 120);
  if (!name) return null;
  const nm = p.nutriments && typeof p.nutriments === 'object' ? p.nutriments : {};
  const per100 = readNutrients(nm, '_100g');
  const serving = numOf(p.serving_quantity);
  // A label with some values per serving only: those fill the per-100 gaps (openNutrition #89).
  if (serving > 0) for (const [k, v] of Object.entries(readNutrients(nm, '_serving'))) if (per100[k] === undefined) per100[k] = v * 100 / serving;
  if (per100.kcal === undefined && !MACROS.some(k => per100[k] !== undefined)) return null;
  const liquid = isLiquid(p);
  const food = {
    id: 'off:' + code, name, brand: String(p.brands || '').split(',')[0].trim().slice(0, 60) || null,
    source: 'off', barcode: code, per: liquid ? '100ml' : '100g',
    kcal: per100.kcal === undefined ? null : round(per100.kcal, 'kcal'),
  };
  for (const k of MACROS) food[k] = per100[k] === undefined ? null : round(per100[k], k);
  const n = {};
  for (const [k, v] of Object.entries(per100)) if (k !== 'kcal' && !MACROS.includes(k)) n[k] = round(v, k);
  food.n = n;
  food.portions = serving > 0 && serving <= 5000
    ? [{ label: String(p.serving_size || `${serving} ${liquid ? 'ml' : 'g'}`).trim().slice(0, 60), g: Math.round(serving * 10) / 10 }]
    : [];
  return food;
}

// ---------- the lookup, cached in xquest.db ----------

const FOUND_TTL = 30 * 86400000, MISSING_TTL = 86400000;

export function createBarcodeLookup({ db, fetchImpl = globalThis.fetch, userAgent = 'Liftboard (https://liftboard.xquest.dev)',
  base = 'https://world.openfoodfacts.org', timeoutMs = 8000, perMinute = 90, now = Date.now } = {}) {
  const sel = db.prepare('SELECT at, food FROM food_barcodes WHERE code = ?');
  const put = db.prepare(`INSERT INTO food_barcodes (code, at, food) VALUES (?, ?, ?)
    ON CONFLICT (code) DO UPDATE SET at = excluded.at, food = excluded.food`);
  let windowStart = 0, used = 0;
  const pending = new Map();   // the same code asked twice at once: one request

  const cached = code => {
    const row = sel.get(code);
    if (!row) return undefined;
    const food = row.food ? JSON.parse(row.food) : null;
    return now() - row.at < (food ? FOUND_TTL : MISSING_TTL) ? food : undefined;
  };
  async function ask(code) {
    const t = now();
    if (t - windowStart > 60000) { windowStart = t; used = 0; }
    if (++used > perMinute) throw Object.assign(new Error('Open Food Facts is busy, try again in a minute'), { status: 503, code: 'busy' });
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(`${base}/api/v2/product/${code}.json?fields=${OFF_FIELDS}`,
        { headers: { 'User-Agent': userAgent, Accept: 'application/json' }, signal: ctl.signal });
      if (r.status === 404) return { found: false };
      if (!r.ok) throw Object.assign(new Error(`Open Food Facts answered ${r.status}`), { status: 502, code: 'upstream' });
      const body = await r.json();
      if (body?.status !== 1 || !body.product) return { found: false };
      return { found: true, product: body.product };
    } catch (e) {
      if (e.status) throw e;
      throw Object.assign(new Error('Open Food Facts did not answer'), { status: 504, code: 'upstream' });
    } finally { clearTimeout(timer); }
  }

  /** → { food } with food null when nobody has that product; throws { status, code } on errors. */
  async function lookup(raw) {
    const bc = normalizeBarcode(raw);
    if (!bc) throw Object.assign(new Error('not a barcode: send the 8 to 14 digits under the bars'), { status: 400, code: 'invalid' });
    const keys = [bc.canonical, ...bc.aliases];
    for (const k of keys) { const c = cached(k); if (c !== undefined) return { food: c, cached: true }; }
    if (pending.has(bc.canonical)) return pending.get(bc.canonical);
    const job = (async () => {
      let food = null;
      for (const k of keys) {   // OFF files some under the 12-digit UPC, some under 13
        const a = await ask(k);
        if (a.found) { food = foodFromOff(a.product, bc.canonical); break; }
      }
      put.run(bc.canonical, now(), food ? JSON.stringify(food) : null);
      return { food, cached: false };
    })().finally(() => pending.delete(bc.canonical));
    pending.set(bc.canonical, job);
    return job;
  }
  return { lookup };
}
