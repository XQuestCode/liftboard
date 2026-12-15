// xquest: the nutrition document (api/nutrition/core.js, store.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalize, applyOp, view, dayView, todayIn, NutritionError, referencedPhotos } from '../nutrition/core.js';
import { createNutritionStore } from '../nutrition/store.js';
import { openXquestDb } from '../xquest/db.js';

const NOW = Date.parse('2026-12-12T10:00:00Z');
const fresh = () => normalize(null);

test('starts with creatine and a water target', () => {
  const v = view(fresh(), { now: NOW });
  assert.equal(v.supplements[0].name, 'Creatine monohydrate');
  assert.equal(v.targets.waterMl, 3000);
  assert.equal(v.days.length, 7);
  assert.equal(v.days[0].date, '2026-12-12');
  assert.deepEqual(v.days[0].due.map(s => s.id), ['creatine']);
});

test('food, water and supplements add up per day', () => {
  const d = fresh();
  applyOp(d, { op: 'addFood', date: '2026-12-12', meal: 'breakfast', name: 'Oats', amount: '80 g', kcal: 300, protein: 10.5, carbs: 54, fat: 6 }, NOW);
  applyOp(d, { op: 'addFood', date: '2026-12-12', name: 'Chicken', kcal: 250, protein: 46 }, NOW);
  applyOp(d, { op: 'addWater', date: '2026-12-12', ml: 500 }, NOW);
  applyOp(d, { op: 'addWater', date: '2026-12-12', ml: 250 }, NOW);
  applyOp(d, { op: 'takeSupplement', date: '2026-12-12', supplement: 'creatine' }, NOW);
  const day = view(d, { from: '2026-12-12', to: '2026-12-12', now: NOW }).days[0];
  const { nutrients, ...rest } = day.totals;
  assert.deepEqual(rest, { kcal: 550, protein: 56.5, carbs: 54, fat: 6, waterMl: 750, foods: 2 });
  assert.equal(nutrients.caffeine, 0);
  assert.equal(day.due.length, 0);
  assert.equal(day.supplements[0].dose, 5);
  assert.equal(day.food[0].name, 'Oats');
});

test('a supplement is found by name, removed ones keep their name in the log', () => {
  const d = fresh();
  const { supplement } = applyOp(d, { op: 'saveSupplement', name: 'Vitamin D3', dose: 2000, unit: 'iu', when: 'morning' }, NOW);
  assert.equal(supplement.unit, 'IU');
  applyOp(d, { op: 'takeSupplement', date: '2026-12-12', supplement: 'vitamin d' }, NOW);
  applyOp(d, { op: 'removeSupplement', id: supplement.id }, NOW);
  const day = view(d, { from: '2026-12-12', to: '2026-12-12', now: NOW }).days[0];
  assert.equal(day.supplements[0].name, 'Vitamin D3');
  assert.throws(() => applyOp(d, { op: 'saveSupplement', name: 'creatine monohydrate' }, NOW), e => e.code === 'exists');
});

test('updates, removals and bad input', () => {
  const d = fresh();
  const { food } = applyOp(d, { op: 'addFood', date: '2026-12-11', name: 'Rice', kcal: 200 }, NOW);
  applyOp(d, { op: 'updateFood', date: '2026-12-11', id: food.id, kcal: 260, meal: 'dinner' }, NOW);
  assert.equal(d.days['2026-12-11'].food[0].kcal, 260);
  assert.equal(d.days['2026-12-11'].food[0].name, 'Rice');
  applyOp(d, { op: 'removeEntry', date: '2026-12-11', id: food.id }, NOW);
  assert.equal(d.days['2026-12-11'], undefined);
  for (const op of [{ op: 'addFood', name: '' }, { op: 'addFood', name: 'x', kcal: -1 }, { op: 'addWater', ml: 0 }, { op: 'addFood', name: 'x', date: '12/12/2026' }, { op: 'nope' }, { op: 'addFood', name: 'x', meal: 'brunch' }]) {
    assert.throws(() => applyOp(d, op, NOW), NutritionError);
  }
  applyOp(d, { op: 'setTargets', kcal: 2600, protein: 180, waterMl: null }, NOW);
  assert.deepEqual(d.targets, { kcal: 2600, protein: 180, carbs: null, fat: null, waterMl: null });
});

test('today follows the profile time zone', () => {
  const d = fresh();
  applyOp(d, { op: 'setTz', tz: 'Australia/Sydney' }, NOW);
  // 10:00 UTC on the 12th is 21:00 on the 12th in Sydney; 14:00 UTC is already the 13th there.
  const late = Date.parse('2026-12-12T14:00:00Z');
  assert.equal(todayIn(d.tz, late), '2026-12-13');
  const { date } = applyOp(d, { op: 'addWater', ml: 300 }, late);
  assert.equal(date, '2026-12-13');
});

test('the store keeps the log in xquest.db and applies ops all or nothing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nutri-'));
  const store = createNutritionStore(openXquestDb(dir), { dataDir: dir });
  const out = store.apply('u1', [{ op: 'addWater', date: '2026-12-12', ml: 400 }, { op: 'takeSupplement', date: '2026-12-12', supplement: 'Creatine' }], NOW);
  assert.equal(out.rev, 1);
  assert.throws(() => store.apply('u1', [{ op: 'addWater', date: '2026-12-12', ml: 100 }, { op: 'addFood', name: '' }], NOW));
  const day = store.get('u1', { from: '2026-12-12', to: '2026-12-12', now: NOW }).days[0];
  assert.equal(day.totals.waterMl, 400);
  assert.equal(fs.statSync(path.join(dir, 'xquest.db')).mode & 0o777, 0o600);
  assert.throws(() => store.get('../etc'), NutritionError);
  // A removed supplement keeps its name in the log after a write and a read back.
  const { results: [{ supplement }] } = store.apply('u1', { op: 'saveSupplement', name: 'Zinc', dose: 15, unit: 'mg' }, NOW);
  store.apply('u1', { op: 'takeSupplement', date: '2026-12-12', supplement: 'Zinc' }, NOW);
  store.apply('u1', { op: 'removeSupplement', id: supplement.id }, NOW);
  store.apply('u1', { op: 'addWater', date: '2026-12-12', ml: 100 }, NOW);
  assert.deepEqual(store.get('u1', { from: '2026-12-12', to: '2026-12-12', now: NOW }).days[0].supplements.map(s => s.name), ['Creatine monohydrate', 'Zinc']);
  store.remove('u1');
  assert.equal(store.get('u1').rev, 0);
});

test('old per-profile JSON files are taken into the database once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nutri-'));
  fs.mkdirSync(path.join(dir, 'nutrition'));
  const doc = normalize(null);
  applyOp(doc, { op: 'addWater', date: '2026-12-12', ml: 700 }, NOW); doc.rev = 4;
  fs.writeFileSync(path.join(dir, 'nutrition', 'u_old.json'), JSON.stringify(doc));
  const store = createNutritionStore(openXquestDb(dir), { dataDir: dir });
  assert.equal(store.get('u_old', { from: '2026-12-12', to: '2026-12-12', now: NOW }).days[0].totals.waterMl, 700);
  assert.equal(store.get('u_old').rev, 4);
  assert.ok(fs.existsSync(path.join(dir, 'nutrition.imported', 'u_old.json')));
  assert.ok(!fs.existsSync(path.join(dir, 'nutrition')));
});

// Tracked nutrients: caffeine beside the calories, micronutrients in their own section, and a
// list the user and their AI change.
test('a new profile tracks caffeine (400 mg limit) and common micronutrients', () => {
  const v = view(fresh(), { now: NOW });
  const caf = v.nutrients.find(n => n.key === 'caffeine');
  assert.deepEqual(caf, { key: 'caffeine', name: 'Caffeine', unit: 'mg', group: 'main', target: 400, kind: 'limit', active: true });
  assert.ok(v.nutrients.filter(n => n.group === 'micro').length >= 5);
  assert.ok(v.nutrients.some(n => n.key === 'vitamin-d' && n.unit === 'mcg'));
});

test('a document from before nutrients gets the defaults; an emptied list stays empty', () => {
  assert.ok(normalize({ rev: 3, days: {} }).nutrients.some(n => n.key === 'caffeine'));
  assert.deepEqual(normalize({ rev: 3, nutrients: [] }).nutrients, []);
});

test('foods carry nutrient amounts by key or name, and the day adds them up', () => {
  const d = fresh();
  const { food } = applyOp(d, { op: 'addFood', date: '2026-12-12', name: 'Flat white', kcal: 110, nutrients: { caffeine: 130, Calcium: 250 } }, NOW);
  assert.deepEqual(food.n, { caffeine: 130, calcium: 250 });
  applyOp(d, { op: 'addFood', date: '2026-12-12', name: 'Cola', nutrients: { CAFFEINE: 34, sodium: 10 } }, NOW);
  const day = view(d, { from: '2026-12-12', to: '2026-12-12', now: NOW }).days[0];
  assert.equal(day.totals.nutrients.caffeine, 164);
  assert.equal(day.totals.nutrients.calcium, 250);
  assert.equal(day.totals.nutrients.iron, 0);
});

test('updating a food changes only the amounts given; null clears one', () => {
  const d = fresh();
  const { food } = applyOp(d, { op: 'addFood', date: '2026-12-12', name: 'Espresso', nutrients: { caffeine: 63, potassium: 30 } }, NOW);
  const up = applyOp(d, { op: 'updateFood', date: '2026-12-12', id: food.id, nutrients: { caffeine: 126 } }, NOW).food;
  assert.deepEqual(up.n, { caffeine: 126, potassium: 30 });
  const cleared = applyOp(d, { op: 'updateFood', date: '2026-12-12', id: food.id, nutrients: { caffeine: null, potassium: null } }, NOW).food;
  assert.equal(cleared.n, undefined);
  assert.equal(applyOp(d, { op: 'updateFood', date: '2026-12-12', id: food.id, kcal: 2 }, NOW).food.kcal, 2);
});

test('an amount for something not tracked is refused, and says what is', () => {
  const d = fresh();
  assert.throws(() => applyOp(d, { op: 'addFood', name: 'Kale', nutrients: { 'vitamin k': 400 } }, NOW), e => e.code === 'unknown-nutrient' && /caffeine/.test(e.message));
  assert.throws(() => applyOp(d, { op: 'addFood', name: 'Tea', nutrients: { caffeine: -1 } }, NOW), NutritionError);
});

test('nutrients are added, changed and removed; a removed one keeps its name, and coming back reconnects its days', () => {
  const d = fresh();
  const { nutrient } = applyOp(d, { op: 'saveNutrient', name: 'Vitamin K', unit: 'MCG', target: 120 }, NOW);
  assert.deepEqual(nutrient, { key: 'vitamin-k', name: 'Vitamin K', unit: 'mcg', group: 'micro', target: 120, kind: 'goal', active: true });
  assert.throws(() => applyOp(d, { op: 'saveNutrient', name: 'vitamin k' }, NOW), e => e.status === 409);
  applyOp(d, { op: 'addFood', date: '2026-12-12', name: 'Kale', nutrients: { 'Vitamin K': 390 } }, NOW);
  applyOp(d, { op: 'saveNutrient', key: 'caffeine', target: 300, group: 'main' }, NOW);
  assert.equal(d.nutrients.find(n => n.key === 'caffeine').target, 300);
  applyOp(d, { op: 'saveNutrient', key: 'sodium', kind: 'limit', target: 2300 }, NOW);
  assert.throws(() => applyOp(d, { op: 'saveNutrient', key: 'sodium', group: 'side' }, NOW), NutritionError);

  applyOp(d, { op: 'removeNutrient', key: 'vitamin-k' }, NOW);
  let v = view(d, { from: '2026-12-12', to: '2026-12-12', now: NOW });
  assert.ok(!v.nutrients.some(n => n.key === 'vitamin-k'));
  assert.deepEqual(v.removedNutrients['vitamin-k'], { name: 'Vitamin K', unit: 'mcg' });
  assert.equal(v.days[0].food[0].n['vitamin-k'], 390, 'what was logged stays');
  assert.equal(v.days[0].totals.nutrients['vitamin-k'], 390);

  applyOp(d, { op: 'saveNutrient', name: 'Vitamin K', unit: 'mcg' }, NOW);
  v = view(d, { from: '2026-12-12', to: '2026-12-12', now: NOW });
  assert.ok(v.nutrients.some(n => n.key === 'vitamin-k'));
  assert.equal(v.removedNutrients['vitamin-k'], undefined);
  assert.throws(() => applyOp(d, { op: 'removeNutrient', key: 'nope' }, NOW), e => e.status === 404);
});

test('caffeine can be removed too, and a new name gets a key of its own', () => {
  const d = fresh();
  applyOp(d, { op: 'removeNutrient', key: 'Caffeine' }, NOW);
  assert.ok(!d.nutrients.some(n => n.key === 'caffeine'));
  const { nutrient } = applyOp(d, { op: 'saveNutrient', name: 'Omega-3 (EPA+DHA)', unit: 'mg', group: 'main' }, NOW);
  assert.equal(nutrient.key, 'omega-3-epa-dha');
  assert.equal(nutrient.group, 'main');
});

// xquest: meals as groups of foods, with photos of the plate and a note.
test('logMeal adds several foods to one meal; photos and a note belong to the meal', () => {
  const doc = normalize(null);
  const P = n => ({ hash: String(n).repeat(64).slice(0, 64), mime: 'image/jpeg', size: 1000, width: 10, height: 10 });
  const r = applyOp(doc, { op: 'logMeal', date: '2026-12-15', meal: 'dinner', note: 'restaurant', photos: [P(1)],
    foods: [{ name: 'Steak', kcal: 600, protein: 50 }, { name: 'Salad', kcal: 120, meal: 'breakfast' }] }, 10);
  assert.equal(r.foods.length, 2);
  assert.ok(r.foods.every(f => f.meal === 'dinner'), 'the meal decides, not the food');
  const v = dayView(doc, '2026-12-15');
  assert.deepEqual(v.meals.map(m => m.meal), ['dinner']);
  assert.deepEqual(v.meals[0].totals, { kcal: 720, protein: 50, carbs: 0, fat: 0 });
  assert.equal(v.meals[0].photos[0].t, 10);
  assert.equal(v.totals.kcal, 720);
  // The same photo twice is one; the seventh is refused.
  applyOp(doc, { op: 'addMealPhoto', date: '2026-12-15', meal: 'dinner', photo: P(1) });
  for (let i = 2; i <= 6; i++) applyOp(doc, { op: 'addMealPhoto', date: '2026-12-15', meal: 'dinner', photo: P(i) });
  assert.throws(() => applyOp(doc, { op: 'addMealPhoto', date: '2026-12-15', meal: 'dinner', photo: P(7) }), /at most 6/);
  assert.equal(referencedPhotos(doc).size, 6);
  assert.throws(() => applyOp(doc, { op: 'addMealPhoto', meal: 'dinner', photo: { ...P(8), mime: 'video/mp4' } }), /photo.mime/);
  assert.throws(() => applyOp(doc, { op: 'logMeal', meal: 'brunch', foods: [{ name: 'x' }] }), /meal must be/);
  assert.throws(() => applyOp(doc, { op: 'logMeal', meal: 'lunch' }), /foods or a photo/);
  // It survives a round trip through the stored form.
  const back = normalize(JSON.parse(JSON.stringify(doc)));
  assert.equal(dayView(back, '2026-12-15').meals[0].photos.length, 6);
  assert.equal(dayView(back, '2026-12-15').meals[0].note, 'restaurant');
});

test('copyMeal repeats a meal on another day (foods only); an emptied meal leaves no trace', () => {
  const doc = normalize(null);
  applyOp(doc, { op: 'logMeal', date: '2026-12-14', meal: 'breakfast', foods: [{ name: 'Oats', kcal: 300 }, { name: 'Coffee', kcal: 5, nutrients: { caffeine: 95 } }],
    photos: [{ hash: 'f'.repeat(64), mime: 'image/png', size: 5, width: 1, height: 1 }] });
  const r = applyOp(doc, { op: 'copyMeal', from: '2026-12-14', meal: 'breakfast', date: '2026-12-15', toMeal: 'lunch' }, 99);
  assert.equal(r.foods.length, 2);
  const v = dayView(doc, '2026-12-15');
  assert.equal(v.meals[0].meal, 'lunch');
  assert.equal(v.meals[0].photos.length, 0);
  assert.equal(v.totals.nutrients.caffeine, 95);
  assert.notEqual(r.foods[0].id, doc.days['2026-12-14'].food[0].id);
  assert.throws(() => applyOp(doc, { op: 'copyMeal', from: '2026-12-13', meal: 'dinner' }), /nothing logged/);
  // A day that only had a meal photo is gone once the photo is.
  applyOp(doc, { op: 'addMealPhoto', date: '2026-12-10', meal: 'snack', photo: { hash: 'a'.repeat(64), mime: 'image/jpeg', size: 5, width: 1, height: 1 } });
  applyOp(doc, { op: 'removeMealPhoto', date: '2026-12-10', hash: 'a'.repeat(64) });
  assert.equal(doc.days['2026-12-10'], undefined);
});
