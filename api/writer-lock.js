// xquest: one writer for a data directory, so a deploy can start the next api beside the running
// one (scripts/xquest-bluegreen.sh) without two processes ever saving db.json or xquest.db.
//
// The lock is a file in the data directory, `.writer.lock`, made with O_EXCL. Its holder writes
// who it is into it and touches it every second; on a clean stop it removes it after its last
// save (server.js's shutdown closers). Another api waits for the file to go away. One whose holder
// died without removing it (a SIGKILL, a power cut) is taken over once it has not been touched
// for `staleMs`. A holder that finds the file no longer names it (its heartbeat stalled long
// enough for another to take over) must not save again, so it exits at once.
//
// A file rather than flock(): the data directory is a bind mount shared by two containers, and a
// file plus a heartbeat behaves the same on any filesystem and is easy to look at by hand.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const LOCK_NAME = '.writer.lock';

/**
 * Waits until this process holds the data directory, then keeps holding it.
 * @param {string} dir the data directory
 * @param {object} [o]
 * @param {number} [o.staleMs] a lock untouched this long belongs to a process that is gone
 * @param {number} [o.beatMs] how often the holder touches the lock
 * @param {number} [o.pollMs] how often a waiter looks again
 * @param {(msg: string) => void} [o.log]
 * @param {() => void} [o.onLost] called if another process took the lock over (default: exit 70)
 * @returns {Promise<{ release: () => void, waitedMs: number }>}
 */
export async function acquireWriter(dir, { staleMs = 15000, beatMs = 1000, pollMs = 50, log = () => {}, onLost } = {}) {
  const file = path.join(dir, LOCK_NAME);
  const me = `${os.hostname()} pid ${process.pid} since ${new Date().toISOString()}`;
  const start = Date.now();
  let told = false;
  for (;;) {
    try {
      const fd = fs.openSync(file, 'wx', 0o600);
      try { fs.writeSync(fd, me + '\n'); } finally { fs.closeSync(fd); }
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let st = null, holder = '';
    try { st = fs.statSync(file); holder = fs.readFileSync(file, 'utf8').trim(); } catch { continue; /* gone meanwhile: try again */ }
    if (Date.now() - st.mtimeMs > staleMs) {
      log(`writer lock: ${holder || 'an unknown holder'} has not touched it for ${Math.round((Date.now() - st.mtimeMs) / 1000)} s, taking it over`);
      try { fs.unlinkSync(file); } catch { /* someone else did */ }
      continue;
    }
    if (!told) { log(`writer lock: held by ${holder || 'another process'}, waiting`); told = true; }
    await new Promise(r => setTimeout(r, pollMs));
  }
  const waitedMs = Date.now() - start;
  const ours = () => { try { return fs.readFileSync(file, 'utf8').trim() === me; } catch { return false; } };
  let released = false;
  const lost = onLost || (() => { console.error('writer lock: another process holds the data now, stopping without saving'); process.exit(70); });
  const beat = setInterval(() => {
    if (released) return;
    if (!ours()) { released = true; clearInterval(beat); lost(); return; }
    const now = new Date();
    try { fs.utimesSync(file, now, now); } catch { /* checked again next beat */ }
  }, beatMs);
  beat.unref();
  const release = () => {
    if (released) return;
    released = true;
    clearInterval(beat);
    if (ours()) { try { fs.unlinkSync(file); } catch { /* already gone */ } }
  };
  return { release, waitedMs };
}
