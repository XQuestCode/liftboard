/* xquest: the global leaderboard. Unit tests of the numbers and the ranking, then the routes
   against the real server.js: opt-in, only names and board numbers, my place before joining. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import { boardNumbers } from '../trainers/projections.js';
import { rankBoards } from '../board/routes.js';

const today = new Date().toISOString().slice(0, 10);
const set = (w, r, extra = {}) => ({ w, r, done: true, ...extra });
const lifts = (d, sq, be, dl) => ({ id: 'w' + d + sq, d, entries: [
  { id: '0043', sets: [set(sq, 1)] }, { id: '0025', sets: [set(be, 1)] }, { id: '0032', sets: [set(dl, 1)] }] });

test('boardNumbers: week, streak and the big three over bodyweight', () => {
  const S = { unit: 'kg', bodyweight: [{ d: '2020-01-01', w: 70 }, { d: today, w: 80 }], workouts: [lifts(today, 140, 100, 180)] };
  const n = boardNumbers(S, today);
  assert.equal(n.week, 1);
  assert.equal(n.strength, 5.25);   // 420 / 80
  // The same numbers in lb give the same ratio.
  const L = { unit: 'lb', bodyweight: [{ d: today, w: 176.4 }], workouts: [lifts(today, 308.6, 220.5, 396.8)] };
  assert.ok(Math.abs(boardNumbers(L, today).strength - 5.25) < 0.02);
});

test('boardNumbers: no strength without all three lifts, a bodyweight, or past 120 days', () => {
  const old = new Date(Date.now() - 200 * 86400000).toISOString().slice(0, 10);
  assert.equal(boardNumbers({ workouts: [lifts(today, 100, 80, 120)] }, today).strength, null);
  assert.equal(boardNumbers({ bodyweight: [{ d: today, w: 80 }], workouts: [{ d: today, entries: [{ id: '0025', sets: [set(100, 1)] }] }] }, today).strength, null);
  assert.equal(boardNumbers({ bodyweight: [{ d: today, w: 80 }], workouts: [lifts(old, 100, 80, 120)] }, today).strength, null);
  // Warm-ups, unticked sets and sets past 12 reps do not count; a typo past 15x is dropped.
  const S = { bodyweight: [{ d: today, w: 80 }], workouts: [{ d: today, entries: [
    { id: '0043', sets: [set(300, 1, { warmup: true }), { w: 300, r: 1 }, set(100, 20), set(100, 1)] },
    { id: '0025', sets: [set(80, 1)] }, { id: '0117', sets: [set(120, 1)] }] }] };
  assert.equal(boardNumbers(S, today).strength, 3.75);
  assert.equal(boardNumbers({ bodyweight: [{ d: today, w: 80 }], workouts: [lifts(today, 1000, 100, 200)] }, today).strength, null);
});

test('rankBoards: ties share a place, empty numbers stay off, my place without joining', () => {
  const p = (uid, week, streak, strength = null) => ({ uid, name: uid, numbers: { week, streak, strength } });
  const people = [p('a', 3, 2, 4), p('b', 3, 2), p('c', 4, 1, 5), p('d', 0, 0)];
  const { boards, mine } = rankBoards(people, { uid: 'me', numbers: { week: 3, streak: 5, strength: 4.5 } });
  assert.deepEqual(boards.week.rows.map(r => [r.uid, r.rank]), [['c', 1], ['a', 2], ['b', 2]]);
  assert.deepEqual(boards.streak.rows.map(r => r.uid), ['a', 'b', 'c']);
  assert.deepEqual(boards.strength.rows.map(r => r.uid), ['c', 'a']);
  assert.equal(boards.week.total, 3);
  assert.deepEqual([mine.week.rank, mine.streak.rank, mine.strength.rank], [2, 1, 2]);
  assert.equal(rankBoards(people, { uid: 'me', numbers: { week: 0, streak: 0, strength: null } }).mine.week, null);
});

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
const mint = uid => { const p = `${uid}:${Date.now() + 86400000}:0:c`; return p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url'); };
const page = uid => ({ Cookie: `gymsid=${mint(uid)}`, 'Sec-Fetch-Site': 'same-origin' });
const USERS = [{ id: 'u_b_1', name: 'Ana' }, { id: 'u_b_2', name: 'Ben' }, { id: 'u_b_3', name: 'Cy' }].map(u => ({ ...u, created: new Date().toISOString() }));
const STATES = {
  u_b_1: { _rev: 1, unit: 'kg', bodyweight: [{ d: today, w: 60 }], workouts: [lifts(today, 100, 60, 140)] },
  u_b_2: { _rev: 1, unit: 'kg', bodyweight: [{ d: today, w: 90 }], dayNotes: { [today]: { text: 'secret' } }, workouts: [lifts(today, 180, 120, 220), { id: 'x', d: today, notes: 'private', entries: [] }] },
  u_b_3: { _rev: 1, unit: 'kg' },
};

test('the board is opt-in and shows only names and numbers', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-board-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users: USERS, creds: [], subs: [], invites: [] }));
  for (const u of USERS) fs.writeFileSync(path.join(dataDir, `state-${u.id}.json`), JSON.stringify(STATES[u.id]));
  const child = spawn(process.execPath, ['server.js'], { cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost' } });
  let log = '';
  child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const api = `http://127.0.0.1:${await boundPort(child, () => log)}`;
  const call = async (method, p, uid, body) => {
    const r = await fetch(api + p, { method, headers: { ...(uid ? page(uid) : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };

  assert.equal((await call('GET', '/api/board')).status, 401);
  let ana = (await call('GET', '/api/board', 'u_b_1')).body;
  assert.equal(ana.joined, false);
  assert.equal(ana.boards.week.total, 0);
  assert.deepEqual([ana.mine.week.rank, ana.mine.strength.value], [1, 5]);   // where I would stand

  assert.equal((await call('POST', '/api/board/join', 'u_b_2', { on: 'yes' })).status, 400);
  assert.deepEqual((await call('POST', '/api/board/join', 'u_b_2', { on: true })).body, { ok: true, joined: true });
  ana = (await call('GET', '/api/board', 'u_b_1')).body;
  assert.deepEqual(ana.boards.strength.rows, [{ rank: 1, name: 'Ben', value: 5.78, tie: 0 }]);
  assert.equal(ana.mine.strength.rank, 2);
  const raw = JSON.stringify(ana);
  for (const leak of ['u_b_2', 'secret', 'private', '180', '"90"']) assert.ok(!raw.includes(leak), leak);

  await call('POST', '/api/board/join', 'u_b_1', { on: true });
  ana = (await call('GET', '/api/board', 'u_b_1')).body;
  assert.equal(ana.joined, true);
  assert.deepEqual(ana.boards.strength.rows.map(r => [r.name, r.rank, !!r.me]), [['Ben', 1, false], ['Ana', 2, true]]);
  // Cy joined with nothing logged: on no board.
  await call('POST', '/api/board/join', 'u_b_3', { on: true });
  const cy = (await call('GET', '/api/board', 'u_b_3')).body;
  assert.equal(cy.mine.week, null);
  assert.equal(cy.boards.week.total, 2);
  // Leaving takes me off at once.
  await call('POST', '/api/board/join', 'u_b_2', { on: false });
  assert.deepEqual((await call('GET', '/api/board', 'u_b_1')).body.boards.strength.rows.map(r => r.name), ['Ana']);
});
