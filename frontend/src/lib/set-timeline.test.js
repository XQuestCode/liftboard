import { describe, expect, it } from 'vitest'
import { setGap, exerciseGap, fmtGap, MAX_GAP } from './set-timeline.js'

const fmtDur = ms => Math.floor(ms / 60000) + ' min'
const T = 1_800_000_000_000
const set = (sec, done = true) => ({ done, at: sec == null ? undefined : T + sec * 1000 })

describe('set timeline', () => {
  it('measures from the last ticked set with a time', () => {
    const sets = [set(0), set(null, false), set(105), set(200, false)]
    expect(setGap(sets, 0)).toBeNull()
    expect(setGap(sets, 2)).toBe(105_000)
    expect(setGap(sets, 3)).toBeNull()
    expect(setGap([set(0), set(MAX_GAP / 1000 + 1)], 1)).toBeNull()
  })
  it('finds the exercise done just before this one started', () => {
    const entries = [{ sets: [set(0), set(120)] }, { sets: [set(400), set(500)] }, { sets: [set(null, false)] }]
    expect(exerciseGap(entries, 1)).toEqual({ ms: 280_000, idx: 0 })
    expect(exerciseGap(entries, 0)).toBeNull()
    expect(exerciseGap(entries, 2)).toBeNull()
  })
  it('reads short gaps as a clock and long ones as minutes', () => {
    expect(fmtGap(45_000, fmtDur)).toBe('45s')
    expect(fmtGap(105_000, fmtDur)).toBe('1:45')
    expect(fmtGap(12 * 60_000, fmtDur)).toBe('12 min')
  })
})
