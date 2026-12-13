/* xquest: friends end to end against the real server.js in a child: codes, requests, what each
   side shares, nobody seeing a stranger, the token read, and everything going with the account. */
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

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
function mintSession(uid, sv = 0) {
  const payload = `${uid}:${Date.now() + 86400000}:${sv}:c`;
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
}
const USERS = [
  { id: 'u_f_1', name: 'Ana', created: new Date().toISOString() },
  { id: 'u_f_2', name: 'Ben', created: new Date().toISOString() },
  { id: 'u_f_3', name: 'Cy', created: new Date().toISOString() }
];
const today = new Date().toISOString().slice(0, 10);
const BEN = { _rev: 1, unit: 'kg', bodyweight: [{ d: today, w: 82 }], dayNotes: { [today]: { text: 'secret note' } },
  workouts: [{ id: 'w1', d: today, start: Date.now() - 3600000, end: Date.now(), notes: 'private',
    entries: [{ id: 'bench', sets: [{ w: 100, r: 5, done: true }, { w: 105, r: 3, done: true }] }] }] };

async function startServer(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-friends-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users: USERS, creds: [], subs: [], invites: [] }));
  for (const u of USERS) fs.writeFileSync(path.join(dataDir, `state-${u.id}.json`), JSON.stringify(u.id === 'u_f_2' ? BEN : { _rev: 1, unit: 'kg' }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost', ADMIN_UIDS: 'u_f_1' }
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

test('friends ask by code, see each other\'s lifts as shared, and nothing more', async t => {
  const h = await startServer(t);
  assert.equal((await h.call('GET', '/api/friends')).status, 401);
  const ana = (await h.call('GET', '/api/friends', { headers: page('u_f_1') })).body;
  assert.match(ana.code, /^FR-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  assert.equal(ana.link, `http://localhost:8080/#/friends?add=${ana.code}`);
  assert.deepEqual([ana.friends.length, ana.incoming.length, ana.outgoing.length], [0, 0, 0]);
  assert.equal(ana.me.user.name, 'Ana');

  // Strangers see nothing.
  assert.equal((await h.call('GET', '/api/friends/view?uid=u_f_2', { headers: page('u_f_1') })).status, 404);
  // A wrong code, one's own code, then Ben asks Ana with her code typed loosely.
  assert.equal((await h.call('POST', '/api/friends/add', { headers: page('u_f_2'), body: { code: 'FR-2222-2222' } })).status, 404);
  assert.equal((await h.call('POST', '/api/friends/add', { headers: page('u_f_1'), body: { code: ana.code } })).status, 400);
  const ask = await h.call('POST', '/api/friends/add', { headers: page('u_f_2'), body: { code: ana.code.toLowerCase().replace(/-/g, ' ') } });
  assert.equal(ask.status, 200); assert.equal(ask.body.status, 'pending'); assert.equal(ask.body.user.name, 'Ana');
  assert.equal((await h.call('POST', '/api/friends/add', { headers: { ...page('u_f_2'), 'Sec-Fetch-Site': 'cross-site' }, body: { code: ana.code } })).status, 403);
  // Pending is not friends yet; Ben cannot answer his own request.
  assert.equal((await h.call('GET', '/api/friends/view?uid=u_f_1', { headers: page('u_f_2') })).status, 404);
  assert.equal((await h.call('POST', '/api/friends/answer', { headers: page('u_f_2'), body: { id: ask.body.id, accept: true } })).status, 404);
  const inbox = (await h.call('GET', '/api/friends', { headers: page('u_f_1') })).body;
  assert.equal(inbox.incoming[0].user.name, 'Ben');
  assert.equal((await h.call('POST', '/api/friends/answer', { headers: page('u_f_1'), body: { id: inbox.incoming[0].id, accept: true } })).body.status, 'accepted');

  // Ana sees Ben's workouts and key numbers, not his weight or notes.
  const list = (await h.call('GET', `/api/friends?today=${today}`, { headers: page('u_f_1') })).body;
  assert.equal(list.friends[0].user.name, 'Ben');
  assert.deepEqual(list.friends[0].theirs, ['metrics', 'workouts']);
  assert.equal(list.friends[0].summary.lastWorkout, today);
  const v = (await h.call('GET', `/api/friends/view?uid=u_f_2&today=${today}`, { headers: page('u_f_1') })).body;
  assert.equal(v.member.name, 'Ben');
  assert.equal(v.workouts.list[0].entries[0].sets[1].w, 105);
  assert.equal(v.workouts.list[0].notes, undefined);
  assert.equal(v.bodyweight, undefined); assert.equal(v.notes, undefined);
  // Ben shares his weight too; Cy, never asked, still sees nothing.
  await h.call('POST', '/api/friends/share', { headers: page('u_f_2'), body: { uid: 'u_f_1', levels: { bodyweight: 'view', notes: 'view' } } });
  const v2 = (await h.call('GET', `/api/friends/view?uid=u_f_2&today=${today}`, { headers: page('u_f_1') })).body;
  assert.equal(v2.bodyweight.entries[0].w, 82);
  assert.equal(v2.notes, undefined, 'notes are never a friend category');
  assert.equal((await h.call('GET', '/api/friends/view?uid=u_f_2', { headers: page('u_f_3') })).status, 404);
  assert.equal((await h.call('POST', '/api/friends/share', { headers: page('u_f_3'), body: { uid: 'u_f_2', levels: { workouts: 'view' } } })).status, 404);
  // Ben turns workouts off: gone from Ana's view.
  await h.call('POST', '/api/friends/share', { headers: page('u_f_2'), body: { uid: 'u_f_1', levels: { workouts: 'off' } } });
  assert.equal((await h.call('GET', '/api/friends/view?uid=u_f_2', { headers: page('u_f_1') })).body.workouts, undefined);

  // Tokens: Friends at See reads, others do not; the code never goes out to a token.
  const mk = async scopes => (await h.call('POST', '/api/tokens', { headers: page('u_f_1'), body: { scopes } })).body.token;
  const none = await mk({ workouts: 'view' }), see = await mk({ friends: 'view' });
  assert.equal((await h.call('GET', '/api/token/friends', { headers: { Authorization: 'Bearer ' + none } })).status, 403);
  const tok = await h.call('GET', '/api/token/friends', { headers: { Authorization: 'Bearer ' + see } });
  assert.equal(tok.status, 200); assert.equal(tok.body.code, undefined); assert.equal(tok.body.friends[0].user.name, 'Ben');
  assert.equal((await h.call('GET', '/api/token/friends/view?uid=u_f_2', { headers: { Authorization: 'Bearer ' + see } })).status, 200);

  // A new code: the old one stops working.
  const fresh = (await h.call('POST', '/api/friends/code', { headers: page('u_f_1') })).body.code;
  assert.notEqual(fresh, ana.code);
  assert.equal((await h.call('POST', '/api/friends/add', { headers: page('u_f_3'), body: { code: ana.code } })).status, 404);
  assert.equal((await h.call('POST', '/api/friends/add', { headers: page('u_f_3'), body: { code: fresh } })).body.status, 'pending');
  // Cy cancels; Ben is deleted: his friendship and shares go with him.
  assert.equal((await h.call('POST', '/api/friends/remove', { headers: page('u_f_3'), body: { uid: 'u_f_1' } })).body.removed, true);
  assert.equal((await h.call('POST', '/api/admin/user/delete', { headers: page('u_f_1'), body: { id: 'u_f_2' } })).status, 200);
  const q = new DatabaseSync(path.join(h.dataDir, 'xquest.db'));
  assert.equal(q.prepare("SELECT COUNT(*) n FROM friendships WHERE a = 'u_f_2' OR b = 'u_f_2'").get().n, 0);
  assert.equal(q.prepare("SELECT COUNT(*) n FROM friend_shares WHERE owner = 'u_f_2' OR viewer = 'u_f_2'").get().n, 0);
  assert.equal((await h.call('GET', '/api/friends', { headers: page('u_f_1') })).body.friends.length, 0);
});
