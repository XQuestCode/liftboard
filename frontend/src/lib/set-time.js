// xquest: when a set was done (`at` on the set, epoch ms): read as a clock time, and set from one.
// Shared by the set menu's "Time done" (sheets.jsx SetTime) and the MCP tool edit_set_times.
//
// A clock time alone does not say which day: a session started at 23:00 Thursday has sets at
// 00:20, which is Friday. The day is the one that puts the time nearest the reference (the set's
// own time, or the session's start), so 00:20 lands after midnight and 22:50 stays before it.

const pad = n => String(n).padStart(2, '0')
export const CLOCK_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

/** 'HH:MM' in this device's (or server's) zone, '' for no time. */
export const clockOf = ms => {
  const n = Number(ms)
  if (!(n > 0)) return ''
  const d = new Date(n)
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}

/** The epoch of `hhmm` on the day before, of or after `ref`, whichever is nearest `ref`; null if not HH:MM. */
export function atClock(hhmm, ref) {
  const m = CLOCK_RE.exec(String(hhmm || ''))
  if (!m || !(Number(ref) > 0)) return null
  let best = null
  for (const shift of [-1, 0, 1]) {
    const d = new Date(Number(ref))
    d.setDate(d.getDate() + shift)
    d.setHours(Number(m[1]), Number(m[2]), 0, 0)
    const t = d.getTime()
    if (best == null || Math.abs(t - ref) < Math.abs(best - ref)) best = t
  }
  return best
}

/** Every set time in a workout moved by `delta` ms (the workout moved to another day or start). */
export function shiftSetTimes(entries, delta) {
  if (!delta || !Array.isArray(entries)) return entries
  const timed = x => x && (Number(x.at) > 0 || Number(x.sides?.L?.at) > 0 || Number(x.sides?.R?.at) > 0)
  if (!entries.some(e => (e?.sets || []).some(timed))) return entries   // nothing to move: the same list
  const move = x => (x && Number(x.at) > 0 ? { ...x, at: Number(x.at) + delta } : x)
  return entries.map(e => (Array.isArray(e?.sets)
    ? { ...e, sets: e.sets.map(s => { const n = move(s); return n?.sides ? { ...n, sides: { L: move(n.sides.L), R: move(n.sides.R) } } : n }) }
    : e))
}
