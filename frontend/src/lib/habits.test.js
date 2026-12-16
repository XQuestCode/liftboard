import { expect, it } from 'vitest'
import { defaultHabitOptions, setDefaultHabits, starterHabits, challengeSetup, checkHabit, habitsForDay, habitChallenge, closeChallenge, challengesInRange } from './habits.js'
import { mergeStates } from './sync-merge.ts'

const starters = { brush: { name: 'Brush teeth' }, shower: { name: 'Shower' } }
const day = '2026-12-16'

it('keeps the starter checklist localised and preserves earlier dates when habits change', () => {
  const S = { habits: { brush: { removed: day }, walk: { name: 'Walk', start: day } } }
  checkHabit(S, '2026-12-15', 'brush', true)
  const past = habitsForDay(S, '2026-12-15', starters)
  expect(past.count).toBe(1)
  expect(past.rows.map(r => r.name)).toEqual(['Brush teeth', 'Shower'])
  expect(habitsForDay(S, day, starters).rows.map(r => r.name)).toEqual(['Shower', 'Walk'])
  expect(habitsForDay(S, day, starters).count).toBe(0)
})

it('merges independent checks on the same date and keeps an explicit uncheck', () => {
  const phone = { _ts: 100, unit: 'kg' }
  const web = { _ts: 200, unit: 'kg' }
  checkHabit(phone, day, 'brush', true, 100)
  checkHabit(web, day, 'shower', true, 200)
  const merged = mergeStates(phone, web)
  expect(habitsForDay(merged, day, starters).count).toBe(2)
  checkHabit(phone, day, 'brush', false, 300)
  expect(habitsForDay(mergeStates(merged, phone), day, starters).count).toBe(1)
})

it('tracks only the selected habit over 21 local dates, including the start and end', () => {
  const S = { habitChallenge: { id: 'brush', start: day } }
  checkHabit(S, '2026-12-15', 'brush', true)
  checkHabit(S, day, 'shower', true)
  checkHabit(S, '2026-12-17', 'brush', true)
  checkHabit(S, '2027-01-06', 'brush', true)
  expect(habitChallenge(S, day)).toMatchObject({ count: 0, end: '2027-01-05' })
  const run = habitChallenge(S, '2026-12-18')
  expect(run.days[0].missed).toBe(true)
  expect(run.count).toBe(1)
  expect(habitChallenge(S, '2027-01-06')).toMatchObject({ finished: true, complete: false, count: 1 })
  for (const d of run.days) checkHabit(S, d.date, 'brush', true)
  expect(habitChallenge(S, '2027-01-04')).toMatchObject({ count: 20, finished: false })
  expect(habitChallenge(S, '2027-01-05')).toMatchObject({ count: 21, complete: true })
  checkHabit(S, day, 'brush', false)
  expect(habitChallenge(S, '2027-01-05').count).toBe(20)
})

it('counts calendar dates across daylight saving and ends when the target is removed', () => {
  const S = { habitChallenge: { id: 'walk', start: '2026-10-01' } }
  const run = habitChallenge(S, '2026-10-14')
  expect(run.end).toBe('2026-10-21')
  expect(new Set(run.days.map(d => d.date)).size).toBe(21)
  S.habits = { walk: { name: 'Walk', removed: '2026-10-14' } }
  expect(habitChallenge(S, '2026-10-14').finished).toBe(true)
  S.habitChallenge = null
  expect(habitChallenge(S, '2026-10-14')).toBeNull()
})

it('scores all habits against the list due on each date, including later additions and removals', () => {
  const S = {
    habitChallenge: { all: true, start: day },
    habits: { walk: { name: 'Walk', start: '2026-12-17' }, shower: { removed: '2026-12-18' } },
  }
  checkHabit(S, day, 'brush', true)
  expect(habitChallenge(S, day).count).toBe(0)
  checkHabit(S, day, 'shower', true)
  checkHabit(S, '2026-12-17', 'brush', true)
  checkHabit(S, '2026-12-17', 'shower', true)
  checkHabit(S, '2026-12-18', 'brush', true)
  checkHabit(S, '2026-12-18', 'walk', true)
  expect(habitChallenge(S, '2026-12-18')).toMatchObject({ count: 2, all: true, finished: false })
  checkHabit(S, '2026-12-17', 'walk', true)
  expect(habitChallenge(S, '2026-12-18').count).toBe(3)
  checkHabit(S, day, 'brush', false)
  expect(habitChallenge(S, '2026-12-18').count).toBe(2)
})

it('never awards credit for an empty list', () => {
  const S = { habitChallenge: { all: true, start: day }, habits: { brush: { removed: day }, shower: { removed: day } } }
  expect(habitChallenge(S, '2027-01-06')).toMatchObject({ count: 0, complete: false, finished: true })
})

it('uses a renamed starter on the calendar and in current and archived challenges', () => {
  const S = { habitChallenge: { id: 'brush', start: day } }
  checkHabit(S, day, 'brush', true)
  S.habits = { brush: { name: 'Brush and floss' } }
  expect(habitsForDay(S, day, starters).rows[0]).toMatchObject({ name: 'Brush and floss', done: true })
  expect(habitChallenge(S, day, starters)).toMatchObject({ name: 'Brush and floss', count: 1 })
  closeChallenge(S, day)
  expect(challengesInRange(S, starters, day, day, day)[0]).toMatchObject({ name: 'Brush and floss', count: 1 })
})

it('validates whole-day lengths, calendar dates and eligibility for the selected target', () => {
  const S = { habits: { walk: { name: 'Walk', start: day } } }
  const make = changes => challengeSetup(S, starters, day, { target: 'walk', start: day, duration: 21, ...changes })
  for (const duration of [0, 366, 1.2, NaN]) expect(make({ duration }).error).toBe('duration')
  expect(make({ start: '2026-02-30' }).error).toBe('start')
  expect(make({ start: '2026-12-15' })).toEqual({ error: 'start', earliest: day })
  expect(make({ target: 'missing' }).error).toBe('target')
  expect(make({ target: 'all', duration: 365 }).config).toEqual({ all: true, start: day, duration: 365 })
  expect(make({ duration: 1 }).config).toEqual({ id: 'walk', start: day, duration: 1 })
})

it('keeps scheduled challenges out of reports and cancels them without phantom history', () => {
  const S = { habitChallenge: { all: true, start: '2026-12-17', duration: 30 } }
  expect(habitChallenge(S, day)).toMatchObject({ count: 0, finished: false, end: '2027-01-15' })
  expect(challengesInRange(S, starters, day, day, '2027-01-15')).toEqual([])
  expect(closeChallenge(S, day)).toBeNull()
  expect(S.habitRuns).toBeUndefined()
  expect(S.habitChallenge).toBeNull()
})

it('reuses checks after changing target, start and duration and preserves separate archived runs', () => {
  const S = { habitChallenge: { all: true, start: day } }
  checkHabit(S, day, 'brush', true)
  expect(habitChallenge(S, day)).toMatchObject({ count: 0, duration: 21 })
  S.habitChallenge = { id: 'brush', start: day, duration: 1 }
  expect(habitChallenge(S, day)).toMatchObject({ complete: true, count: 1, end: day })
  closeChallenge(S, day, 1)
  S.habitChallenge = { id: 'brush', start: day, duration: 3 }
  closeChallenge(S, '2026-12-19', 2)
  expect(challengesInRange(S, starters, '2026-12-19', day, '2026-12-19')).toMatchObject([
    { duration: 1, count: 1, complete: true }, { duration: 3, count: 1, missed: 2, complete: false },
  ])
})

it('enables defaults from today, skips paused days and keeps earlier check marks after restoring', () => {
  const presets = starterHabits(k => k)
  const S = { habitChallenge: { all: true, start: day } }
  const due = d => habitsForDay(S, d, presets).rows.map(r => r.id)
  expect(due(day)).toEqual(['brush', 'shower'])
  setDefaultHabits(S, day, presets, { read: true, shower: false }, 10)
  checkHabit(S, day, 'brush', true)
  checkHabit(S, day, 'read', true)
  setDefaultHabits(S, '2026-12-17', presets, { read: false }, 20)
  checkHabit(S, '2026-12-17', 'brush', true)
  setDefaultHabits(S, '2026-12-19', presets, { read: true, shower: true }, 30)
  expect(due('2026-12-15')).toEqual(['brush', 'shower'])
  expect(due(day)).toEqual(['brush', 'read'])
  expect(due('2026-12-17')).toEqual(['brush'])
  expect(due('2026-12-18')).toEqual(['brush'])
  expect(due('2026-12-19')).toEqual(['brush', 'shower', 'read'])
  expect(habitChallenge(S, '2026-12-19').count).toBe(2)
  expect(habitsForDay(S, '2026-12-19', starterHabits(k => k === 'Read' ? 'Lire' : k)).rows.at(-1).name).toBe('Lire')
})

it('respects custom names and avoids duplicating an existing habit', () => {
  const presets = starterHabits(k => k)
  const S = { habits: { brush: { name: 'Brush twice' }, yoga: { name: 'stretch', start: day } } }
  const opts = defaultHabitOptions(S, day, presets)
  expect(opts[0]).toMatchObject({ name: 'Brush twice', enabled: true })
  expect(opts.find(o => o.id === 'stretch').duplicate).toBe(true)
  setDefaultHabits(S, day, presets, { stretch: true, brush: false })
  expect(S.habits.stretch).toBeUndefined()
  expect(S.habits.brush.name).toBe('Brush twice')
})
