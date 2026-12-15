// xquest: what the bell on Home lists. Everything comes from the friends overview the app already
// reads (GET /api/friends, lib/friends.js), so there is no feed of its own on the server: a request
// waiting, a new friend, a friend's records this week, a friend who trained today, a friend ahead
// of you on this week's board. Which ones were seen is remembered on this device, per profile.
import { useEffect, useState } from 'react'
import { weekDone } from './friends.js'

const NEW_FRIEND_DAYS = 14
const KEEP = 300   // seen ids remembered; the oldest go first
const DAY = 86400000

/** The items, newest first, with requests (the ones that want an answer) on top. */
export function feed(data, now = Date.now()) {
  if (!data) return []
  const out = []
  for (const r of data.incoming || []) out.push({ id: 'req:' + r.id, kind: 'request', at: r.at || 0, user: r.user, req: r })
  const mine = weekDone(data.me?.summary)
  let ahead = null
  for (const f of data.friends || []) {
    if (f.since && now - f.since < NEW_FRIEND_DAYS * DAY) out.push({ id: 'friend:' + f.id, kind: 'friend', at: f.since, user: f.user })
    const s = f.theirs?.includes('metrics') ? f.summary : null
    if (!s) continue
    const lastAt = s.lastWorkout ? Date.parse(s.lastWorkout + 'T12:00:00') : 0
    const pr = (s.flags || []).find(x => x.kind === 'pr')
    if (pr) out.push({ id: `pr:${f.user.id}:${s.lastWorkout}:${pr.n}`, kind: 'pr', at: lastAt, user: f.user, n: pr.n, ex: pr.ex || [] })
    else if (s.lastWorkout && s.lastWorkout === data.today) out.push({ id: `trained:${f.user.id}:${data.today}`, kind: 'trained', at: lastAt, user: f.user })
    const done = weekDone(s)
    if (done > mine && (!ahead || done > ahead.done)) ahead = { f, done, at: lastAt }
  }
  if (ahead) out.push({ id: `ahead:${ahead.f.user.id}:${ahead.done}:${mine}`, kind: 'ahead', at: ahead.at, user: ahead.f.user, theirs: ahead.done, mine })
  const rank = i => (i.kind === 'request' ? 0 : 1)
  return out.sort((a, b) => rank(a) - rank(b) || b.at - a.at)
}

const key = uid => 'lb_notif_seen:' + uid
export function seenIds(uid) {
  try { const v = JSON.parse(localStorage.getItem(key(uid)) || '[]'); return new Set(Array.isArray(v) ? v : []) } catch { return new Set() }
}
/** How many the badge shows: requests until they are answered, the rest until the bell is opened. */
export function unseenCount(uid, items) {
  const seen = seenIds(uid)
  return items.filter(i => i.kind === 'request' || !seen.has(i.id)).length
}
export function markSeen(uid, items) {
  const seen = [...seenIds(uid)]
  for (const i of items) if (!seen.includes(i.id)) seen.push(i.id)
  try { localStorage.setItem(key(uid), JSON.stringify(seen.slice(-KEEP))) } catch { /* private mode: the badge comes back */ }
  for (const fn of seenListeners) fn(v => v + 1)
}
const seenListeners = new Set()
/** Changes whenever markSeen runs, so the badge redraws when the bell's sheet is opened. */
export function useSeenVersion() {
  const [v, setV] = useState(0)
  useEffect(() => { seenListeners.add(setV); return () => seenListeners.delete(setV) }, [])
  return v
}
