import { isoOf, weekKey, weekStartOf } from './format.ts'
import { addDays } from './recap-period.ts'
import { habitsForDay } from './habits.js'

// Starter habits have no creation date. Don't count the time before the profile
// started tracking them as missed days, even in a full-year report.
function trackingStart(S, today) {
  let first = today
  function include(date) {
    if (date && date < first) first = date
  }
  include(S.habitChallenge?.start)
  for (const run of Object.values(S.habitRuns || {})) include(run?.start)
  for (const key of Object.keys(S.habitChecks || {})) include(key.slice(0, 10))
  for (const habit of Object.values(S.habits || {})) {
    include(habit?.start)
    include(habit?.removed)
  }
  return first
}

export function reportPeriod(anchor, period, weekStart) {
  if (period === 'week') {
    const from = weekKey(anchor, weekStart)
    return { from, to: addDays(from, 6) }
  }
  const [year, month] = anchor.split('-').map(Number)
  const annual = period === 'year'
  return {
    from: isoOf(new Date(year, annual ? 0 : month - 1, 1, 12)),
    to: isoOf(new Date(year, annual ? 12 : month, 0, 12)),
  }
}

export function habitReport(S, starters, today, anchor, period) {
  const { from, to } = reportPeriod(anchor, period, weekStartOf(S))
  return habitsInRange(S, starters, today, from, to)
}

export function habitsInRange(S, starters, today, from, to) {
  const first = trackingStart(S, today)
  const byHabit = new Map()
  const days = []
  const months = Array.from({ length: 12 }, () => ({ count: 0, total: 0 }))
  let count = 0, total = 0, tracked = 0, complete = 0
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const active = first <= date && date <= today
    const day = active ? habitsForDay(S, date, starters) : { count: 0, rows: [] }
    const due = day.rows.length
    days.push({ date, count: day.count, total: due })
    if (!due) continue
    tracked++
    if (day.complete) complete++
    count += day.count
    total += due
    const month = months[Number(date.slice(5, 7)) - 1]
    month.count += day.count
    month.total += due
    for (const { id, name, done } of day.rows) {
      if (!byHabit.has(id)) byHabit.set(id, { id, name, count: 0, total: 0 })
      const row = byHabit.get(id)
      row.total++
      if (done) row.count++
    }
  }
  return { from, to, first, days, months, count, total, tracked, complete, rows: [...byHabit.values()] }
}
