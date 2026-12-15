// xquest: the open app listens for "something of yours changed" (api/xquest/live-events.js,
// GET /api/events) and reads that part again at once: the AI logged a meal or a workout through
// the connector, another device saved, a friend answered. Without it the plan and workouts waited
// for the half-minute check, and the diet and friends screens for a reload.
//
// Same-origin web only: the stream rides the session cookie, which a paired phone talking to a
// remote server (api.js remoteAuth) does not use; that one keeps its half-minute check.
import { appBase } from './app-base.js'
import { remoteAuth } from './api.js'
import { readFriends } from './friends.js'
import { nutritionChanged } from './nutrition.js'

const DEBOUNCE_MS = 250
let es = null
let timer = null
const due = new Set()

/** Reads again what changed (each kind once however many events came in together). */
export function refreshKinds(kinds, { checkServer = () => {} } = {}) {
  const jobs = []
  if (kinds.has('data')) jobs.push(Promise.resolve().then(checkServer))
  if (kinds.has('nutrition')) jobs.push(Promise.resolve().then(nutritionChanged))
  if (kinds.has('friends')) jobs.push(readFriends())
  return Promise.allSettled(jobs)
}

/** Opens the stream for the signed-in profile (again, after a sign-in); `checkServer` is the store's cheap revision check. */
export function startLiveEvents({ checkServer } = {}) {
  stopLiveEvents()
  if (typeof EventSource === 'undefined' || remoteAuth()) return null
  const url = appBase().replace(/\/$/, '') + '/api/events'
  let opened = false
  es = new EventSource(url, { withCredentials: true })
  const queue = kinds => {
    for (const k of kinds) due.add(k)
    clearTimeout(timer)
    timer = setTimeout(() => { const kinds = new Set(due); due.clear(); refreshKinds(kinds, { checkServer }) }, DEBOUNCE_MS)
  }
  es.addEventListener('change', e => {
    try { const { kind } = JSON.parse(e.data); if (kind) queue([kind]) } catch { /* not ours */ }
  })
  // Back after a gap (a deploy's handover, the network, a phone waking): whatever was said
  // meanwhile was missed, so everything is read once.
  es.addEventListener('open', () => { if (opened) queue(['data', 'nutrition', 'friends']); opened = true })
  return es
}

export function stopLiveEvents() {
  clearTimeout(timer); due.clear()
  if (es) { try { es.close() } catch { /* closed */ } es = null }
}
