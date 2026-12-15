// xquest: boot.js on standby holds requests while another api has the data directory, and answers
// them once that one stops: the handover a no-downtime deploy relies on (scripts/xquest-bluegreen.sh).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function start(dataDir, t) {
  const child = spawn(process.execPath, ['boot.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost' },
  });
  const h = { child, log: '' };
  child.stdout.on('data', d => { h.log += d; });
  child.stderr.on('data', d => { h.log += d; });
  t.after(() => child.kill('SIGKILL'));
  h.port = new Promise((resolve, reject) => {
    const give = setTimeout(() => reject(new Error('no port:\n' + h.log)), 20000);
    const look = () => { const m = /standby on :(\d+)/.exec(h.log); if (m) { clearTimeout(give); resolve(+m[1]); } else setTimeout(look, 20); };
    look();
  });
  h.until = (re, ms = 20000) => new Promise((resolve, reject) => {
    const end = Date.now() + ms;
    const look = () => re.test(h.log) ? resolve() : Date.now() > end ? reject(new Error(`never saw ${re}:\n${h.log}`)) : setTimeout(look, 20);
    look();
  });
  h.exited = new Promise(r => child.once('exit', code => r(code)));
  return h;
}
const state = async port => (await (await fetch(`http://127.0.0.1:${port}/api/boot-state`)).json()).state;

test('a second api waits on standby, holds a request, and answers it once the first one stops', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'handover-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), 'a'.repeat(64), { mode: 0o600 });
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  const a = start(dataDir, t);
  const ap = await a.port;
  await a.until(/gym-api live after/);
  assert.equal(await state(ap), 'live');
  assert.equal((await fetch(`http://127.0.0.1:${ap}/api/health`)).status, 200);

  const b = start(dataDir, t);
  const bp = await b.port;
  await b.until(/writer lock: held by/);
  assert.equal(await state(bp), 'standby');

  // Asked while on standby: no answer yet, and no error either.
  let answered = null;
  const held = fetch(`http://127.0.0.1:${bp}/api/health`).then(r => { answered = r.status; return r; });
  await new Promise(r => setTimeout(r, 300));
  assert.equal(answered, null, 'held, not refused');

  a.child.kill('SIGTERM');
  assert.equal(await a.exited, 0);
  const r = await held;
  assert.equal(r.status, 200);
  assert.equal(await state(bp), 'live');
  assert.match(b.log, /1 held request\(s\) answered/);
  assert.ok(!fs.readFileSync(path.join(dataDir, '.writer.lock'), 'utf8').includes(`pid ${a.child.pid} `));
});

test('an api stopped while on standby says so to what it held and leaves the lock alone', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'handover-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), 'a'.repeat(64), { mode: 0o600 });
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const a = start(dataDir, t);
  await a.port; await a.until(/gym-api live after/);
  const lockBefore = fs.readFileSync(path.join(dataDir, '.writer.lock'), 'utf8');
  const b = start(dataDir, t);
  const bp = await b.port; await b.until(/writer lock: held by/);
  const held = fetch(`http://127.0.0.1:${bp}/api/health`);
  await new Promise(r => setTimeout(r, 150));
  b.child.kill('SIGTERM');
  assert.equal((await held).status, 503);
  assert.equal(await b.exited, 0);
  assert.equal(fs.readFileSync(path.join(dataDir, '.writer.lock'), 'utf8'), lockBefore);
  assert.equal(await state(await a.port), 'live');
});
