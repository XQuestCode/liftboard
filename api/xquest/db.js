/* xquest: the one database of this fork's own features, DATA_DIR/xquest.db (SQLite, built into
 * Node as node:sqlite, so no extra server and no extra dependency). Upstream openGym keeps its own
 * JSON files (db.json, state-<uid>.json); only what this fork adds lives here: the diet log and
 * friends. Schema changes are numbered migrations on PRAGMA user_version, run once at start.
 *
 * Rollback journal (not WAL) and synchronous=FULL: writes are small and rare, and a single file
 * is what the backup in scripts/xquest-update.sh copies (after VACUUM INTO, see backup()). */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MIGRATIONS = [
  // 1: the diet log (one JSON document per profile, as nutrition/core.js shapes it) and friends.
  `CREATE TABLE nutrition (
     uid TEXT PRIMARY KEY, rev INTEGER NOT NULL, updated INTEGER NOT NULL, doc TEXT NOT NULL);
   CREATE TABLE friend_codes (
     uid TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
   CREATE TABLE friendships (
     id TEXT PRIMARY KEY,
     a TEXT NOT NULL, b TEXT NOT NULL,             -- the two profiles, a < b
     status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
     requested_by TEXT NOT NULL,
     created INTEGER NOT NULL, accepted INTEGER,
     UNIQUE (a, b), CHECK (a < b));
   CREATE INDEX friendships_b ON friendships (b);
   CREATE TABLE friend_shares (                     -- what owner lets viewer see, per category
     owner TEXT NOT NULL, viewer TEXT NOT NULL, levels TEXT NOT NULL,
     PRIMARY KEY (owner, viewer));`,
  // 2: usage counts for the admin's Analytics page (analytics/): per UTC day, profile and kind
  // ('open', 'pwa', 'plat:ios', 'ai', 'ai:claude', …), how many times. Counts only, no content.
  `CREATE TABLE activity (
     day TEXT NOT NULL, uid TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 1,
     PRIMARY KEY (day, uid, kind));
   CREATE INDEX activity_uid ON activity (uid);`,
  // 3: feedback sent from the app (xquest/feedback.js); also posted to the Team's Discord channel.
  `CREATE TABLE feedback (
     id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, at INTEGER NOT NULL,
     kind TEXT NOT NULL, text TEXT NOT NULL, reply TEXT, version TEXT, device TEXT);
   CREATE INDEX feedback_uid ON feedback (uid, at);`,
  // 4: Open Food Facts answers by barcode (nutrition/barcode.js); food is null for "no such product".
  `CREATE TABLE food_barcodes (code TEXT PRIMARY KEY, at INTEGER NOT NULL, food TEXT);`,
  // 5: who is on the global leaderboard (board/routes.js): opt-in, a row per profile that joined.
  `CREATE TABLE board_optin (uid TEXT PRIMARY KEY, at INTEGER NOT NULL);`,
];

export function openXquestDb(dataDir, { file = path.join(dataDir, 'xquest.db') } = {}) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ':memory:') try { fs.chmodSync(file, 0o600); } catch { /* not ours to change */ }
  db.exec('PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const at = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = at; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try { db.exec(MIGRATIONS[v]); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  /** fn inside one transaction: all of it lands or none. */
  db.tx = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); db.exec('COMMIT'); return out; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  /** A consistent copy for backups, whatever is being written meanwhile. */
  db.backup = to => { try { fs.unlinkSync(to); } catch { /* none yet */ } db.exec(`VACUUM INTO '${String(to).replace(/'/g, "''")}'`); };
  return db;
}
