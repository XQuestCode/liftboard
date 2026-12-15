/* xquest: a friend request and a yes reach the other person's phone (friends/routes.js `notify`),
   a repeat or a decline does not, and a push that fails never fails the request. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendsRoutes } from '../friends/routes.js';

function setup({ request = { status: 'pending', id: 'fr_1', already: false }, answer = { status: 'accepted', uid: 'u_b' }, notify } = {}) {
  const sent = [];
  const users = { u_a: { id: 'u_a', name: 'Ana' }, u_b: { id: 'u_b', name: 'Ben' } };
  const store = { ownerOf: () => 'u_b', request: () => request, answer: () => answer };
  const guard = { retryAfter: () => 0, fail() {}, clear() {} };
  const routes = friendsRoutes({
    json: (res, status, body) => { res.status = status; res.body = body; },
    readBody: async req => req.body,
    readSession: () => users.u_a,
    tokenAuth: () => null, store, userById: id => users[id] || null, readState: () => null,
    origin: 'https://x', codeGuard: { addr: guard, acct: guard }, addressOf: () => '1.2.3.4',
    notify: notify || ((uid, p) => { sent.push({ uid, ...p }); }),
  });
  const call = async (key, body) => { const res = {}; await routes[key]({ body }, res); return res; };
  return { sent, call };
}

test('asking someone tells them; asking again does not', async () => {
  const a = setup();
  const r = await a.call('POST /api/friends/add', { code: 'FR-2345-6789' });
  assert.equal(r.status, 200);
  assert.deepEqual(a.sent, [{ uid: 'u_b', title: 'Liftboard', body: 'Ana wants to be friends', tag: 'friends', url: '#/friends' }]);
  const again = setup({ request: { status: 'pending', id: 'fr_1', already: true } });
  await again.call('POST /api/friends/add', { code: 'FR-2345-6789' });
  assert.equal(again.sent.length, 0);
});

test('asking back someone who asked first tells them it is a yes', async () => {
  const a = setup({ request: { status: 'accepted', id: 'fr_1', already: false } });
  await a.call('POST /api/friends/add', { code: 'FR-2345-6789' });
  assert.equal(a.sent[0].body, 'Ana accepted your friend request');
});

test('a yes tells the one who asked; a no tells nobody', async () => {
  const yes = setup();
  await yes.call('POST /api/friends/answer', { id: 'fr_1', accept: true });
  assert.deepEqual(yes.sent.map(s => [s.uid, s.body]), [['u_b', 'Ana accepted your friend request']]);
  const no = setup({ answer: { status: 'declined', uid: 'u_b' } });
  await no.call('POST /api/friends/answer', { id: 'fr_1', accept: false });
  assert.equal(no.sent.length, 0);
});

test('a push that throws or rejects never fails the request', async () => {
  const throws = setup({ notify: () => { throw new Error('no push'); } });
  assert.equal((await throws.call('POST /api/friends/add', { code: 'FR-2345-6789' })).status, 200);
  const rejects = setup({ notify: () => Promise.reject(new Error('gone')) });
  assert.equal((await rejects.call('POST /api/friends/answer', { id: 'fr_1', accept: true })).status, 200);
});
