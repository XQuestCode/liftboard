// Logging a workout after the fact. The session itself is the ordinary active workout with a
// `backfill` field on it; these helpers are the parts that differ from a live session, kept
// pure so the date arithmetic and the history surgery can be tested without the UI.
import { bestWeightForEntry } from './history.ts'
import { isSideSet, syncSideAggregate } from './workout-model.ts'
import { mergeWorkoutMedia, stampWorkout } from './sync-merge.ts'

export const workoutsOn = (S, iso) => (S.workouts || []).filter(w => w.d === iso)

// Epoch of `iso` at the given wall-clock time, in the browser's zone — the same zone
// todayISO() and isoOf() use, so `d` and `start` agree the way they do for a live session.
export const backfillStart = (iso, time = '18:00') => {
  const [h, m] = String(time || '18:00').split(':').map(Number)
  const d = new Date(iso + 'T12:00:00')
  d.setHours(h || 0, m || 0, 0, 0)
  return d.getTime()
}

// A live session ends when you tap finish; a logged one ends when you said it did.
export const backfillEnd = active => active.start + Math.max(1, active.backfill?.durationMin || 60) * 60000

// When a set ticked now happened, in a workout logged into the past: the start you gave plus the
// time since you began logging it. Logging Thursday's 6 PM session at 12:30 AM stamped every set
// 12:30 AM Friday; now bench from 12:30 to 12:32 is 6:00 to 6:02, the way it was done. Logging
// past the length you gave is not cut off: the session's end follows the last set
// (pastSessionEnd). A session opened before `openedAt` existed starts its clock at the start.
export function backfillClock(active, now = Date.now()) {
  const start = Number(active?.start) || 0
  const opened = Number(active?.backfill?.openedAt)
  return start + (Number.isFinite(opened) && opened > 0 ? Math.max(0, now - opened) : 0)
}

const doneRows = entries => (entries || []).flatMap(e => (e?.sets || []).filter(x => x && x.done))

// The end of a logged past session: the length you gave, or later if its last set was later.
export function pastSessionEnd(active) {
  const last = Math.max(0, ...doneRows(active?.entries).map(x => Number(x.at) || 0))
  return Math.max(backfillEnd(active), last)
}

// Typed in to remember it rather than lifted along with: every set ticked within moments of the
// last (under 45 s a set on average), or ticked all at once (Mark all sets done gives no times).
// Two sets or more; then Finish offers to spread them over the session (spreadSets).
export const QUICK_SEC_PER_SET = 45
export function quickEntry(active) {
  const rows = doneRows(active?.entries)
  if (rows.length < 2) return false
  const times = rows.map(x => Number(x.at)).filter(n => n > 0)
  const span = times.length > 1 ? Math.max(...times) - Math.min(...times) : 0
  return span < rows.length * QUICK_SEC_PER_SET * 1000
}

// The done sets spaced evenly from the start to the end you gave, in the order the workout lists
// them: with 10 sets in an hour, one every 6 minutes, the last at the end. Per-side halves get
// their set's time. Returns new entries; the caller stores them.
export function spreadSets(active) {
  const start = Number(active?.start) || 0
  const n = doneRows(active?.entries).length
  if (!n) return active?.entries || []
  const gap = (backfillEnd(active) - start) / n
  let k = 0
  return (active.entries || []).map(e => ({
    ...e,
    sets: (e.sets || []).map(x => {
      if (!x || !x.done) return x
      const at = Math.round(start + gap * ++k)
      return x.sides ? { ...x, at, sides: { L: { ...x.sides.L, ...(x.sides.L?.done ? { at } : {}) }, R: { ...x.sides.R, ...(x.sides.R?.done ? { at } : {}) } } } : { ...x, at }
    }),
  }))
}

// The history a session logged into the past is built from (#284): only what came before it.
// Built from the whole log, "Log this workout" for a missed Monday opened at the weights Friday's
// session had progressed to and saved them as Monday's — a spike on the chart, and a best set dated
// days before it was lifted. A session sits where insertChronological files it, so everything filed
// ahead of that spot is its past: earlier days, and earlier the same day. The workout it replaces
// is not, since that one is gone once this is saved. A confirmed working weight (exWeights) dated
// after the day is later progression as well; one with no date is kept, nothing says when it came.
// A view for reading only: the lists are new, everything else is S's own.
// `strict` leaves out a workout started at the very same moment too: the one being edited, when
// it predates ids and has none to leave it out by.
export function historyAsOf(S, { d, start = 0, replaceId = null, strict = false }) {
  const sameDayBefore = w => (strict ? (w.start || 0) < start : (w.start || 0) <= start)
  const filedBefore = w => (w.d || '') < d || ((w.d || '') === d && sameDayBefore(w))
  const workouts = (S.workouts || []).filter(w => filedBefore(w) && !(replaceId != null && w.id === replaceId))
  const exWeights = Object.fromEntries(Object.entries(S.exWeights || {}).filter(([, kept]) => !kept?.d || kept.d <= d))
  return { ...S, workouts, exWeights }
}

// The history the running session is built from and held against: as of its own day while it is
// logged into the past, and the whole log for a live one (S itself, so that costs nothing). A
// saved workout open in the editor is held against what came before it, without itself: read
// from the whole log, its "Last time" line was itself, or a later session, and the Best chip
// compared it with lifts made after it (QA 1.3.9).
export const sessionHistory = S => {
  const A = S?.active
  if (A?.backfill) return historyAsOf(S, { d: A.d, start: A.start, replaceId: A.backfill.replaceId })
  if (A?.editingWorkoutId != null) return historyAsOf(S, { d: A.d, start: A.start, replaceId: A.editingWorkoutId, strict: true })
  return S
}

// The workouts array is chronological (History reverses it), so a past workout cannot just be
// pushed — it goes where its date and start time put it, after anything from the same moment.
export function insertChronological(workouts, w) {
  const key = x => [x.d || '', x.start || 0]
  const [d, s] = key(w)
  let i = workouts.length
  while (i > 0) {
    const [pd, ps] = key(workouts[i - 1])
    if (pd < d || (pd === d && ps <= s)) break
    i--
  }
  return [...workouts.slice(0, i), w, ...workouts.slice(i)]
}

// The history after a backfilled session is filed: the workout it replaces (if any) is gone
// and the new one sits in date order. Returns a new array; the caller stores it.
//
// Replacing re-logs that day's sets, not its photos and videos or its session note: those move
// onto the new record (the media after any it has; the note ahead of one written now), stamped
// like any other edit of a saved workout, so the progress photo or the "felt the knee" of a day
// logged again is not dropped with the old sets. `w` is changed in place when they do.
export function completeBackfill(workouts, active, w, now = Date.now()) {
  const replaceId = active.backfill?.replaceId
  if (!replaceId) return insertChronological(workouts, w)
  const replaced = workouts.find(x => x.id === replaceId)
  const had = Array.isArray(w.media) ? w.media.length : 0
  let carried = false
  if (replaced) {
    mergeWorkoutMedia(w, replaced)
    const old = (replaced.note || '').trim(), fresh = (w.note || '').trim()
    if (old && old !== fresh) {
      w.note = fresh && !fresh.includes(old) ? `${old}\n${fresh}` : (fresh || old)
      carried = w.note !== fresh
    }
  }
  if (carried || (Array.isArray(w.media) ? w.media.length : 0) > had) stampWorkout(w, now)
  return insertChronological(workouts.filter(x => x.id !== replaceId), w)
}

// "Mark all sets done" while logging a past workout (#284). A session written down after the
// fact went as planned more often than not — a routine that is just a run is the case that asked
// for it — and ticking every box one by one to say so is the chore that leaves it unlogged. Both
// sides of a unilateral set are ticked, and each exercise gets the top weight that ticking its
// last set would have stamped. Returns new entries; the caller stores them.
export function markAllSetsDone(entries) {
  return (entries || []).map(entry => {
    const sets = (entry.sets || []).map(s => (isSideSet(s)
      ? syncSideAggregate({ ...s, sides: { L: { ...s.sides.L, done: true }, R: { ...s.sides.R, done: true } } })
      : { ...s, done: true }))
    const next = { ...entry, sets }
    next.topW = bestWeightForEntry(next) || null
    return next
  })
}
