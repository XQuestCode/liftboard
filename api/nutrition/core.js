/* Nutrition (xquest addition): food, water and supplements, one document per profile.
 *
 * Pure: no file, no clock unless passed. store.js reads and writes the document, routes.js serves
 * it to the app (session) and to scoped tokens (the MCP tools), both through applyOp().
 *
 * The document:
 *   { v: 1, rev, updated, tz,
 *     targets: { kcal, protein, carbs, fat, waterMl },          numbers or null
 *     supplements: [{ id, name, dose, unit, when, note, daily, active, created }],
 *     days: { 'YYYY-MM-DD': { food: [Food], water: [{ id, t, ml }], supps: [{ id, t, sid, dose }], note } } }
 *   Food: { id, t, meal, name, amount, kcal, protein, carbs, fat, note }
 *
 * It lives beside the synced profile instead of inside it on purpose: the profile's sync rules are
 * hand-copied between the app and the api, and keeping this out of them keeps upstream updates
 * merging cleanly. */
import crypto from 'node:crypto';

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const WHEN = ['any', 'morning', 'midday', 'evening', 'bedtime', 'pre-workout', 'post-workout', 'with-meal'];
export const UNITS = ['g', 'mg', 'mcg', 'ml', 'IU', 'capsule', 'tablet', 'scoop', 'serving'];
export const TARGET_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'waterMl'];
export const LIMITS = { food: 200, water: 100, supps: 100, supplements: 60, days: 3700, text: 120, note: 500, range: 400 };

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
  if (raw.days && typeof raw.days === 'object') {
    for (const [k, v] of Object.entries(raw.days)) {
      if (!DATE_RE.test(k) || !v || typeof v !== 'object') continue;
      d.days[k] = { food: Array.isArray(v.food) ? v.food : [], water: Array.isArray(v.water) ? v.water : [], supps: Array.isArray(v.supps) ? v.supps : [], note: typeof v.note === 'string' ? v.note : '' };
    }
  }
  return d;
}

const dayOf = (doc, date) => (doc.days[date] ||= { food: [], water: [], supps: [], note: '' });
const isEmptyDay = d => !d.food.length && !d.water.length && !d.supps.length && !d.note;
function tidy(doc, date) { if (doc.days[date] && isEmptyDay(doc.days[date])) delete doc.days[date]; }

function cleanFood(input, prev = null) {
  const f = prev ? { ...prev } : { id: newId(), t: 0, meal: 'snack', name: '', amount: '', kcal: null, protein: null, carbs: null, fat: null, note: '' };
  if (!prev || has(input, 'name')) { f.name = str(input.name); if (!f.name) throw bad('a food needs a name'); }
  if (has(input, 'meal')) { if (!MEALS.includes(input.meal)) throw bad(`meal must be one of ${MEALS.join(', ')}`); f.meal = input.meal; }
  if (has(input, 'amount')) f.amount = str(input.amount, 40);
  for (const k of ['kcal', 'protein', 'carbs', 'fat']) if (has(input, k)) f[k] = num(input[k], k, k === 'kcal' ? 20000 : 2000);
  if (has(input, 'note')) f.note = str(input.note, LIMITS.note);
  return f;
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
 */
export function applyOp(doc, op, now = Date.now()) {
  if (!op || typeof op !== 'object' || typeof op.op !== 'string') throw bad('an op is needed: { op: "addFood", ... }');
  if (validTz(op.tz) && op.op !== 'setTz') doc.tz = op.tz;
  switch (op.op) {
    case 'addFood': {
      const date = dateOf(doc, op.date, now);
      const day = dayOf(doc, date);
      if (day.food.length >= LIMITS.food) throw bad(`at most ${LIMITS.food} foods a day`, 'limit');
      const f = cleanFood(op); f.t = now;
      day.food.push(f);
      return { date, food: f };
    }
    case 'updateFood': {
      const date = dateOf(doc, op.date, now);
      const day = doc.days[date];
      const i = day ? day.food.findIndex(f => f.id === op.id) : -1;
      if (i < 0) throw new NutritionError(404, 'not-found', `no food ${op.id} on ${date}`);
      day.food[i] = cleanFood(op, day.food[i]);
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
export function dayView(doc, date) {
  const d = doc.days[date] || { food: [], water: [], supps: [], note: '' };
  const nameOf = sid => doc.supplements.find(s => s.id === sid)?.name || doc.removedSupplements?.[sid] || sid;
  const unitOf = sid => doc.supplements.find(s => s.id === sid)?.unit || '';
  const takenIds = new Set(d.supps.map(e => e.sid));
  return {
    date,
    food: [...d.food].sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal) || a.t - b.t),
    water: d.water,
    supplements: d.supps.map(e => ({ ...e, name: nameOf(e.sid), unit: unitOf(e.sid) })),
    note: d.note || '',
    totals: { kcal: sum(d.food, 'kcal'), protein: sum(d.food, 'protein'), carbs: sum(d.food, 'carbs'), fat: sum(d.food, 'fat'), waterMl: sum(d.water, 'ml'), foods: d.food.length },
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
  return { rev: doc.rev, today, tz: doc.tz, targets: { ...doc.targets }, supplements: doc.supplements.map(s => ({ ...s })), days };
}
