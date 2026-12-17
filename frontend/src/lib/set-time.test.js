import { describe, it, expect } from 'vitest'
import { clockOf, atClock, shiftSetTimes } from './set-time.js'
import { backfillClock, backfillStart, pastSessionEnd, quickEntry, spreadSets } from './backfill.js'
import { retimeWorkout } from './workout-date.ts'

const at = (iso, hhmm) => backfillStart(iso, hhmm)

describe('set times', () => {
  it('reads and sets a clock time on the nearest day', () => {
    const start = at('2026-12-17', '23:00')
    expect(clockOf(start)).toBe('23:00')
    expect(atClock('23:40', start)).toBe(at('2026-12-17', '23:40'))
    expect(atClock('00:20', start)).toBe(at('2026-12-18', '00:20'))   // after midnight: Friday
    expect(atClock('22:50', at('2026-12-18', '00:10'))).toBe(at('2026-12-17', '22:50'))
    expect(atClock('25:00', start)).toBe(null)
    expect(clockOf(0)).toBe('')
  })
  it('a past workout ticks on its own clock: its start plus the time since logging began', () => {
    const start = at('2026-12-17', '18:00')
    const opened = at('2026-12-18', '00:30')
    const A = { start, backfill: { durationMin: 60, openedAt: opened } }
    expect(clockOf(backfillClock(A, opened + 4 * 60000))).toBe('18:04')
    expect(clockOf(backfillClock(A, opened + 25 * 60000))).toBe('18:25')
    // logging longer than the length given: not cut off, and the session's end follows the last set
    expect(clockOf(backfillClock(A, opened + 70 * 60000))).toBe('19:10')
    const long = { ...A, entries: [{ id: 'bench', sets: [{ done: true, at: backfillClock(A, opened + 70 * 60000) }] }] }
    expect(clockOf(pastSessionEnd(long))).toBe('19:10')
    expect(clockOf(pastSessionEnd({ ...A, entries: [] }))).toBe('19:00')
    expect(backfillClock({ start, backfill: { durationMin: 60 } }, opened)).toBe(start)   // opened before openedAt existed
  })
  it('moving a workout moves its set times, both sides of a per-side set too', () => {
    const start = at('2026-12-10', '18:00')
    const w = { id: 'w1', d: '2026-12-10', start, end: start + 3600000, entries: [{ id: 'bench', sets: [{ done: true, at: start + 600000 }, { done: false }, { at: start + 900000, sides: { L: { at: start + 800000 }, R: { done: true } } }] }] }
    const moved = retimeWorkout(w, '2026-12-11', '07:30')
    const s = moved.entries[0].sets
    expect(clockOf(s[0].at)).toBe('07:40')
    expect(s[1]).toEqual({ done: false })
    expect(clockOf(s[2].at)).toBe('07:45')
    expect(clockOf(s[2].sides.L.at)).toBe('07:43')
    expect(shiftSetTimes(w.entries, 0)).toBe(w.entries)
  })
  it('typed in quickly: noticed, and spread evenly over the session on request', () => {
    const start = at('2026-12-17', '18:00')
    const set = (sec, extra = {}) => ({ done: true, at: start + sec * 1000, ...extra })
    const A = sets => ({ start, backfill: { durationMin: 60 }, entries: [{ id: 'bench', sets }] })
    expect(quickEntry(A([set(0), set(20), set(40), { done: false }]))).toBe(true)             // 3 sets in 40 s
    expect(quickEntry(A([set(0), set(150), set(300)]))).toBe(false)                         // lifted along with
    expect(quickEntry(A([{ done: true }, { done: true }]))).toBe(true)                      // Mark all sets done
    expect(quickEntry(A([set(0)]))).toBe(false)                                             // one set: nothing to spread
    const spread = spreadSets({ ...A([set(0), { done: false }, set(5)]), entries: [
      { id: 'bench', sets: [set(0), { done: false }, set(5)] },
      { id: 'curl', sets: [{ done: true, sides: { L: { done: true }, R: { done: true } } }] },
    ] })
    expect(spread[0].sets.map(x => clockOf(x.at))).toEqual(['18:20', '', '18:40'])
    expect(clockOf(spread[1].sets[0].at)).toBe('19:00')
    expect(clockOf(spread[1].sets[0].sides.R.at)).toBe('19:00')
  })
})
