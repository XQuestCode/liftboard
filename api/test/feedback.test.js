// xquest: Send feedback (xquest/feedback.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openXquestDb } from '../xquest/db.js';
import { createFeedbackStore, feedbackRoutes } from '../xquest/feedback.js';

function rig({ webhook = 'https://discord.test/hook', ok = true, user = { id: 'u1', name: 'Ann' } } = {}) {
  const db = openXquestDb('', { file: ':memory:' });
  const store = createFeedbackStore(db);
  const sent = [];
  let t = Date.parse('2026-12-14T12:00:00Z');
  const routes = feedbackRoutes({
    store, webhook, now: () => t, log: () => {},
    readSession: () => user,
    readBody: async req => req.body,
    json: (res, code, body) => { res.code = code; res.body = body; },
    fetchImpl: async (url, opts) => { sent.push({ url, body: JSON.parse(opts.body) }); return { ok, status: ok ? 204 : 500 }; },
  });
  const post = async body => { const res = {}; await routes['POST /api/xquest/feedback']({ body }, res); return res; };
  return { db, store, sent, post, tick: ms => { t += ms; } };
}

test('feedback is kept and posted to the Team channel without pinging anyone', async () => {
  const r = rig();
  const res = await r.post({ kind: 'idea', text: '  A dark-mode-only chart please  ', reply: 'ann#1', version: '1.3.3', device: 'iPhone' });
  assert.equal(res.code, 200);
  assert.equal(res.body.posted, true);
  assert.equal(r.store.latest()[0].text, 'A dark-mode-only chart please');
  const e = r.sent[0].body;
  assert.deepEqual(e.allowed_mentions, { parse: [] });
  assert.equal(e.embeds[0].title, '💡 Idea');
  assert.ok(e.embeds[0].fields.some(f => f.name === 'From' && f.value === 'Ann'));
  assert.ok(e.embeds[0].fields.some(f => f.name === 'Reply to' && f.value === 'ann#1'));
});

test('signed in only, says something, and an unknown kind is "other"', async () => {
  assert.equal((await rig({ user: null }).post({ text: 'hello there' })).code, 401);
  const r = rig();
  assert.equal((await r.post({ text: ' x ' })).code, 400);
  await r.post({ kind: 'nonsense', text: 'hello there' });
  assert.equal(r.store.latest()[0].kind, 'other');
});

test('five an hour, then a pause', async () => {
  const r = rig();
  for (let i = 0; i < 5; i++) assert.equal((await r.post({ text: 'note ' + i })).code, 200);
  assert.equal((await r.post({ text: 'one more' })).code, 429);
  r.tick(3600001);
  assert.equal((await r.post({ text: 'one more' })).code, 200);
});

test('a webhook that fails or is not set never loses the message; deleting the account removes it', async () => {
  const r = rig({ ok: false });
  assert.equal((await r.post({ text: 'still here' })).body.posted, false);
  const quiet = rig({ webhook: '' });
  assert.equal((await quiet.post({ text: 'no hook' })).body.posted, false);
  assert.equal(quiet.sent.length, 0);
  assert.equal(r.store.latest().length, 1);
  r.store.removeUser('u1');
  assert.equal(r.store.latest().length, 0);
});
