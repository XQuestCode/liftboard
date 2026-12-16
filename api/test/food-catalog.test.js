// xquest: the built-in USDA food catalogue and its search (api/nutrition/catalog.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFoodCatalog, searchKey, englishFor } from '../nutrition/catalog.js';

const catalog = createFoodCatalog();
const first = (q, opts) => catalog.search(q, opts)[0];
const names = (q, opts) => catalog.search(q, opts).map((f) => f.name);

test('loads about 13,500 foods', () => {
  assert.ok(catalog.size > 13000 && catalog.size < 14000, String(catalog.size));
});

test('helpers: searchKey and englishFor', () => {
  assert.equal(searchKey('Hähnchenbrust, gebraten!'), 'hahnchenbrust, gebraten');
  assert.deepEqual(englishFor('haferflocken', 'de'), ['oats']);
  assert.deepEqual(englishFor('haehnchenbrust', 'de-CH'), ['chicken breast']);
  assert.deepEqual(englishFor('saumon', 'fr'), ['salmon']);
  assert.deepEqual(englishFor('haferflocken', 'en'), []);
});

test('"salmon" finds salmon, not salmonberries', () => {
  const f = first('salmon');
  assert.match(f.name, /salmon/i);
  assert.doesNotMatch(f.name, /salmonberr/i);
  assert.ok(names('salmon').slice(0, 5).every((n) => !/salmonberr/i.test(n)));
});

test('"chicken breast" is the plain breast, not fried or breaded', () => {
  const f = first('chicken breast');
  assert.match(f.name, /chicken/i);
  assert.match(f.name, /breast/i);
  assert.match(f.name, /\b(raw|roasted|baked|broiled|grilled|cooked)\b/i);
  assert.doesNotMatch(f.name, /fried|breaded|coated|nugget|sandwich|salad/i);
});

test('"banana" is a raw banana', () => {
  assert.match(first('banana').name, /^bananas?\b.*\braw\b/i);
});

test('"oats" are oats', () => {
  assert.match(first('oats').name, /^oats\b/i);
});

test('"egg" is a whole hen egg', () => {
  const f = first('egg');
  assert.match(f.name, /^egg\b.*\bwhole\b/i);
  assert.doesNotMatch(f.name, /duck|goose|quail|white|yolk/i);
});

test('German: Haferflocken -> oats, Hähnchenbrust -> chicken breast', () => {
  assert.match(first('Haferflocken', { locale: 'de' }).name, /^oats\b/i);
  const f = first('Hähnchenbrust', { locale: 'de' });
  assert.match(f.name, /chicken/i);
  assert.match(f.name, /breast/i);
  assert.doesNotMatch(f.name, /fried|breaded/i);
  // umlaut typed as ae
  assert.match(first('Haehnchenbrust', { locale: 'de' }).name, /chicken.*breast/i);
});

test('French: saumon -> salmon', () => {
  assert.match(first('saumon', { locale: 'fr' }).name, /salmon/i);
});

test('English locale does not translate', () => {
  assert.equal(catalog.search('Haferflocken', { locale: 'en' }).length, 0);
});

test('typos still find something sensible', () => {
  assert.match(first('chiken').name, /chicken/i);
  const bars = names('protien bar');
  assert.ok(bars.length > 0);
  assert.match(bars[0], /protein/i);
  assert.match(bars[0], /bar/i);
});

test('foods this person logs rank first', () => {
  const plain = catalog.search('banana', { limit: 50 });
  const pick = plain.find((f) => /chips/i.test(f.name)) ?? plain[plain.length - 1];
  assert.notEqual(plain[0].id, pick.id);
  const usage = new Map([[pick.id, 3]]);
  assert.equal(catalog.search('banana', { usage })[0].id, pick.id);
  // usage never pulls in a food that does not match
  const other = catalog.search('salmon', { usage })[0];
  assert.notEqual(other.id, pick.id);
});

test('the same name from several USDA datasets shows once', () => {
  for (const q of ['broccoli', 'banana', 'milk', 'apple', 'rice', 'egg']) {
    const list = catalog.search(q, { limit: 50 });
    const keys = list.map((f) => searchKey(f.name));
    assert.equal(new Set(keys).size, keys.length, q);
  }
});

test('limit is respected; empty query gives nothing', () => {
  assert.equal(catalog.search('cheese', { limit: 5 }).length, 5);
  assert.deepEqual(catalog.search('   '), []);
  assert.deepEqual(catalog.search(''), []);
});

test('get() round-trips and refuses unknown ids', () => {
  const f = first('banana');
  assert.deepEqual(catalog.get(f.id), f);
  assert.match(f.id, /^usda:\d+$/);
  assert.equal(catalog.get('usda:1'), null);
  assert.equal(catalog.get('off:123'), null);
  assert.equal(catalog.get(null), null);
});

test('DTO shape', () => {
  const f = first('banana');
  assert.equal(f.source, 'usda');
  assert.equal(f.per, '100g');
  assert.ok(['foundation', 'sr', 'fndds'].includes(f.dataset));
  assert.equal(typeof f.category, 'string');
  for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar']) assert.ok(k in f, k);
  assert.ok(!('kcal' in f.n) && !('protein' in f.n));
  for (const v of Object.values(f.n)) assert.equal(typeof v, 'number');
  assert.ok(Array.isArray(f.portions));
});

test('nutrient values are sane', () => {
  const banana = catalog.search('bananas raw', { limit: 20 }).find((f) => f.name === 'Bananas, raw');
  assert.ok(banana, 'Bananas, raw (SR Legacy)');
  assert.ok(Math.abs(banana.kcal - 89) <= 2, String(banana.kcal));
  assert.ok(Math.abs(banana.n.potassium - 358) <= 5, String(banana.n.potassium));
  assert.ok(banana.carbs > 20 && banana.carbs < 25);

  const egg = first('egg');
  assert.ok(egg.n['vitamin-b12'] > 0.5 && egg.n['vitamin-b12'] < 2, String(egg.n['vitamin-b12']));
  assert.ok(egg.protein > 11 && egg.protein < 14);
  assert.ok(egg.n.cholesterol > 300, 'mg, not g');
  assert.ok(egg.n.selenium > 20 && egg.n.selenium < 40, 'µg');

  const coffee = first('coffee brewed');
  assert.match(coffee.name, /coffee/i);
  assert.ok(coffee.n.caffeine > 20, String(coffee.n.caffeine));

  const salmon = first('salmon');
  assert.ok(salmon.n['omega-3'] > 0.5, 'ALA + EPA + DHA');
  assert.ok(salmon.n['vitamin-d'] > 0);
  // plain meat without measured carbs counts as 0 carbs
  assert.equal(first('chicken breast').carbs, 0);
});

test('portions: a large egg is about 50 g', () => {
  const egg = first('egg');
  const large = egg.portions.find((p) => /^1 large\b/.test(p.label));
  assert.ok(large, JSON.stringify(egg.portions));
  assert.ok(Math.abs(large.g - 50) <= 3);
  assert.ok(egg.portions.length <= 6);
  assert.ok(egg.portions.every((p) => p.g > 0 && !/quantity not specified/i.test(p.label)));
});

test('50 searches take under 1.5 s', () => {
  const qs = ['salmon', 'chicken breast', 'banana', 'oats', 'egg', 'rice', 'milk', 'greek yogurt', 'peanut butter', 'protien bar'];
  const t = performance.now();
  for (let i = 0; i < 5; i++) for (const q of qs) catalog.search(q);
  const ms = performance.now() - t;
  assert.ok(ms < 1500, `${ms.toFixed(0)} ms`);
});
