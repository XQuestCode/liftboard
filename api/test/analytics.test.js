// xquest: the admin's Analytics report (analytics/report.js) and the activity counts (store.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyticsReport, dailyCsv } from '../analytics/report.js';
import { createActivityStore, dayUTC } from '../analytics/store.js';
import { openXquestDb } from '../xquest/db.js';

const NOW = Date.parse('2026-12-14T12:00:00Z');
const d = n => dayUTC(NOW - n * 86400000);

test('activity counts per day, profile and kind, and ignores unknown kinds', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xq-act-'));
  const db = openXquestDb(dir);
  const a = createActivityStore(db);
  assert.equal(a.record('u1', 'open', NOW), true);
  a.record('u1', 'open', NOW); a.record('u1', 'ai:claude', NOW);
  assert.equal(a.record('u1', 'whatever', NOW), false);
  assert.equal(a.record('', 'open', NOW), false);
  assert.deepEqual(a.rows(d(1)).map(r => [r.uid, r.kind, r.n]).sort(), [['u1', 'ai:claude', 1], ['u1', 'open', 2]]);
  a.removeUser('u1');
  assert.equal(a.rows(d(1)).length, 0);
  db.close(); fs.rmSync(dir, { recursive: true, force: true });
});

test('the report: growth, active users, volume, adoption, AI and retention', () => {
  const users = [
    { id: 'a', created: d(20) + 'T10:00:00Z' },
    { id: 'b', created: d(3) + 'T10:00:00Z' },
    { id: 'c', created: d(1) + 'T10:00:00Z' },
    { id: 'x', created: d(40) + 'T10:00:00Z', disabled: true },
  ];
  const states = {
    a: { unit: 'kg', workouts: [
      { d: d(13), vol: 3000, entries: [{ sets: [{ w: 100, r: 5, done: true }, { w: 100, r: 5, done: false }] }] },
      { d: d(0), entries: [{ sets: [{ w: 50, r: 10, done: true }, { sides: { L: { done: true }, R: { done: true } }, w: 10, r: 20 }] }] },
    ], bodyweight: [{ d: d(0), w: 80 }] },
    b: { unit: 'lb', workouts: [{ d: d(2), vol: 1000, entries: [{ sets: [{ w: 100, r: 10, done: true }] }] }] },
  };
  const nutrition = { b: { days: { [d(1)]: { food: [{ meal: 'breakfast' }, { meal: 'breakfast' }, { meal: 'lunch' }], water: [{}], supps: [] } } } };
  const r = analyticsReport({
    users, stateOf: id => states[id] || null, nutritionOf: id => nutrition[id] || null,
    friendships: [{ a: 'a', b: 'b', status: 'accepted' }, { a: 'a', b: 'c', status: 'pending' }],
    tokens: [{ userId: 'a', connector: { assistant: 'claude' } }, { userId: 'b', connector: { assistant: 'chatgpt' }, exp: NOW - 1 }, { userId: 'c' }],
    subs: [{ userId: 'a' }],
    activity: [
      { day: d(0), uid: 'c', kind: 'open', n: 3 }, { day: d(0), uid: 'c', kind: 'pwa', n: 1 }, { day: d(0), uid: 'c', kind: 'plat:ios', n: 1 },
      { day: d(0), uid: 'a', kind: 'ai', n: 7 }, { day: d(0), uid: 'a', kind: 'ai:claude', n: 7 },
    ],
    now: NOW, days: 30,
  });
  const T = r.totals;
  assert.equal(T.users, 3); assert.equal(T.disabled, 1);
  assert.equal(T.new7, 2); assert.equal(T.new30, 3);
  assert.equal(T.dau, 2);           // a (workout + AI) and c (opened) today
  assert.equal(T.wau, 3);           // b logged on d(2) and d(1)
  assert.equal(T.workouts, 3);
  assert.equal(T.sets, 5);          // 1 + (1 + 2 sides) + 1
  assert.equal(T.tonnes, 4.2);      // 3000 saved + 700 worked out (500 + one-arm 10×20) + 1000 lb
  assert.equal(T.meals, 2); assert.equal(T.foodItems, 3); assert.equal(T.waterLogs, 1);
  assert.equal(T.friendships, 1); assert.equal(T.pending, 1);
  assert.equal(T.aiConnected, 1);   // the expired ChatGPT connection does not count
  assert.equal(T.aiCalls30, 7); assert.equal(T.installed, 1); assert.equal(T.pushUsers, 1);
  assert.deepEqual(r.platforms, { ios: 1 });
  assert.deepEqual(r.aiBy, { claude: 1 });
  const adopt = Object.fromEntries(r.adoption.map(x => [x.id, x.users]));
  assert.deepEqual(adopt, { workout: 2, meal: 1, weight: 1, friend: 2, ai: 1, pwa: 1, push: 1 });
  assert.equal(r.daily.length, 30);
  assert.equal(r.daily.at(-1).day, d(0));
  assert.equal(r.daily.at(-1).active, 2);
  assert.equal(r.daily.at(-1).aiCalls, 7);
  assert.ok(r.retention.length >= 2);
  const csv = dailyCsv(r).split('\n');
  assert.equal(csv[0], 'day,signups,active,opens,workouts,meals,aiCalls,aiUsers');
  assert.equal(csv.length, 32);
});
