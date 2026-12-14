// xquest: the admin's Analytics report, computed from what the server already keeps plus the
// activity counts (store.js). Aggregates only: no names, no workouts or meals, no per-person rows.
// Pure: server.js hands it the data, so the numbers can be tested without a server.
import { dayUTC } from './store.js';

const DAY = 86400000;
const arr = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const addDays = (day, n) => dayUTC(Date.parse(day + 'T00:00:00Z') + n * DAY);
const weekOf = day => { const t = Date.parse(day + 'T00:00:00Z'); const dow = (new Date(t).getUTCDay() + 6) % 7; return dayUTC(t - dow * DAY); };   // Monday
const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : 0);
const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/**
 * @param {object} p
 * @param {{id:string,created?:string,disabled?:boolean}[]} p.users
 * @param {(uid:string)=>object|null} p.stateOf     the profile's synced document
 * @param {(uid:string)=>object|null} p.nutritionOf the profile's diet document
 * @param {{a:string,b:string,status:string,created:number}[]} p.friendships
 * @param {object[]} p.tokens   api token rows (db.apiTokens)
 * @param {object[]} p.subs     push subscriptions
 * @param {{day:string,uid:string,kind:string,n:number}[]} p.activity  rows from the window start
 * @param {number} p.now
 * @param {number} p.days       length of the daily series
 */
export function analyticsReport({ users, stateOf, nutritionOf, friendships = [], tokens = [], subs = [], activity = [], now = Date.now(), days = 60 }) {
  const today = dayUTC(now);
  const from = addDays(today, -(days - 1));
  const live = users.filter(u => !u.disabled);
  const series = new Map();
  for (let i = 0; i < days; i++) series.set(addDays(from, i), { day: addDays(from, i), signups: 0, active: new Set(), opens: 0, workouts: 0, meals: 0, aiCalls: 0, aiUsers: new Set() });
  // Every day each profile did anything (any of: opened the app, logged a workout or food, an
  // assistant acting for them), for activity and retention. From the data where it is dated, so
  // the history before activity counting started is there too.
  const activeDays = new Map();   // uid -> Set(day)
  const touch = (uid, day) => { if (!isDay(day) || day > today) return; let s = activeDays.get(uid); if (!s) activeDays.set(uid, s = new Set()); s.add(day); const row = series.get(day); if (row) row.active.add(uid); };

  let workouts = 0, sets = 0, kg = 0, weighIns = 0, meals = 0, foodItems = 0, waterLogs = 0, suppLogs = 0;
  const withWorkout = new Set(), withMeal = new Set(), withWeight = new Set();
  for (const u of users) {
    const c = typeof u.created === 'string' ? u.created.slice(0, 10) : null;
    if (c && series.has(c)) series.get(c).signups++;
    const S = stateOf(u.id) || {};
    for (const w of arr(S.workouts)) {
      workouts++; withWorkout.add(u.id); touch(u.id, w.d);
      if (series.has(w.d)) series.get(w.d).workouts++;
      // As the app counts them (lib/history.js doneUnits): a ticked set, each side of a one-arm
      // set on its own. Volume is the one the app saved with the workout (`vol`, in the profile's unit).
      let own = 0
      for (const e of arr(w.entries)) for (const s of arr(e.sets)) {
        const sides = s.sides && typeof s.sides === 'object' ? [s.sides.L, s.sides.R] : null;
        const done = sides ? sides.filter(x => x && x.done).length : (s.done ? 1 : 0);
        sets += done;
        if (done && !s.warmup && !(Number(w.vol) > 0)) own += (+s.w || 0) * (+s.r || 0) * (sides ? done / 2 : 1);
      }
      kg += (Number(w.vol) > 0 ? Number(w.vol) : own) * (S.unit === 'lb' ? 0.45359237 : 1);
    }
    const bw = arr(S.bodyweight); weighIns += bw.length; if (bw.length) withWeight.add(u.id);
    const N = nutritionOf(u.id);
    for (const [d, day] of Object.entries(N?.days || {})) {
      const f = arr(day?.food);
      foodItems += f.length; waterLogs += arr(day?.water).length; suppLogs += arr(day?.supps).length;
      const m = new Set(f.map(x => x.meal || 'snack')).size;
      meals += m;
      if (f.length) { withMeal.add(u.id); touch(u.id, d); }
      if (series.has(d)) series.get(d).meals += m;
    }
  }

  const installed = new Set(), plat = new Map(), aiUsers30 = new Set(), opened = new Set();
  let aiCalls30 = 0, opens30 = 0;
  const by = {};
  const from30 = addDays(today, -29);
  for (const r of activity) {
    touch(r.uid, r.day);
    const row = series.get(r.day);
    if (r.kind === 'open') { opened.add(r.uid); if (row) row.opens += r.n; if (r.day >= from30) opens30 += r.n; }
    if (r.kind === 'pwa') installed.add(r.uid);
    if (r.kind.startsWith('plat:')) plat.set(r.uid, r.kind.slice(5));   // the latest wins (rows come in day order)
    if (r.kind === 'ai') { if (row) { row.aiCalls += r.n; row.aiUsers.add(r.uid); } if (r.day >= from30) { aiCalls30 += r.n; aiUsers30.add(r.uid); } }
    if (r.kind.startsWith('ai:') && r.day >= from30) by[r.kind.slice(3)] = (by[r.kind.slice(3)] || 0) + r.n;
  }

  const activeIn = (n, uids = null) => {
    const lo = addDays(today, -(n - 1)); let c = 0;
    for (const [uid, s] of activeDays) { if (uids && !uids.has(uid)) continue; for (const d of s) if (d >= lo) { c++; break; } }
    return c;
  };
  const liveIds = new Set(live.map(u => u.id));
  const dau = activeIn(1, liveIds), wau = activeIn(7, liveIds), mau = activeIn(30, liveIds);

  // Friends: accepted pairs, and how many profiles have at least one.
  const accepted = friendships.filter(f => f.status === 'accepted');
  const befriended = new Set(accepted.flatMap(f => [f.a, f.b]));
  // Assistants connected now: connector tokens that are not expired or revoked.
  const conns = tokens.filter(t => t && t.connector && !t.revoked && !(t.exp && t.exp <= now));
  const aiConnected = new Set(conns.map(t => t.userId));
  const aiBy = {};
  for (const t of conns) { const a = t.connector.assistant || 'other'; aiBy[a] = (aiBy[a] || 0) + 1; }
  const pushUsers = new Set(subs.map(s => s.userId));
  const platforms = {};
  for (const p of plat.values()) platforms[p] = (platforms[p] || 0) + 1;

  // Weekly cohorts by signup week: of those who joined, the share active in each following week.
  const cohorts = new Map();
  for (const u of users) {
    const c = typeof u.created === 'string' ? u.created.slice(0, 10) : null;
    if (!isDay(c) || c < addDays(today, -7 * 12)) continue;
    const wk = weekOf(c);
    let co = cohorts.get(wk); if (!co) cohorts.set(wk, co = { week: wk, size: 0, active: [0, 0, 0, 0, 0] });
    co.size++;
    const s = activeDays.get(u.id) || new Set();
    for (let k = 1; k <= 4; k++) {
      const lo = addDays(wk, 7 * k), hi = addDays(wk, 7 * k + 6);
      if (lo > today) { co.active[k] = null; continue; }
      for (const d of s) if (d >= lo && d <= hi) { co.active[k]++; break; }
    }
  }
  const retention = [...cohorts.values()].sort((a, b) => a.week.localeCompare(b.week))
    .map(c => ({ week: c.week, size: c.size, weeks: c.active.slice(1).map(n => (n == null ? null : pct(n, c.size))) }));

  const n = live.length;
  const growth = (lo, hi) => users.filter(u => typeof u.created === 'string' && u.created.slice(0, 10) >= lo && u.created.slice(0, 10) <= hi).length;
  const new7 = growth(addDays(today, -6), today), prev7 = growth(addDays(today, -13), addDays(today, -7));
  return {
    generated: now, today, days, from,
    totals: {
      users: n, disabled: users.length - n, new7, prev7, new30: growth(addDays(today, -29), today),
      dau, wau, mau, stickiness: pct(dau, mau),
      workouts, sets, tonnes: round(kg / 1000), weighIns,
      meals, foodItems, waterLogs, suppLogs,
      friendships: accepted.length, pending: friendships.length - accepted.length,
      avgFriends: n ? round(accepted.length * 2 / n) : 0,
      aiConnected: aiConnected.size, aiCalls30, aiUsers30: aiUsers30.size, opens30,
      installed: installed.size, pushUsers: pushUsers.size,
    },
    adoption: [
      { id: 'workout', label: 'Logged a workout', users: withWorkout.size },
      { id: 'meal', label: 'Logged food', users: withMeal.size },
      { id: 'weight', label: 'Logged body weight', users: withWeight.size },
      { id: 'friend', label: 'Has a friend', users: [...befriended].filter(id => liveIds.has(id)).length },
      { id: 'ai', label: 'Connected an AI', users: aiConnected.size },
      { id: 'pwa', label: 'Installed the app', users: installed.size },
      { id: 'push', label: 'Turned on notifications', users: pushUsers.size },
    ].map(a => ({ ...a, pct: pct(a.users, n) })),
    aiBy, aiCallsBy: by, platforms,
    daily: [...series.values()].map(r => ({ day: r.day, signups: r.signups, active: r.active.size, opens: r.opens, workouts: r.workouts, meals: r.meals, aiCalls: r.aiCalls, aiUsers: r.aiUsers.size })),
    retention,
  };
}

/** The daily series as CSV, for a spreadsheet or a pitch deck. */
export function dailyCsv(report) {
  const cols = ['day', 'signups', 'active', 'opens', 'workouts', 'meals', 'aiCalls', 'aiUsers'];
  return [cols.join(','), ...report.daily.map(r => cols.map(c => r[c]).join(','))].join('\n') + '\n';
}
