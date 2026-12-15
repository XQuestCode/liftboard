import { addDays } from './recap-period.ts'

export const starterHabits = t => ({ brush: { name: t('Brush teeth') }, shower: { name: t('Shower') } })

// Stable keys let the starter habits follow the display language without resetting history.
export function habitsForDay(S, day, starters) {
  const habits = { ...starters, ...S.habits }
  const rows = []
  for (const [id, habit] of Object.entries(habits)) {
    const name = habit?.name || starters[id]?.name
    if (typeof name !== 'string' || !habit || habit.start > day) continue
    const done = !!S.habitChecks?.[day + ':' + id]?.done
    if (habit.removed && day >= habit.removed && !done) continue
    rows.push({ id, name, done, removed: !!habit.removed })
  }
  const count = rows.filter(r => r.done).length
  return { rows, count, complete: count > 0 && count === rows.length }
}

// Keep an unchecked entry so an older device can't restore the check on sync.
export function checkHabit(S, day, id, done, now = Date.now()) {
  S.habitChecks ??= {}
  S.habitChecks[day + ':' + id] = { done, _ts: now }
}

// Only the target and start date are saved. Correcting a past check also corrects the score.
export const CHALLENGE_DAYS = 21
export function habitChallenge(S, today, starters = starterHabits(key => key), target = S.habitChallenge) {
  const { id, start, all = false } = target || {}
  if ((!all && !id) || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return null
  const days = Array.from({ length: CHALLENGE_DAYS }, (_, i) => {
    const date = addDays(start, i)
    // Use each day's checklist, so a new habit doesn't change earlier days.
    const done = date <= today && (all ? habitsForDay(S, date, starters).complete : !!S.habitChecks?.[date + ':' + id]?.done)
    return { date, done, missed: date < today && !done }
  })
  const end = days.at(-1).date
  const count = days.filter(d => d.done).length
  const complete = count === CHALLENGE_DAYS
  const name = all ? null : S.habits?.[id]?.name || starters[id]?.name
  return { id, all, name, start, end, days, count, complete, finished: complete || today > end || (!all && !!S.habits?.[id]?.removed) }
}

// Closing a run keeps its dates for reports. Scores still follow corrections to the daily log.
export function closeChallenge(S, today, now = Date.now()) {
  const run = S.habitChallenge
  const key = run.start + ':' + (run.all ? 'all' : run.id)
  S.habitRuns ??= {}
  S.habitRuns[key] = { ...run, closed: today, _ts: now }
  S.habitChallenge = null
  return key
}

// Only count days inside both the report and the challenge. Today is still open.
export function challengesInRange(S, starters, today, from, to) {
  const result = []
  for (const target of [...Object.values(S.habitRuns || {}), S.habitChallenge]) {
    if (!target?.start || target.start > to || target.start > today) continue
    const run = habitChallenge(S, today, starters, target)
    if (!run) continue
    const { id, all, name, start, end } = run
    const removed = !all && S.habits?.[id]?.removed
    const last = [end, target.closed, removed].filter(Boolean).sort()[0]
    if (last < from) continue
    const days = run.days.filter(d => d.date >= from && d.date <= to && d.date <= last && d.date <= today)
    if (!days.length) continue
    const count = days.filter(d => d.done).length
    const missed = days.filter(d => d.missed).length
    const finished = last <= to && (last < today || !!target.closed || !!removed || run.complete)
    result.push({ id, all, name, start, end: last, offset: run.days.indexOf(days[0]), count, missed, days, finished, complete: finished && run.complete && last === end })
  }
  return result.sort((a, b) => b.start.localeCompare(a.start))
}
