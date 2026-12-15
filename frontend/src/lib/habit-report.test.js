import { expect, it } from 'vitest'
import { habitReport, reportPeriod } from './habit-report.js'
import { checkHabit, starterHabits } from './habits.js'

const starters = starterHabits(key => key)
const today = '2024-03-02'

it('uses the configured week start, leap days and complete calendar years', () => {
  expect(reportPeriod('2024-01-01', 'week', 0)).toEqual({ from: '2023-12-31', to: '2024-01-06' })
  expect(reportPeriod('2024-03-01', 'week', 6)).toEqual({ from: '2024-02-24', to: '2024-03-01' })
  expect(reportPeriod('2024-02-04', 'month', 1)).toEqual({ from: '2024-02-01', to: '2024-02-29' })
  expect(reportPeriod(today, 'year', 1)).toEqual({ from: '2024-01-01', to: '2024-12-31' })
})

it('counts only eligible dates and reconciles totals across weeks, months and years', () => {
  const S = { weekStart: 1, habits: {
    walk: { name: 'Walk', start: '2024-03-01' },
    shower: { removed: '2024-03-02' },
  } }
  checkHabit(S, '2024-02-29', 'brush', true)
  checkHabit(S, '2024-02-29', 'shower', true)
  checkHabit(S, '2024-03-01', 'walk', true)
  checkHabit(S, '2024-03-02', 'walk', true)
  checkHabit(S, '2024-03-03', 'brush', true)
  for (const period of ['week', 'year']) {
    const report = habitReport(S, starters, today, today, period)
    expect(report).toMatchObject({ count: 4, total: 7, complete: 1, tracked: 3 })
    expect(report.rows).toMatchObject([
      { id: 'brush', count: 1, total: 3 },
      { id: 'shower', count: 1, total: 2 },
      { id: 'walk', count: 2, total: 2 },
    ])
    expect(report.months[1]).toEqual({ count: 2, total: 2 })
    expect(report.months[2]).toEqual({ count: 2, total: 5 })
  }
  const march = habitReport(S, starters, today, today, 'month')
  expect(march).toMatchObject({ count: 2, total: 5, complete: 0, tracked: 2 })
  expect(march.days[2].total).toBe(0)
  expect(habitReport(S, starters, today, '2024-01-01', 'month').total).toBe(0)
})

it('counts gaps after tracking began without counting the rest of the year as missed', () => {
  const S = { habitChallenge: { all: true, start: '2024-02-29' } }
  checkHabit(S, today, 'brush', true)
  checkHabit(S, today, 'shower', true)
  expect(habitReport(S, starters, today, today, 'year')).toMatchObject({ count: 2, total: 6, complete: 1, tracked: 3 })
})
