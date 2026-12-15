/* xquest: the nutrition routes end to end against the real server.js in a child: the app's session
   routes, the token routes and their scopes, one profile never reaching another's log, and the
   log going with the account. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import * as M from './media-samples.mjs';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
function mintSession(uid, sv = 0) {
  const payload = `${uid}:${Date.now() + 86400000}:${sv}:c`;
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
}
const USERS = [
  { id: 'u_n_1', name: 'One', created: new Date().toISOString() },
  { id: 'u_n_2', name: 'Two', created: new Date().toISOString() }
];

async function startServer(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-nutrition-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users: USERS, creds: [], subs: [], invites: [] }));
  for (const u of USERS) fs.writeFileSync(path.join(dataDir, `state-${u.id}.json`), JSON.stringify({ _rev: 1, unit: 'kg' }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost', ADMIN_UIDS: 'u_n_1' }
  });
  const h = { log: '', dataDir };
  child.stdout.on('data', d => h.log += d);
  child.stderr.on('data', d => h.log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  h.api = `http://127.0.0.1:${await boundPort(child, () => h.log)}`;
  h.call = async (method, p, { headers = {}, body } = {}) => {
    const r = await fetch(h.api + p, { method, headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return h;
}
const page = uid => ({ Cookie: `gymsid=${mintSession(uid)}`, 'Sec-Fetch-Site': 'same-origin' });
const bearer = tok => ({ Authorization: 'Bearer ' + tok });

test('the app logs food, water and supplements for its own profile only', async t => {
  const h = await startServer(t);
  assert.equal((await h.call('GET', '/api/nutrition')).status, 401);
  const first = await h.call('GET', '/api/nutrition', { headers: page('u_n_1') });
  assert.equal(first.status, 200);
  assert.equal(first.body.supplements[0].id, 'creatine');
  const w = await h.call('POST', '/api/nutrition', { headers: page('u_n_1'), body: { ops: [
    { op: 'addFood', date: '2026-12-12', meal: 'lunch', name: 'Rice and chicken', kcal: 650, protein: 50 },
    { op: 'addWater', date: '2026-12-12', ml: 500 },
    { op: 'takeSupplement', date: '2026-12-12', supplement: 'creatine' },
  ] } });
  assert.equal(w.status, 200);
  assert.equal(w.body.view.days[0].totals.kcal, 650);
  assert.equal(w.body.view.days[0].due.length, 0);
  // Another site cannot write with the cookie.
  assert.equal((await h.call('POST', '/api/nutrition', { headers: { ...page('u_n_1'), 'Sec-Fetch-Site': 'cross-site' }, body: { op: 'addWater', ml: 100 } })).status, 403);
  // A bad op changes nothing.
  assert.equal((await h.call('POST', '/api/nutrition', { headers: page('u_n_1'), body: { ops: [{ op: 'addWater', date: '2026-12-12', ml: 100 }, { op: 'addFood', name: '' }] } })).status, 400);
  const day = (await h.call('GET', '/api/nutrition?from=2026-12-12&to=2026-12-12', { headers: page('u_n_1') })).body.days[0];
  assert.equal(day.totals.waterMl, 500);
  const other = (await h.call('GET', '/api/nutrition?from=2026-12-12&to=2026-12-12', { headers: page('u_n_2') })).body.days[0];
  assert.equal(other.totals.kcal, 0, "another profile's log is its own");
});

test('a token reads with Nutrition at See and writes only at Change directly', async t => {
  const h = await startServer(t);
  const mk = async scopes => (await h.call('POST', '/api/tokens', { headers: page('u_n_1'), body: { scopes } })).body.token;
  const none = await mk({ workouts: 'view' });
  const see = await mk({ nutrition: 'view' });
  const change = await mk({ nutrition: 'apply' });
  assert.ok(see && change && none);
  assert.equal((await h.call('GET', '/api/token/nutrition', { headers: bearer(none) })).status, 403);
  assert.equal((await h.call('GET', '/api/token/nutrition', { headers: bearer(see) })).status, 200);
  assert.equal((await h.call('POST', '/api/token/nutrition', { headers: bearer(see), body: { op: 'addWater', ml: 250 } })).status, 403);
  const ok = await h.call('POST', '/api/token/nutrition', { headers: bearer(change), body: { ops: [
    { op: 'saveSupplement', name: 'Omega 3', dose: 2, unit: 'capsule', when: 'with-meal' },
    { op: 'addWater', date: '2026-12-12', ml: 750 },
  ] } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.results[0].supplement.name, 'Omega 3');
  const mine = await h.call('GET', '/api/nutrition?from=2026-12-12&to=2026-12-12', { headers: page('u_n_1') });
  assert.equal(mine.body.days[0].totals.waterMl, 750, 'the app sees what the token wrote');
  // The token routes take no session, the session routes take no token.
  assert.equal((await h.call('GET', '/api/token/nutrition', { headers: page('u_n_1') })).status, 401);
  assert.equal((await h.call('GET', '/api/nutrition', { headers: bearer(change) })).status, 401);
  // The log goes with the account (the admin deletes the second profile).
  await h.call('POST', '/api/nutrition', { headers: page('u_n_2'), body: { op: 'addWater', ml: 300 } });
  const rows = () => new DatabaseSync(path.join(h.dataDir, 'xquest.db')).prepare('SELECT uid FROM nutrition ORDER BY uid').all().map(r => r.uid);
  assert.deepEqual(rows(), ['u_n_1', 'u_n_2']);
  const del = await h.call('POST', '/api/admin/user/delete', { headers: page('u_n_1'), body: { id: 'u_n_2' } });
  assert.equal(del.status, 200, JSON.stringify(del.body));
  assert.deepEqual(rows(), ['u_n_1'], 'only that profile\'s log');
});

// xquest: the open app hears that the diet changed (GET /api/events), from the AI's token too.
test('an open app is told when its diet changes, whoever changed it, and no one else is', async t => {
  const h = await startServer(t);
  const listen = uid => {
    const ac = new AbortController();
    const got = [];
    const ready = fetch(h.api + '/api/events', { headers: page(uid), signal: ac.signal }).then(async r => {
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type'), /text\/event-stream/);
      const reader = r.body.getReader(); const dec = new TextDecoder();
      (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; got.push(dec.decode(value)); } } catch { /* aborted */ } })();
    });
    t.after(() => ac.abort());
    return { ready, kinds: () => got.join('').split('\n').filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6)).kind) };
  };
  assert.equal((await h.call('GET', '/api/events')).status, 401);
  const one = listen('u_n_1'), two = listen('u_n_2');
  await Promise.all([one.ready, two.ready]);
  const tok = (await h.call('POST', '/api/tokens', { headers: page('u_n_1'), body: { scopes: { nutrition: 'apply' } } })).body.token;
  assert.equal((await h.call('POST', '/api/token/nutrition', { headers: bearer(tok), body: { op: 'addFood', name: 'Espresso', nutrients: { caffeine: 63 } } })).status, 200);
  await h.call('POST', '/api/nutrition', { headers: page('u_n_1'), body: { op: 'addWater', ml: 250 } });
  for (let i = 0; i < 50 && one.kinds().length < 2; i++) await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(one.kinds(), ['nutrition', 'nutrition']);
  assert.deepEqual(two.kinds(), [], 'another profile hears nothing');
});

// xquest: a meal is several foods and up to six photos. A photo is uploaded first (PUT /api/media)
// and only then named; the AI's token can look at it, and the uploads clean-up keeps it.
test('a meal with several foods and a photo: uploaded first, seen by the AI, kept by the sweep', async t => {
  const h = await startServer(t);
  const pic = M.jpeg(2000);
  const hash = crypto.createHash('sha256').update(pic).digest('hex');
  const photo = { hash, mime: 'image/jpeg', size: pic.length, width: 800, height: 600 };
  const meal = { op: 'logMeal', date: '2026-12-15', meal: 'breakfast', note: 'at home', photos: [photo],
    foods: [{ name: 'Eggs', amount: '2', kcal: 140, protein: 12 }, { name: 'Toast', kcal: 90, carbs: 15 }] };
  const before = await h.call('POST', '/api/nutrition', { headers: page('u_n_1'), body: meal });
  assert.equal(before.status, 409);
  assert.equal(before.body.code, 'photo-missing');
  const up = await fetch(h.api + '/api/media/' + hash, { method: 'PUT', headers: { ...page('u_n_1'), 'Content-Type': 'image/jpeg', Origin: 'http://localhost:8080' }, body: pic });
  assert.equal(up.status, 201);
  const w = await h.call('POST', '/api/nutrition', { headers: page('u_n_1'), body: meal });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  const day = w.body.view.days[0];
  assert.equal(day.meals.length, 1);
  assert.equal(day.meals[0].foods.length, 2);
  assert.equal(day.meals[0].totals.kcal, 230);
  assert.equal(day.meals[0].photos[0].hash, hash);
  assert.equal(day.meals[0].note, 'at home');
  // Another profile cannot name a file it never uploaded.
  const other = await h.call('POST', '/api/nutrition', { headers: page('u_n_2'), body: { op: 'addMealPhoto', meal: 'lunch', photo } });
  assert.equal(other.status, 409);
  // The AI (Nutrition at See) fetches the photo of a meal, and nothing else.
  const see = (await h.call('POST', '/api/tokens', { headers: page('u_n_1'), body: { scopes: { nutrition: 'view' } } })).body.token;
  const none = (await h.call('POST', '/api/tokens', { headers: page('u_n_1'), body: { scopes: { workouts: 'view' } } })).body.token;
  const got = await fetch(h.api + '/api/token/nutrition/photo?hash=' + hash, { headers: bearer(see) });
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'image/jpeg');
  assert.ok(Buffer.from(await got.arrayBuffer()).equals(pic));
  assert.equal((await fetch(h.api + '/api/token/nutrition/photo?hash=' + hash, { headers: bearer(none) })).status, 403);
  assert.equal((await fetch(h.api + '/api/token/nutrition/photo?hash=' + 'e'.repeat(64), { headers: bearer(see) })).status, 404);
  // "Reset everything" sweeps every file the state does not name, at once; a meal's photo stays.
  const sweep = await h.call('POST', '/api/media/sweep', { headers: { ...page('u_n_1'), Origin: 'http://localhost:8080' }, body: {} });
  assert.equal(sweep.status, 200, JSON.stringify(sweep.body));
  assert.equal(sweep.body.removed, 0);
  // Taken off the meal, it is the state's business again: the next sweep removes it.
  assert.equal((await h.call('POST', '/api/nutrition', { headers: page('u_n_1'), body: { op: 'removeMealPhoto', date: '2026-12-15', hash } })).status, 200);
  const again = await h.call('POST', '/api/media/sweep', { headers: { ...page('u_n_1'), Origin: 'http://localhost:8080' }, body: {} });
  assert.equal(again.body.removed, 1);
});
