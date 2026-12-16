import { addDays } from './recap-period.ts'

// Keep translated labels out of the synced profile until the user supplies a custom name.
export const starterHabits = t => ({
  brush: { name: t('Brush teeth') },
  shower: { name: t('Shower') },
  floss: { name: t('Floss'), optional: true },
  stretch: { name: t('Stretch'), optional: true },
  read: { name: t('Read'), optional: true },
  meditate: { name: t('Meditate'), optional: true },
})

export function defaultHabitOptions(S, today, starters) {
  const active = habitsForDay(S, today, starters).rows.filter(r => !r.removed)
  return Object.entries(starters).map(([id, preset]) => {
    const name = S.habits?.[id]?.name || preset.name
    const enabled = active.some(r => r.id === id)
    const duplicate = !enabled && active.some(r => r.name.toLowerCase() === name.toLowerCase())
    return { id, name, enabled, duplicate }
  })
}

// A gap is excluded from past checklists and report denominators even after re-enabling.
// A completed check on the day of removal still belongs to that day.
export function setDefaultHabits(S, today, starters, changes, now = Date.now()) {
  for (const { id, enabled, duplicate } of defaultHabitOptions(S, today, starters)) {
    const on = changes[id]
    if (typeof on !== 'boolean' || on === enabled || duplicate) continue
    S.habits ??= {}
    const habit = { ...S.habits[id] }
    if (on) {
      if (habit.removed && habit.removed < today) {
        habit.pauses = [...(habit.pauses || []), { from: habit.removed, until: today }]
      }
      if (!habit.removed) habit.start = today
      delete habit.removed
    } else {
      habit.removed = today
    }
    habit._ts = Math.max(now, (habit._ts || 0) + 1)
    S.habits[id] = habit
  }
}

// Stable keys let the starter habits follow the display language without resetting history.
export function habitsForDay(S, day, starters) {
  const habits = { ...starters, ...S.habits }
  const rows = []
  for (const [id, habit] of Object.entries(habits)) {
    const name = habit?.name || starters[id]?.name
    if (typeof name !== 'string' || !habit || habit.optional || habit.start > day) continue
    const done = !!S.habitChecks?.[day + ':' + id]?.done
    if (!done && habit.removed && day >= habit.removed) continue
    if (!done && Array.isArray(habit.pauses) && habit.pauses.some(p => day >= p.from && day < p.until)) continue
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

// Profiles created before custom durations used 21 days for every challenge.
export const MAX_CHALLENGE_DAYS = 365
export const CHALLENGE_DAYS = 21
const validDuration = n => Number.isInteger(n) && n >= 1 && n <= MAX_CHALLENGE_DAYS
const validStart = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && addDays(date, 0) === date

// Both the editor and MCP use the same rules. Return a replacement rather than
// merging fields, so switching to "all" never leaves a stale single-habit id.
export function challengeSetup(S, starters, today, { target, start, duration }) {
  if (!validDuration(duration)) return { error: 'duration' }
  if (!validStart(start) || addDays(start, duration - 1).length !== 10) return { error: 'start' }
  const all = target === 'all'
  const choices = habitsForDay(S, today, starters).rows.filter(r => !r.removed)
  const matching = choices.filter(r => all || r.id === target)
  if (!matching.length) return { error: 'target' }
  const earliest = matching.map(r => S.habits?.[r.id]?.start || '').sort()[0]
  if (earliest && earliest > start) return { error: 'start', earliest }
  return { config: { ...(all ? { all: true } : { id: target }), start, duration } }
}

// Correcting a check or moving the date window recalculates the score from the log.
export function habitChallenge(S, today, starters = starterHabits(key => key), target = S.habitChallenge) {
  const { id, start, all = false, duration = CHALLENGE_DAYS } = target || {}
  if ((!all && !id) || !validStart(start) || !validDuration(duration)) return null
  const days = Array.from({ length: duration }, (_, i) => {
    const date = addDays(start, i)
    // Use each day's checklist, so a new habit doesn't change earlier days.
    const done = date <= today && (all ? habitsForDay(S, date, starters).complete : !!S.habitChecks?.[date + ':' + id]?.done)
    return { date, done, missed: date < today && !done }
  })
  const end = days.at(-1).date
  const count = days.filter(d => d.done).length
  const complete = count === duration
  const name = all ? null : S.habits?.[id]?.name || starters[id]?.name
  return { id, all, name, start, end, duration, days, count, complete, finished: complete || today > end || (!all && !!S.habits?.[id]?.removed) }
}

// Closing a run keeps its dates for reports. Scores still follow corrections to the daily log.
export function closeChallenge(S, today, now = Date.now()) {
  const run = S.habitChallenge
  S.habitChallenge = null
  if (run.start > today) return null
  const key = run.start + ':' + (run.all ? 'all' : run.id) + ':' + now
  S.habitRuns ??= {}
  S.habitRuns[key] = { ...run, closed: today, _ts: now }
  return key
}

// Only count days inside both the report and the challenge. Today is still open.
export function challengesInRange(S, starters, today, from, to) {
  const result = []
  for (const target of [...Object.values(S.habitRuns || {}), S.habitChallenge]) {
    if (!target?.start || target.start > to || target.start > today) continue
    if (target.closed && target.closed < from) continue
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
    result.push({ id, all, name, start, end: last, duration: run.duration, offset: run.days.indexOf(days[0]), count, missed, days, finished, complete: finished && run.complete && last === end })
  }
  return result.sort((a, b) => b.start.localeCompare(a.start))
}
