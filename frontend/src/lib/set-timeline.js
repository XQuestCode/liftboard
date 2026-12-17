// The workout's timeline (Discord 'set-timeline'): a dotted line between two ticked sets that says
// how long passed between them, and one above an exercise that says how long after the last one
// it started. Read from each set's tick time (`set.at`, epoch ms): a set with none, or a gap past
// MAX_GAP (a day's sets logged later, an overnight edit), draws no line.

export const MAX_GAP = 3 * 3600e3

const atOf = s => (s && s.done && Number(s.at) > 0 ? Number(s.at) : 0)

/** ms between set `i` and the ticked set before it in the same exercise, or null. */
export function setGap(sets, i) {
  const at = atOf(sets?.[i])
  if (!at) return null
  for (let k = i - 1; k >= 0; k--) {
    const before = atOf(sets[k])
    if (!before) continue
    const ms = at - before
    return ms >= 0 && ms <= MAX_GAP ? ms : null
  }
  return null
}

/**
 * How long after the last set of another exercise this one's first ticked set came:
 * { ms, idx } with idx that exercise's entry index, or null.
 */
export function exerciseGap(entries, idx) {
  const own = (entries?.[idx]?.sets || []).map(atOf).filter(Boolean)
  if (!own.length) return null
  const first = Math.min(...own)
  let best = null
  ;(entries || []).forEach((e, j) => {
    if (j === idx) return
    for (const s of e?.sets || []) {
      const at = atOf(s)
      if (at && at <= first && (!best || at > best.at)) best = { at, idx: j }
    }
  })
  if (!best) return null
  const ms = first - best.at
  return ms <= MAX_GAP ? { ms, idx: best.idx } : null
}

/** "45s", "1:45", "12 min", "1h 5m". */
export function fmtGap(ms, fmtDur) {
  const sec = Math.round(ms / 1000)
  if (sec < 60) return sec + 's'
  if (sec < 600) return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
  return fmtDur(ms)
}
