// xquest: the hub behind GET /api/events (xquest/live-events.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createLiveEvents } from '../xquest/live-events.js';

function fakeRes() {
  const r = new EventEmitter();
  r.out = ''; r.ended = false; r.head = null;
  r.writeHead = (code, h) => { r.head = { code, h }; };
  r.write = s => { if (r.ended) throw new Error('ended'); r.out += s; return true; };
  r.end = () => { r.ended = true; r.emit('close'); };
  return r;
}
const pair = () => { const req = new EventEmitter(); return { req, res: fakeRes() }; };
const kinds = res => res.out.split('\n').filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6)).kind);

test('a change reaches every open app of that profile, and only of that profile', () => {
  const live = createLiveEvents();
  const a1 = pair(), a2 = pair(), b = pair();
  live.subscribe('a', a1.req, a1.res); live.subscribe('a', a2.req, a2.res); live.subscribe('b', b.req, b.res);
  assert.equal(a1.res.head.h['Content-Type'].split(';')[0], 'text/event-stream');
  assert.equal(live.emit('a', 'nutrition'), 2);
  assert.equal(live.emit('a', 'nonsense'), 0);
  assert.deepEqual(kinds(a1.res), ['nutrition']);
  assert.deepEqual(kinds(b.res), []);
});

test('a closed app is forgotten; the oldest goes past the limit; closeAll ends them all', () => {
  const live = createLiveEvents({ maxPerUser: 2 });
  const x = pair(), y = pair(), z = pair();
  live.subscribe('a', x.req, x.res); live.subscribe('a', y.req, y.res);
  x.req.emit('close');
  assert.equal(live.count('a'), 1);
  live.subscribe('a', x.req, x.res = fakeRes()); live.subscribe('a', z.req, z.res);
  assert.equal(live.count('a'), 2);
  assert.equal(y.res.ended, true, 'the oldest made room');
  live.closeAll();
  assert.equal(live.count(), 0);
  assert.equal(z.res.ended, true);
});

test('a quiet stream gets a heartbeat comment', async () => {
  const live = createLiveEvents({ heartbeatMs: 10 });
  const p = pair();
  live.subscribe('a', p.req, p.res);
  await new Promise(r => setTimeout(r, 35));
  assert.match(p.res.out, /: beat/);
  live.closeAll();
});
