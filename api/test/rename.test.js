/* xquest: renaming a profile, your own (Settings) and someone's (Admin). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
const session = uid => { const p = `${uid}:${Date.now() + 86400000}:0`; return p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url'); };
const now = new Date().toISOString();
const USERS = [
  { id: 'boss', name: 'Boss', admin: true, created: now },
  { id: 'e1', name: 'someone@example.com', email: 'someone@example.com', pw: { h: 'x', set: now }, created: now },
  { id: 'p2', name: 'Taken', pw: { h: 'x', set: now }, created: now },
  { id: 'k3', name: 'Keys', created: now },
];

async function start(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-rename-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users: USERS, creds: [], subs: [], invites: [] }));
  const child = spawn(process.execPath, ['server.js'], { cwd: API, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'https://gym.example', RP_ID: 'gym.example', PASSWORD_LOGIN: 'on' } });
  let log = '';
  child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  return `http://127.0.0.1:${await boundPort(child, () => log)}`;
}
const as = uid => ({ Cookie: `gymsid=${session(uid)}`, 'Sec-Fetch-Site': 'same-origin', 'content-type': 'application/json' });
const post = (api, p, uid, body) => fetch(api + p, { method: 'POST', headers: as(uid), body: JSON.stringify(body) });

test('your own name: changed, checked, and kept', async t => {
  const api = await start(t);
  assert.equal((await fetch(api + '/api/account/name', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"X"}' })).status, 401);
  const r = await post(api, '/api/account/name', 'e1', { name: '  Gus  ' });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).user.name, 'Gus');
  const me = await (await fetch(api + '/api/me', { headers: as('e1') })).json();
  assert.equal(me.user?.name ?? me.name, 'Gus');
  // Taken by a password profile's name, an address, empty: refused.
  assert.equal((await post(api, '/api/account/name', 'e1', { name: 'taken' })).status, 409);
  assert.equal((await post(api, '/api/account/name', 'e1', { name: 'other@example.com' })).status, 400);
  assert.equal((await post(api, '/api/account/name', 'e1', { name: '   ' })).status, 400);
  // Its own address is fine, and a cross-site rename is not.
  assert.equal((await post(api, '/api/account/name', 'e1', { name: 'someone@example.com' })).status, 200);
  assert.equal((await fetch(api + '/api/account/name', { method: 'POST', headers: { ...as('e1'), 'Sec-Fetch-Site': 'cross-site' }, body: '{"name":"Evil"}' })).status, 403);
});

test('an admin renames someone; nobody else may', async t => {
  const api = await start(t);
  assert.equal((await post(api, '/api/admin/user/name', 'k3', { id: 'e1', name: 'Gus' })).status, 403);
  const r = await post(api, '/api/admin/user/name', 'boss', { id: 'e1', name: 'Gus' });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, id: 'e1', name: 'Gus' });
  assert.equal((await post(api, '/api/admin/user/name', 'boss', { id: 'nope', name: 'Gus' })).status, 404);
  assert.equal((await post(api, '/api/admin/user/name', 'boss', { id: 'k3', name: 'Taken' })).status, 409);
});

test('the server\'s operator renames through the admin socket', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-rename-sock-'));
  const sockDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-rename-s-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users: USERS, creds: [], subs: [], invites: [] }));
  const env = { ...process.env, PORT: '0', DATA_DIR: dataDir, ADMIN_SOCKET_DIR: sockDir, ORIGIN: 'https://gym.example', RP_ID: 'gym.example', PASSWORD_LOGIN: 'on' };
  const child = spawn(process.execPath, ['server.js'], { cwd: API, stdio: ['ignore', 'pipe', 'pipe'], env });
  let log = '';
  child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(sockDir, { recursive: true, force: true }); });
  await boundPort(child, () => log);
  const { askAdminSocket } = await import('../admin-socket.js');
  assert.deepEqual(await askAdminSocket({ cmd: 'rename', id: 'e1', name: 'Gus' }, { env }), { ok: true, id: 'e1', name: 'Gus' });
  assert.equal((await askAdminSocket({ cmd: 'rename', id: 'e1', name: 'Taken' }, { env })).error, 'another profile already signs in with this name');
});
