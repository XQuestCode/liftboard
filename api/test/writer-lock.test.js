// xquest: one writer per data directory (writer-lock.js), the base of no-downtime deploys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { acquireWriter, LOCK_NAME } from '../writer-lock.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wlock-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('the first one takes it at once; a second waits until the first lets go', async () => {
  const dir = tmp();
  const a = await acquireWriter(dir);
  assert.ok(a.waitedMs < 200);
  assert.ok(fs.existsSync(path.join(dir, LOCK_NAME)));
  let bGot = false;
  const b = acquireWriter(dir, { pollMs: 10 }).then(x => { bGot = true; return x; });
  await sleep(120);
  assert.equal(bGot, false, 'still held');
  a.release();
  const bl = await b;
  assert.ok(bl.waitedMs >= 100);
  bl.release();
  assert.equal(fs.existsSync(path.join(dir, LOCK_NAME)), false);
});

test('a lock nobody touches any more is taken over', async () => {
  const dir = tmp();
  const f = path.join(dir, LOCK_NAME);
  fs.writeFileSync(f, 'a dead container\n');
  const old = new Date(Date.now() - 60000);
  fs.utimesSync(f, old, old);
  const l = await acquireWriter(dir, { staleMs: 5000 });
  assert.ok(l.waitedMs < 500);
  l.release();
});

test('a live holder keeps it fresh, so it is never taken over while it beats', async () => {
  const dir = tmp();
  const a = await acquireWriter(dir, { beatMs: 20 });
  let bGot = false;
  const b = acquireWriter(dir, { staleMs: 150, pollMs: 10 }).then(x => { bGot = true; return x; });
  await sleep(400);
  assert.equal(bGot, false);
  a.release();
  (await b).release();
});

test('a holder whose lock was taken over is told, and its release leaves the new holder alone', async () => {
  const dir = tmp();
  let lost = false;
  const a = await acquireWriter(dir, { beatMs: 20, onLost: () => { lost = true; } });
  fs.writeFileSync(path.join(dir, LOCK_NAME), 'someone else\n');
  await sleep(80);
  assert.equal(lost, true);
  a.release();
  assert.equal(fs.readFileSync(path.join(dir, LOCK_NAME), 'utf8'), 'someone else\n');
});
