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
export function habitChallenge(S, today, starters = starterHabits(key => key)) {
  const { id, start, all = false } = S.habitChallenge || {}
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
  return { id, all, start, end, days, count, complete, finished: complete || today > end || (!all && !!S.habits?.[id]?.removed) }
}
