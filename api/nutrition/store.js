/* Where the nutrition documents live: DATA_DIR/nutrition/<uid>.json, one per profile, written the
 * way every other file of the api is (durable.js). Every change is read, applied and written
 * synchronously, so two requests can never interleave between the read and the write. */
import fs from 'node:fs';
import path from 'node:path';
import { atomicWrite } from '../durable.js';
import { normalize, applyOp, view, NutritionError } from './core.js';

const UID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function createNutritionStore(dataDir) {
  const dir = path.join(dataDir, 'nutrition');
  const fileOf = uid => {
    if (!UID_RE.test(String(uid))) throw new NutritionError(400, 'invalid', 'bad profile id');
    return path.join(dir, uid + '.json');
  };
  function read(uid) {
    const file = fileOf(uid);
    try { return normalize(JSON.parse(fs.readFileSync(file, 'utf8'))); }
    catch (e) {
      if (e.code === 'ENOENT') return normalize(null);
      // A file that does not parse is kept aside, never silently replaced with an empty log.
      if (e instanceof SyntaxError) throw new NutritionError(503, 'unreadable', 'the nutrition file does not read; it was left as it is');
      throw e;
    }
  }
  return {
    get(uid, range = {}) { return view(read(uid), range); },
    /** Applies `ops` (one or a list) together: all or nothing. → { rev, results } */
    apply(uid, ops, now = Date.now()) {
      const list = Array.isArray(ops) ? ops : [ops];
      if (!list.length || list.length > 50) throw new NutritionError(400, 'invalid', 'send 1 to 50 ops');
      const doc = read(uid);
      const results = list.map(op => applyOp(doc, op, now));
      doc.rev += 1; doc.updated = now;
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      atomicWrite(fileOf(uid), JSON.stringify(doc), 0o600);
      return { rev: doc.rev, results };
    },
    remove(uid) { try { fs.unlinkSync(fileOf(uid)); } catch { /* nothing logged */ } },
  };
}
