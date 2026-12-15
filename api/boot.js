// xquest: the api's entry point (the image runs `node boot.js`). It takes the port at once and
// only then waits for the data directory (writer-lock.js): while another api still holds it, as
// during a deploy (scripts/xquest-bluegreen.sh), this one is on standby and holds every request
// it gets instead of refusing it. Once the other api has saved and let go, server.js loads and
// answers them in the order they came. A visitor sees one slow request, never an error page.
//
// GET /api/boot-state answers at once in either state ({"state":"standby"} or "live"), for the
// deploy script. A request held longer than HOLD_MS gets a 503 instead of waiting for ever.
// `node server.js` still works on its own (tests, upstream's docs): it then listens itself.
import http from 'node:http';
import { acquireWriter } from './writer-lock.js';

const PORT = Number(process.env.PORT || 3000);
const DATA = process.env.DATA_DIR || '/data';
const HOLD_MS = Number(process.env.STANDBY_HOLD_MS || 60000);

let handle = null;
const held = [];
const json = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };

const server = http.createServer((req, res) => {
  if (req.url === '/api/boot-state') return json(res, 200, { state: handle ? 'live' : 'standby' });
  if (handle) return handle(req, res);
  const item = { req, res, timer: setTimeout(() => { item.gone = true; json(res, 503, { error: 'starting up, try again' }); }, HOLD_MS) };
  held.push(item);
});

let stopping = false;
const standbyStop = signal => {
  if (handle || stopping) return;   // live: server.js's own shutdown handles it
  stopping = true;
  console.log(`gym-api standby: ${signal}, stopping`);
  for (const h of held) if (!h.gone) { clearTimeout(h.timer); json(h.res, 503, { error: 'restarting, try again' }); }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGTERM', standbyStop);
process.on('SIGINT', standbyStop);

server.listen(PORT, async () => {
  console.log(`gym-api standby on :${server.address().port}, waiting for the data directory`);
  const lock = await acquireWriter(DATA, { log: m => console.log(m) });
  if (stopping) { lock.release(); return; }
  globalThis.__lbBoot = {
    server,
    release: lock.release,
    // server.js hands its request handler over here instead of listening.
    ready(h) {
      handle = h;
      process.off('SIGTERM', standbyStop);
      process.off('SIGINT', standbyStop);
      const waiting = held.splice(0).filter(x => !x.gone);
      for (const x of waiting) { clearTimeout(x.timer); h(x.req, x.res); }
      console.log(`gym-api live after ${lock.waitedMs} ms on standby; ${waiting.length} held request(s) answered`);
    },
  };
  try {
    await import('./server.js');
  } catch (e) {
    // Let go at once, so a rollback's api does not wait out a stale lock.
    console.error('gym-api failed to start:', e);
    lock.release();
    process.exit(1);
  }
});
