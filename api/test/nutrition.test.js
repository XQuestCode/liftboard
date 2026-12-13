// xquest: the nutrition document (api/nutrition/core.js, store.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalize, applyOp, view, todayIn, NutritionError } from '../nutrition/core.js';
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
  assert.deepEqual(day.totals, { kcal: 550, protein: 56.5, carbs: 54, fat: 6, waterMl: 750, foods: 2 });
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
