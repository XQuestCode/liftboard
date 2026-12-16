/* Nutrition (xquest addition): food, water and supplements, one document per profile.
 *
 * Pure: no file, no clock unless passed. store.js reads and writes the document, routes.js serves
 * it to the app (session) and to scoped tokens (the MCP tools), both through applyOp().
 *
 * The document:
 *   { v: 1, rev, updated, tz,
 *     targets: { kcal, protein, carbs, fat, waterMl },          numbers or null
 *     supplements: [{ id, name, dose, unit, when, note, daily, active, created }],
 *     nutrients: [Nutrient],                                     what else is tracked, see below
 *     days: { 'YYYY-MM-DD': { food: [Food], water: [{ id, t, ml }], supps: [{ id, t, sid, dose }], note } } }
 *   Food: { id, t, meal, name, amount, kcal, protein, carbs, fat, note, n: { <nutrient key>: amount } }
 *   A day may also have meals: { <breakfast|lunch|dinner|snack>: { photos: [Photo], note } }. The
 *     foods of a meal are the day's foods with that `meal`; this only adds what belongs to the meal
 *     as a whole: photos of the plate (at most 6) and a note.
 *   Photo: { hash, mime, size, width, height, t }  a file in the profile's uploads (api/media.js),
 *     uploaded before it is named here; referencedPhotos() keeps it from that folder's clean-up.
 *   Nutrient: { key, name, unit, group: 'main' | 'micro', target, kind: 'goal' | 'limit', active }
 *     The list the user and their AI add to and take from: caffeine beside the calories ('main'),
 *     micronutrients in their own section ('micro'). A food carries an amount for any of them, in
 *     the nutrient's unit. `target` is a daily amount to reach ('goal') or to stay under ('limit').
 *     A removed one keeps its name for the days that have it (removedNutrients).
 *
 * It lives beside the synced profile instead of inside it on purpose: the profile's sync rules are
 * hand-copied between the app and the api, and keeping this out of them keeps upstream updates
 * merging cleanly. */
import crypto from 'node:crypto';

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const WHEN = ['any', 'morning', 'midday', 'evening', 'bedtime', 'pre-workout', 'post-workout', 'with-meal'];
export const UNITS = ['g', 'mg', 'mcg', 'ml', 'IU', 'capsule', 'tablet', 'scoop', 'serving'];
export const TARGET_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'waterMl'];
export const MEAL_PHOTOS_MAX = 6;
export const PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
export const LIMITS = { food: 200, water: 100, supps: 100, supplements: 60, nutrients: 60, days: 3700, text: 120, note: 500, range: 400 };
export const NUTRIENT_GROUPS = ['main', 'micro'];
export const NUTRIENT_KINDS = ['goal', 'limit'];
// What a new profile tracks. Caffeine beside the calories, with the common 400 mg a day as a
// limit; the micronutrients without targets, for the user or their AI to set. All removable.
export const DEFAULT_NUTRIENTS = [
  { key: 'caffeine', name: 'Caffeine', unit: 'mg', group: 'main', target: 400, kind: 'limit' },
  { key: 'sodium', name: 'Sodium', unit: 'mg', group: 'micro', target: null, kind: 'limit' },
  { key: 'potassium', name: 'Potassium', unit: 'mg', group: 'micro', target: null, kind: 'goal' },
  { key: 'calcium', name: 'Calcium', unit: 'mg', group: 'micro', target: null, kind: 'goal' },
  { key: 'iron', name: 'Iron', unit: 'mg', group: 'micro', target: null, kind: 'goal' },
  { key: 'magnesium', name: 'Magnesium', unit: 'mg', group: 'micro', target: null, kind: 'goal' },
  { key: 'zinc', name: 'Zinc', unit: 'mg', group: 'micro', target: null, kind: 'goal' },
  { key: 'vitamin-c', name: 'Vitamin C', unit: 'mg', group: 'micro', target: null, kind: 'goal' },
  { key: 'vitamin-d', name: 'Vitamin D', unit: 'mcg', group: 'micro', target: null, kind: 'goal' },
  { key: 'vitamin-b12', name: 'Vitamin B12', unit: 'mcg', group: 'micro', target: null, kind: 'goal' },
].map(n => ({ ...n, active: true }));

export class NutritionError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const bad = (message, code = 'invalid') => new NutritionError(400, code, message);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const newId = () => crypto.randomBytes(6).toString('base64url');
const str = (v, max = LIMITS.text) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
/** A number in range, rounded to one decimal; null for nothing; throws for nonsense. */
function num(v, name, max = 100000) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) throw bad(`${name} must be a number from 0 to ${max}`);
  return Math.round(n * 10) / 10;
}
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** Today as YYYY-MM-DD in `tz` (an IANA zone), UTC if it is not one. */
export function todayIn(tz, now = Date.now()) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now)); }
  catch { return new Date(now).toISOString().slice(0, 10); }
}
export function validTz(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}
/** The date an op names, or today in the profile's zone. */
function dateOf(doc, v, now) {
  if (v === undefined || v === null || v === '' || v === 'today') return todayIn(doc.tz, now);
  if (typeof v !== 'string' || !DATE_RE.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) throw bad('date must be YYYY-MM-DD');
  return v;
}
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

export function emptyDoc() {
  return {
    v: 1, rev: 0, updated: 0, tz: null,
    targets: { kcal: null, protein: null, carbs: null, fat: null, waterMl: 3000 },
    // Creatine to start with: it was asked for by name. Removable like any other.
    supplements: [{ id: 'creatine', name: 'Creatine monohydrate', dose: 5, unit: 'g', when: 'any', note: '', daily: true, active: true, created: 0 }],
    nutrients: DEFAULT_NUTRIENTS.map(n => ({ ...n })),
    days: {},
  };
}

/** A stored document made safe to work on (a hand-edited or older file never crashes a read). */
export function normalize(raw) {
  const d = emptyDoc();
  if (!raw || typeof raw !== 'object') return d;
  d.rev = Number.isInteger(raw.rev) ? raw.rev : 0;
  d.updated = Number(raw.updated) || 0;
  d.tz = validTz(raw.tz) ? raw.tz : null;
  if (raw.targets && typeof raw.targets === 'object') for (const k of TARGET_KEYS) if (has(raw.targets, k)) d.targets[k] = Number.isFinite(raw.targets[k]) ? raw.targets[k] : null;
  if (Array.isArray(raw.supplements)) d.supplements = raw.supplements.filter(s => s && typeof s.id === 'string' && typeof s.name === 'string');
  if (raw.removedSupplements && typeof raw.removedSupplements === 'object') {
    d.removedSupplements = Object.fromEntries(Object.entries(raw.removedSupplements).filter(([, v]) => typeof v === 'string'));
  }
  // A document from before nutrients were tracked starts with the defaults; one that has a list,
  // even an empty one, keeps it.
  if (Array.isArray(raw.nutrients)) d.nutrients = raw.nutrients.filter(n => n && typeof n.key === 'string' && typeof n.name === 'string').map(n => ({
    key: n.key, name: n.name, unit: typeof n.unit === 'string' ? n.unit : '', group: NUTRIENT_GROUPS.includes(n.group) ? n.group : 'micro',
    target: Number.isFinite(n.target) ? n.target : null, kind: NUTRIENT_KINDS.includes(n.kind) ? n.kind : 'goal', active: n.active !== false,
  }));
  if (raw.removedNutrients && typeof raw.removedNutrients === 'object') {
    d.removedNutrients = Object.fromEntries(Object.entries(raw.removedNutrients).filter(([, v]) => v && typeof v.name === 'string'));
  }
  if (raw.days && typeof raw.days === 'object') {
    for (const [k, v] of Object.entries(raw.days)) {
      if (!DATE_RE.test(k) || !v || typeof v !== 'object') continue;
      d.days[k] = { food: Array.isArray(v.food) ? v.food : [], water: Array.isArray(v.water) ? v.water : [], supps: Array.isArray(v.supps) ? v.supps : [], note: typeof v.note === 'string' ? v.note : '' };
      if (v.meals && typeof v.meals === 'object') {
        const meals = {};
        for (const m of MEALS) {
          const e = v.meals[m];
          if (!e || typeof e !== 'object') continue;
          const photos = (Array.isArray(e.photos) ? e.photos : []).map(x => { try { return cleanPhoto(x); } catch { return null; } }).filter(Boolean).slice(0, MEAL_PHOTOS_MAX);
          const note = typeof e.note === 'string' ? e.note : '';
          if (photos.length || note) meals[m] = { photos, note };
        }
        if (Object.keys(meals).length) d.days[k].meals = meals;
      }
    }
  }
  return d;
}

const dayOf = (doc, date) => (doc.days[date] ||= { food: [], water: [], supps: [], note: '' });
const isEmptyDay = d => !d.food.length && !d.water.length && !d.supps.length && !d.note && !d.meals;
function tidy(doc, date) {
  const d = doc.days[date];
  if (!d) return;
  if (d.meals) {
    for (const [m, e] of Object.entries(d.meals)) if (!e.photos.length && !e.note) delete d.meals[m];
    if (!Object.keys(d.meals).length) delete d.meals;
  }
  if (isEmptyDay(d)) delete doc.days[date];
}
const mealOf = (day, meal) => ((day.meals ||= {})[meal] ||= { photos: [], note: '' });
function checkMeal(meal) {
  if (!MEALS.includes(meal)) throw bad(`meal must be one of ${MEALS.join(', ')}`);
  return meal;
}

/** A photo as a meal keeps it, or throws. Only the fields below; the file must already be uploaded. */
export function cleanPhoto(p) {
  if (!p || typeof p !== 'object') throw bad('a photo is { hash, mime, size, width, height }');
  const hash = String(p.hash || '');
  if (!/^[0-9a-f]{64}$/.test(hash)) throw bad('photo.hash must be the sha256 of the uploaded file (64 lowercase hex)');
  if (!PHOTO_MIMES.includes(p.mime)) throw bad(`photo.mime must be one of ${PHOTO_MIMES.join(', ')}`);
  const int = (v, name, max) => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > max) throw bad(`photo.${name} must be a whole number from 1 to ${max}`); return n; };
  return { hash, mime: p.mime, size: int(p.size, 'size', 50 * 1024 * 1024), width: int(p.width, 'width', 16384), height: int(p.height, 'height', 16384), t: Number.isFinite(p.t) && p.t > 0 ? Math.round(p.t) : 0 };
}

/** Every photo hash any day of the document names: what the uploads clean-up must keep. */
export function referencedPhotos(doc) {
  const out = new Set();
  for (const d of Object.values(doc?.days || {})) for (const e of Object.values(d.meals || {})) for (const p of e.photos || []) out.add(p.hash);
  return out;
}
/** The photos named by a list of ops, so the caller can check their files are there first. */
export function photosInOps(ops) {
  const out = [];
  for (const o of Array.isArray(ops) ? ops : [ops]) {
    if (!o || typeof o !== 'object') continue;
    if (o.op === 'addMealPhoto' && o.photo) out.push(o.photo);
    if (o.op === 'logMeal') for (const p of Array.isArray(o.photos) ? o.photos : o.photo ? [o.photo] : []) out.push(p);
  }
  return out.filter(p => p && typeof p === 'object' && typeof p.hash === 'string');
}
function addPhotos(day, meal, list, now) {
  const e = mealOf(day, meal);
  const added = [];
  for (const raw of list) {
    const p = cleanPhoto(raw);
    if (e.photos.some(x => x.hash === p.hash)) continue;
    if (e.photos.length >= MEAL_PHOTOS_MAX) throw bad(`at most ${MEAL_PHOTOS_MAX} photos a meal`, 'limit');
    if (!p.t) p.t = now;
    e.photos.push(p); added.push(p);
  }
  return added;
}

/** A tracked nutrient by key or name (any case), or null. */
export function findNutrient(doc, ref) {
  if (typeof ref !== 'string' || !ref.trim()) return null;
  const want = ref.trim().toLowerCase();
  return doc.nutrients.find(n => n.key === want) || doc.nutrients.find(n => n.name.toLowerCase() === want)
    || doc.nutrients.find(n => n.key === slug(want)) || null;
}
const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** A food's nutrient amounts: `input` ({ key or name: amount, null to clear }) over `prev`. */
function cleanNutrientAmounts(doc, input, prev = {}) {
  if (input === null || input === undefined) return { ...prev };
  if (typeof input !== 'object' || Array.isArray(input)) throw bad('nutrients must be an object, e.g. { "caffeine": 95 }');
  const out = { ...prev };
  for (const [ref, v] of Object.entries(input)) {
    const n = findNutrient(doc, ref);
    if (!n) throw bad(`"${ref}" is not tracked. Tracked: ${doc.nutrients.map(x => x.key).join(', ') || 'nothing'}. Add it first (saveNutrient).`, 'unknown-nutrient');
    const amount = num(v, n.name, 100000);
    if (amount === null) delete out[n.key]; else out[n.key] = amount;
  }
  return out;
}

function cleanFood(input, prev = null, doc = null) {
  const f = prev ? { ...prev } : { id: newId(), t: 0, meal: 'snack', name: '', amount: '', kcal: null, protein: null, carbs: null, fat: null, note: '' };
  if (!prev || has(input, 'name')) { f.name = str(input.name); if (!f.name) throw bad('a food needs a name'); }
  if (has(input, 'meal')) { if (!MEALS.includes(input.meal)) throw bad(`meal must be one of ${MEALS.join(', ')}`); f.meal = input.meal; }
  if (has(input, 'amount')) f.amount = str(input.amount, 40);
  for (const k of ['kcal', 'protein', 'carbs', 'fat']) if (has(input, k)) f[k] = num(input[k], k, k === 'kcal' ? 20000 : 2000);
  if (has(input, 'note')) f.note = str(input.note, LIMITS.note);
  // Where the numbers came from: a catalogue food (usda:…, off:…) and the grams eaten, so the
  // app can offer it again and the reports can name good sources. Null clears it.
  if (has(input, 'ref')) {
    const r = input.ref;
    if (r === null) delete f.ref;
    else {
      const id = typeof r?.id === 'string' && /^(usda|off):[0-9A-Za-z_-]{1,40}$/.test(r.id) ? r.id : null;
      if (!id) throw bad('ref must be { id: "usda:…" or "off:…", g }');
      f.ref = { id, g: num(r.g, 'ref.g', 10000) };
    }
  }
  if (doc && has(input, 'nutrients')) {
    const n = cleanNutrientAmounts(doc, input.nutrients, f.n || {});
    if (Object.keys(n).length) f.n = n; else delete f.n;
  }
  return f;
}

function cleanNutrient(input, prev = null) {
  const n = prev ? { ...prev } : { key: '', name: '', unit: 'mg', group: 'micro', target: null, kind: 'goal', active: true };
  if (!prev || has(input, 'name')) { n.name = str(input.name, 40); if (!n.name) throw bad('a nutrient needs a name'); }
  if (has(input, 'unit')) { const u = str(input.unit, 12); if (!u) throw bad('unit is empty, e.g. mg, mcg, g'); n.unit = UNITS.find(x => x.toLowerCase() === u.toLowerCase()) || u; }
  if (has(input, 'group')) { if (!NUTRIENT_GROUPS.includes(input.group)) throw bad(`group must be one of ${NUTRIENT_GROUPS.join(', ')}`); n.group = input.group; }
  if (has(input, 'kind')) { if (!NUTRIENT_KINDS.includes(input.kind)) throw bad(`kind must be one of ${NUTRIENT_KINDS.join(', ')}`); n.kind = input.kind; }
  if (has(input, 'target')) n.target = num(input.target, 'target', 100000);
  if (has(input, 'active')) n.active = !!input.active;
  return n;
}

function findSupplement(doc, ref) {
  if (typeof ref !== 'string' || !ref.trim()) return null;
  const want = ref.trim().toLowerCase();
  return doc.supplements.find(s => s.id === ref) || doc.supplements.find(s => s.name.toLowerCase() === want)
    || doc.supplements.find(s => s.name.toLowerCase().includes(want)) || null;
}

function cleanSupplement(input, prev = null) {
  const s = prev ? { ...prev } : { id: newId(), name: '', dose: null, unit: 'g', when: 'any', note: '', daily: true, active: true, created: 0 };
  if (!prev || has(input, 'name')) { s.name = str(input.name, 60); if (!s.name) throw bad('a supplement needs a name'); }
  if (has(input, 'dose')) s.dose = num(input.dose, 'dose', 100000);
  if (has(input, 'unit')) { const u = str(input.unit, 12); if (!u) throw bad('unit is empty'); s.unit = UNITS.find(x => x.toLowerCase() === u.toLowerCase()) || u; }
  if (has(input, 'when')) { if (!WHEN.includes(input.when)) throw bad(`when must be one of ${WHEN.join(', ')}`); s.when = input.when; }
  if (has(input, 'note')) s.note = str(input.note, LIMITS.note);
  if (has(input, 'daily')) s.daily = !!input.daily;
  if (has(input, 'active')) s.active = !!input.active;
  return s;
}

/**
 * One change. Mutates `doc` (a normalize()d copy) and returns what the caller is told.
 *   addFood { date?, meal?, name, amount?, kcal?, protein?, carbs?, fat?, note? }
 *   updateFood { date, id, ...fields }      removeEntry { date, id }   (food, water or a taken supplement)
 *   addWater { date?, ml }                  takeSupplement { date?, supplement (id or name), dose? }
 *   untakeSupplement { date?, supplement }  setDayNote { date?, note }
 *   setTargets { kcal?, protein?, carbs?, fat?, waterMl? }   (null clears one)
 *   saveSupplement { id?, name?, dose?, unit?, when?, note?, daily?, active? }   (no id: a new one)
 *   removeSupplement { id }                 setTz { tz }
 *   saveNutrient { key?, name?, unit?, group?, target?, kind?, active? }   (no key: a new one, named)
 *   removeNutrient { key }
 *   addFood and updateFood also take nutrients: { <key or name>: amount, ... } (null clears one)
 *   logMeal { date?, meal, foods: [{ name, amount?, kcal?, ... }], photos?: [Photo], note? }
 *                                           several foods eaten together, in one go
 *   addMealPhoto { date?, meal, photo }     removeMealPhoto { date?, meal?, hash }
 *   setMealNote { date?, meal, note }       copyMeal { from, meal, date?, toMeal? }  (foods only)
 */
export function applyOp(doc, op, now = Date.now()) {
  if (!op || typeof op !== 'object' || typeof op.op !== 'string') throw bad('an op is needed: { op: "addFood", ... }');
  if (validTz(op.tz) && op.op !== 'setTz') doc.tz = op.tz;
  switch (op.op) {
    case 'addFood': {
      const date = dateOf(doc, op.date, now);
      const day = dayOf(doc, date);
      if (day.food.length >= LIMITS.food) throw bad(`at most ${LIMITS.food} foods a day`, 'limit');
      const f = cleanFood(op, null, doc); f.t = now;
      day.food.push(f);
      return { date, food: f };
    }
    case 'logMeal': {
      const date = dateOf(doc, op.date, now);
      const meal = checkMeal(op.meal);
      const foods = Array.isArray(op.foods) ? op.foods : [];
      const photos = Array.isArray(op.photos) ? op.photos : op.photo ? [op.photo] : [];
      if (!foods.length && !photos.length) throw bad('a meal needs foods or a photo');
      const day = dayOf(doc, date);
      if (day.food.length + foods.length > LIMITS.food) throw bad(`at most ${LIMITS.food} foods a day`, 'limit');
      const added = foods.map((input, i) => {
        if (!input || typeof input !== 'object') throw bad(`foods[${i}] must be an object`);
        const f = cleanFood({ ...input, meal }, null, doc); f.t = now;
        return f;
      });
      day.food.push(...added);
      const pics = addPhotos(day, meal, photos, now);
      if (has(op, 'note')) mealOf(day, meal).note = str(op.note, LIMITS.note);
      tidy(doc, date);
      return { date, meal, foods: added, photos: pics };
    }
    case 'addMealPhoto': {
      const date = dateOf(doc, op.date, now);
      const meal = checkMeal(op.meal);
      const [photo] = addPhotos(dayOf(doc, date), meal, [op.photo], now);
      tidy(doc, date);
      return { date, meal, photo: photo || null };
    }
    case 'removeMealPhoto': {
      const date = dateOf(doc, op.date, now);
      const day = doc.days[date];
      for (const m of op.meal ? [checkMeal(op.meal)] : MEALS) {
        const e = day?.meals?.[m];
        const i = e ? e.photos.findIndex(p => p.hash === op.hash) : -1;
        if (i >= 0) { const [gone] = e.photos.splice(i, 1); tidy(doc, date); return { date, meal: m, removed: gone }; }
      }
      throw new NutritionError(404, 'not-found', `no photo ${op.hash} on ${date}`);
    }
    case 'setMealNote': {
      const date = dateOf(doc, op.date, now);
      const meal = checkMeal(op.meal);
      mealOf(dayOf(doc, date), meal).note = str(op.note, LIMITS.note);
      tidy(doc, date);
      return { date, meal, note: doc.days[date]?.meals?.[meal]?.note || '' };
    }
    case 'copyMeal': {
      const from = dateOf(doc, op.from, now);
      const meal = checkMeal(op.meal);
      const to = checkMeal(op.toMeal || meal);
      const date = dateOf(doc, op.date, now);
      const src = (doc.days[from]?.food || []).filter(f => f.meal === meal);
      if (!src.length) throw new NutritionError(404, 'not-found', `nothing logged for ${meal} on ${from}`);
      const day = dayOf(doc, date);
      if (day.food.length + src.length > LIMITS.food) throw bad(`at most ${LIMITS.food} foods a day`, 'limit');
      const added = src.map(f => ({ ...structuredClone(f), id: newId(), t: now, meal: to }));
      day.food.push(...added);
      return { date, meal: to, foods: added };
    }
    case 'updateFood': {
      const date = dateOf(doc, op.date, now);
      const day = doc.days[date];
      const i = day ? day.food.findIndex(f => f.id === op.id) : -1;
      if (i < 0) throw new NutritionError(404, 'not-found', `no food ${op.id} on ${date}`);
      day.food[i] = cleanFood(op, day.food[i], doc);
      return { date, food: day.food[i] };
    }
    case 'removeEntry': {
      const date = dateOf(doc, op.date, now);
      const day = doc.days[date];
      for (const list of ['food', 'water', 'supps']) {
        const i = day ? day[list].findIndex(e => e.id === op.id) : -1;
        if (i >= 0) { const [gone] = day[list].splice(i, 1); tidy(doc, date); return { date, removed: { kind: list, ...gone } }; }
      }
      throw new NutritionError(404, 'not-found', `no entry ${op.id} on ${date}`);
    }
    case 'addWater': {
      const date = dateOf(doc, op.date, now);
      const ml = num(op.ml, 'ml', 5000);
      if (!ml) throw bad('ml must be more than 0');
      const day = dayOf(doc, date);
      if (day.water.length >= LIMITS.water) throw bad(`at most ${LIMITS.water} water entries a day`, 'limit');
      const w = { id: newId(), t: now, ml };
      day.water.push(w);
      return { date, water: w };
    }
    case 'takeSupplement': {
      const date = dateOf(doc, op.date, now);
      const s = findSupplement(doc, op.supplement ?? op.sid);
      if (!s) throw new NutritionError(404, 'not-found', `no supplement "${op.supplement ?? op.sid}": add it first (saveSupplement)`);
      const day = dayOf(doc, date);
      if (day.supps.length >= LIMITS.supps) throw bad(`at most ${LIMITS.supps} supplement entries a day`, 'limit');
      const e = { id: newId(), t: now, sid: s.id, dose: has(op, 'dose') && op.dose !== null ? num(op.dose, 'dose') : s.dose };
      day.supps.push(e);
      return { date, taken: { ...e, name: s.name, unit: s.unit } };
    }
    case 'untakeSupplement': {
      const date = dateOf(doc, op.date, now);
      const s = findSupplement(doc, op.supplement ?? op.sid);
      const day = doc.days[date];
      const i = s && day ? day.supps.map(e => e.sid).lastIndexOf(s.id) : -1;
      if (i < 0) throw new NutritionError(404, 'not-found', `nothing taken to undo on ${date}`);
      const [gone] = day.supps.splice(i, 1); tidy(doc, date);
      return { date, removed: { kind: 'supps', ...gone } };
    }
    case 'setDayNote': {
      const date = dateOf(doc, op.date, now);
      dayOf(doc, date).note = str(op.note, LIMITS.note); tidy(doc, date);
      return { date, note: doc.days[date]?.note || '' };
    }
    case 'setTargets': {
      for (const k of TARGET_KEYS) if (has(op, k)) doc.targets[k] = num(op[k], k, k === 'waterMl' ? 20000 : k === 'kcal' ? 20000 : 2000);
      return { targets: { ...doc.targets } };
    }
    case 'saveSupplement': {
      if (op.id) {
        const i = doc.supplements.findIndex(s => s.id === op.id);
        if (i < 0) throw new NutritionError(404, 'not-found', `no supplement ${op.id}`);
        doc.supplements[i] = cleanSupplement(op, doc.supplements[i]);
        return { supplement: doc.supplements[i] };
      }
      if (doc.supplements.length >= LIMITS.supplements) throw bad(`at most ${LIMITS.supplements} supplements`, 'limit');
      const s = cleanSupplement(op); s.created = now;
      if (doc.supplements.some(x => x.name.toLowerCase() === s.name.toLowerCase())) throw new NutritionError(409, 'exists', `"${s.name}" is already on the list: change it with its id instead`);
      doc.supplements.push(s);
      return { supplement: s };
    }
    case 'removeSupplement': {
      const i = doc.supplements.findIndex(s => s.id === op.id);
      if (i < 0) throw new NutritionError(404, 'not-found', `no supplement ${op.id}`);
      // What was taken stays in the log, under the name it had (see view()).
      const [gone] = doc.supplements.splice(i, 1);
      (doc.removedSupplements ||= {})[gone.id] = gone.name;
      return { removed: gone };
    }
    case 'saveNutrient': {
      // An existing one by key (or name); otherwise a new one, named.
      const prev = op.key ? findNutrient(doc, op.key) : null;
      if (op.key && !prev && !op.name) throw new NutritionError(404, 'not-found', `no nutrient ${op.key}`);
      if (prev) {
        const i = doc.nutrients.indexOf(prev);
        doc.nutrients[i] = cleanNutrient(op, prev);
        const clash = doc.nutrients.find((x, j) => j !== i && x.name.toLowerCase() === doc.nutrients[i].name.toLowerCase());
        if (clash) throw new NutritionError(409, 'exists', `"${clash.name}" is already tracked`);
        return { nutrient: doc.nutrients[i] };
      }
      if (doc.nutrients.length >= LIMITS.nutrients) throw bad(`at most ${LIMITS.nutrients} nutrients`, 'limit');
      const n = cleanNutrient(op);
      if (findNutrient(doc, n.name)) throw new NutritionError(409, 'exists', `"${n.name}" is already tracked: change it with its key instead`);
      // A name taken back after it was removed gets its old key again, so its old days count again.
      const back = Object.entries(doc.removedNutrients || {}).find(([, v]) => v.name.toLowerCase() === n.name.toLowerCase());
      let key = back ? back[0] : slug(op.key || n.name) || 'n-' + newId().toLowerCase();
      while (doc.nutrients.some(x => x.key === key)) key += '-2';
      n.key = key;
      if (back) delete doc.removedNutrients[key];
      doc.nutrients.push(n);
      return { nutrient: n };
    }
    case 'removeNutrient': {
      const n = findNutrient(doc, op.key ?? op.name);
      if (!n) throw new NutritionError(404, 'not-found', `no nutrient ${op.key ?? op.name}`);
      // Amounts already logged stay on their foods, under the name it had (see dayView()).
      doc.nutrients.splice(doc.nutrients.indexOf(n), 1);
      (doc.removedNutrients ||= {})[n.key] = { name: n.name, unit: n.unit };
      return { removed: n };
    }
    case 'setTz': {
      if (!validTz(op.tz)) throw bad('tz must be an IANA time zone, e.g. Australia/Sydney');
      doc.tz = op.tz;
      return { tz: doc.tz };
    }
    default: throw bad(`unknown op "${op.op}"`);
  }
}

const sum = (list, k) => Math.round(list.reduce((n, e) => n + (Number(e[k]) || 0), 0) * 10) / 10;
/** A day with its totals, and the daily supplements still to take. */
function nutrientTotals(doc, foods) {
  const out = {};
  for (const n of doc.nutrients) out[n.key] = 0;
  for (const f of foods) for (const [k, v] of Object.entries(f.n || {})) out[k] = (out[k] || 0) + (Number(v) || 0);
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 10) / 10;
  return out;
}
export function dayView(doc, date) {
  const d = doc.days[date] || { food: [], water: [], supps: [], note: '' };
  const nameOf = sid => doc.supplements.find(s => s.id === sid)?.name || doc.removedSupplements?.[sid] || sid;
  const unitOf = sid => doc.supplements.find(s => s.id === sid)?.unit || '';
  const takenIds = new Set(d.supps.map(e => e.sid));
  const food = [...d.food].sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal) || a.t - b.t);
  // Each meal with something in it: its foods, its photos and note, its own totals.
  const meals = MEALS.map(meal => {
    const foods = food.filter(f => f.meal === meal);
    const e = d.meals?.[meal] || { photos: [], note: '' };
    return { meal, foods, photos: e.photos, note: e.note,
      totals: { kcal: sum(foods, 'kcal'), protein: sum(foods, 'protein'), carbs: sum(foods, 'carbs'), fat: sum(foods, 'fat') } };
  }).filter(m => m.foods.length || m.photos.length || m.note);
  return {
    date,
    food,
    meals,
    water: d.water,
    supplements: d.supps.map(e => ({ ...e, name: nameOf(e.sid), unit: unitOf(e.sid) })),
    note: d.note || '',
    totals: { kcal: sum(d.food, 'kcal'), protein: sum(d.food, 'protein'), carbs: sum(d.food, 'carbs'), fat: sum(d.food, 'fat'), waterMl: sum(d.water, 'ml'), foods: d.food.length, nutrients: nutrientTotals(doc, d.food) },
    due: doc.supplements.filter(s => s.active && s.daily && !takenIds.has(s.id)).map(s => ({ id: s.id, name: s.name, dose: s.dose, unit: s.unit, when: s.when })),
  };
}

/** What a read answers: targets, supplements and each day from `from` to `to` (newest first). */
export function view(doc, { from, to, now = Date.now() } = {}) {
  const today = todayIn(doc.tz, now);
  const end = typeof to === 'string' && DATE_RE.test(to) ? to : today;
  let start = typeof from === 'string' && DATE_RE.test(from) ? from : addDays(end, -6);
  if (start > end) start = end;
  if (Date.parse(end) - Date.parse(start) > LIMITS.range * 86400000) start = addDays(end, -LIMITS.range);
  const days = [];
  for (let d = end; d >= start; d = addDays(d, -1)) days.push(dayView(doc, d));
  return {
    rev: doc.rev, today, tz: doc.tz, targets: { ...doc.targets }, supplements: doc.supplements.map(s => ({ ...s })),
    nutrients: doc.nutrients.map(n => ({ ...n })), removedNutrients: { ...(doc.removedNutrients || {}) }, days,
  };
}
