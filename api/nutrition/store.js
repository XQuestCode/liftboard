/* Where the nutrition documents live: the `nutrition` table of xquest.db (xquest/db.js), one
 * document per profile. Every change is read, applied and written inside one transaction, so two
 * requests can never interleave between the read and the write.
 *
 * Before the database, each profile had DATA_DIR/nutrition/<uid>.json; those are taken in once at
 * start and the folder is renamed nutrition.imported (kept, never deleted). */
import fs from 'node:fs';
import path from 'node:path';
import { normalize, applyOp, view, NutritionError, referencedPhotos } from './core.js';

const UID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const checkUid = uid => {
  if (!UID_RE.test(String(uid))) throw new NutritionError(400, 'invalid', 'bad profile id');
  return String(uid);
};

export function createNutritionStore(db, { dataDir = null } = {}) {
  const sel = db.prepare('SELECT doc FROM nutrition WHERE uid = ?');
  const put = db.prepare(`INSERT INTO nutrition (uid, rev, updated, doc) VALUES (?, ?, ?, ?)
    ON CONFLICT (uid) DO UPDATE SET rev = excluded.rev, updated = excluded.updated, doc = excluded.doc`);
  const del = db.prepare('DELETE FROM nutrition WHERE uid = ?');

  if (dataDir) importFiles(path.join(dataDir, 'nutrition'));
  function importFiles(dir) {
    let names;
    try { names = fs.readdirSync(dir).filter(n => n.endsWith('.json')); } catch { return; }
    db.tx(() => {
      for (const n of names) {
        const uid = n.slice(0, -5);
        if (!UID_RE.test(uid) || sel.get(uid)) continue;
        const doc = normalize(JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
        put.run(uid, doc.rev, doc.updated || Date.now(), JSON.stringify(doc));
      }
    });
    fs.renameSync(dir, dir + '.imported');
  }

  function read(uid) {
    const row = sel.get(checkUid(uid));
    if (!row) return normalize(null);
    try { return normalize(JSON.parse(row.doc)); }
    catch { throw new NutritionError(503, 'unreadable', 'the stored nutrition log does not read; it was left as it is'); }
  }
  return {
    get(uid, range = {}) { return view(read(uid), range); },
    /** Applies `ops` (one or a list) together: all or nothing. → { rev, results } */
    apply(uid, ops, now = Date.now()) {
      const list = Array.isArray(ops) ? ops : [ops];
      if (!list.length || list.length > 50) throw new NutritionError(400, 'invalid', 'send 1 to 50 ops');
      return db.tx(() => {
        const doc = read(uid);
        const results = list.map(op => applyOp(doc, op, now));
        doc.rev += 1; doc.updated = now;
        put.run(checkUid(uid), doc.rev, now, JSON.stringify(doc));
        return { rev: doc.rev, results };
      });
    },
    /** The photo files the profile's meals name (api/media.js keeps them); null if unreadable. */
    photoHashes(uid) {
      if (!UID_RE.test(String(uid))) return new Set();
      try { return referencedPhotos(read(uid)); } catch { return null; }
    },
    /** How often each catalogue food (food.ref.id) was logged lately, for the search to rank by. */
    usage(uid, days = 90, now = Date.now()) {
      const out = new Map();
      if (!UID_RE.test(String(uid))) return out;
      let doc; try { doc = read(uid); } catch { return out; }
      const since = new Date(now - days * 86400000).toISOString().slice(0, 10);
      for (const [date, d] of Object.entries(doc.days)) {
        if (date < since) continue;
        for (const f of d.food) if (f.ref?.id) out.set(f.ref.id, (out.get(f.ref.id) || 0) + 1);
      }
      return out;
    },
    remove(uid) { if (UID_RE.test(String(uid))) del.run(String(uid)); },
  };
}
