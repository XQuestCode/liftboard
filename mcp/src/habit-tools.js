import { z } from 'zod'
import { isoDate } from './tools.js'
import { getState } from './state.js'
import { t } from './i18n.js'
import { writePlan } from './routine-tools.js'
import { todayISO, uid } from '../../frontend/src/lib/format.ts'
import { starterHabits, habitsForDay, checkHabit, habitChallenge, challengesInRange, closeChallenge } from '../../frontend/src/lib/habits.js'
import { habitReport } from '../../frontend/src/lib/habit-report.js'

const starters = starterHabits(key => key)
const habitId = z.string().min(1).max(128).describe('Habit id from get_habits.')
const habitName = z.string().trim().min(1).max(60)
const date = isoDate().optional().describe('Local YYYY-MM-DD. Defaults to today.')
const problem = (field, message) => ({ problems: [{ field, problem: message }] })

function daily(S, day, today) {
  const { rows, count, complete } = habitsForDay(S, day, starters)
  const challenge = habitChallenge(S, today, starters)
  const habits = rows.map(row => ({ ...row, start_date: S.habits?.[row.id]?.start || null }))
  return { date: day, habits, count, complete, challenge }
}

export const getHabits = {
  name: 'get_habits',
  description: 'List the daily checklist with ids and check marks on a date, plus the current 21-day challenge through today.',
  schema: { date },
  handler: p => {
    const S = getState()
    const today = todayISO()
    return S ? daily(S, p.date || today, today) : { error: t('no_state') }
  },
}

export const getHabitReport = {
  name: 'get_habit_report',
  description: 'Calendar week, month or year containing date. Includes daily and per-habit counts, fully completed days and 21-day challenges. Challenge counts cover only days in the period. Future dates are excluded from totals.',
  schema: { period: z.enum(['week', 'month', 'year']), date },
  handler: p => {
    const S = getState()
    if (!S) return { error: t('no_state') }
    const today = todayISO()
    const report = habitReport(S, starters, today, p.date || today, p.period)
    return { ...report, challenges: challengesInRange(S, starters, today, report.from, report.to) }
  },
}

// A fixed date and id survive writePlan's revision retry. Recheck eligibility on each fresh profile.
function write(name, description, schema, apply) {
  return {
    name, description,
    schema: { ...schema, dry_run: z.boolean().optional() },
    handler: (p, { env = process.env, fetchImpl } = {}) => {
      const today = todayISO(), now = Date.now(), id = uid()
      const day = schema.date && p.date || today
      return writePlan({
        env, fetchImpl, dryRun: p.dry_run === true,
        change: S => {
          if (day > today) return problem('date', 'not in the future')
          const rows = habitsForDay(S, day, starters).rows
          return apply(S, p, { day, today, now, rows, id }) || { what: name }
        },
        view: S => daily(S, day, today),
      })
    },
  }
}

export const addHabit = write('add_habit',
  'Add a recurring daily habit starting on date. Add once only. Read get_habits first to avoid duplicates.',
  { name: habitName, date },
  (S, p, { id, day, today, now }) => {
    if (habitsForDay(S, today, starters).rows.some(r => r.name.toLowerCase() === p.name.toLowerCase())) {
      return problem('name', 'already on the daily checklist')
    }
    S.habits ??= {}
    S.habits[id] = { name: p.name, start: day, _ts: now }
  })

export const updateHabit = write('update_habit',
  'Rename an active daily habit or change its start date. The same id keeps its checks and challenge links. The new name appears in past reports too. Changing the start date recalculates eligible days, including all-habit challenges.',
  { id: habitId, name: habitName.optional(), start_date: isoDate().optional().describe('First day on the checklist, YYYY-MM-DD, through today.') },
  (S, p, { today, rows, now }) => {
    if (!rows.some(r => r.id === p.id && !r.removed)) return problem('id', 'choose an active habit from get_habits')
    if (p.name == null && !p.start_date) return problem('name', 'supply a name or start_date')
    if (p.name && rows.some(r => r.id !== p.id && r.name.toLowerCase() === p.name.toLowerCase())) {
      return problem('name', 'already on the daily checklist')
    }
    const next = { ...S.habits?.[p.id] }
    if (p.start_date) {
      if (p.start_date > today) return problem('start_date', 'not in the future')
      const hidesCheck = Object.entries(S.habitChecks || {}).some(([key, check]) =>
        check?.done && key.slice(11) === p.id && key.slice(0, 10) < p.start_date)
      const hidesTarget = [S.habitChallenge, ...Object.values(S.habitRuns || {})].some(run =>
        run?.id === p.id && run.start < p.start_date)
      if (hidesCheck || hidesTarget) return problem('start_date', 'cannot start after a recorded completion or a challenge for this habit')
      next.start = p.start_date
    }
    if (p.name) next.name = p.name
    S.habits ??= {}
    S.habits[p.id] = { ...next, _ts: Math.max(now, (next._ts || 0) + 1) }
  })

export const logHabits = write('log_habits',
  'Set one or more checks on a date. Use done=false to undo a check. Omitted habits stay unchanged. Scores update automatically.',
  { date, checks: z.array(z.strictObject({ id: habitId, done: z.boolean() })).min(1).max(100) },
  (S, p, { day, rows, now }) => {
    const ids = new Set(rows.map(r => r.id))
    for (const { id } of p.checks) {
      if (!ids.delete(id)) return problem('checks', 'unknown or repeated habit on this date, see get_habits')
    }
    for (const { id, done } of p.checks) checkHabit(S, day, id, done, now)
  })

export const removeHabit = write('remove_habit',
  'After confirmation, remove one daily habit from today onward. Keeps earlier records and ends a challenge for that habit.',
  { id: habitId, confirmed: z.literal(true) },
  (S, p, { today, rows, now }) => {
    if (!rows.some(r => r.id === p.id && !r.removed)) return problem('id', 'no active habit with this id')
    S.habits ??= {}
    S.habits[p.id] = { ...S.habits[p.id], removed: today, _ts: now }
  })

export const manageChallenge = write('manage_habit_challenge',
  'Start a 21-day challenge today for one habit id or "all" daily habits. To stop or dismiss the current challenge, confirm with the user and supply its start date and target from get_habits. Keeps history.',
  { action: z.enum(['start', 'stop']), target: habitId, start: isoDate().optional(), confirmed: z.boolean().optional() },
  (S, p, { today, rows, now }) => {
    const run = S.habitChallenge
    if (p.action === 'stop') {
      if (!p.confirmed || !run || run.start !== p.start || (run.all ? 'all' : run.id) !== p.target) {
        return problem('start', 'confirm the current challenge, target and start date before stopping')
      }
      closeChallenge(S, today, now)
      return
    }
    if (run) return problem('action', 'a challenge is already on the calendar, inspect get_habits before closing it')
    if (p.start && p.start !== today) return problem('start', 'new challenges start today')
    const all = p.target === 'all'
    if (!rows.some(r => !r.removed && (all || r.id === p.target))) return problem('target', 'choose an active habit or all')
    S.habitChallenge = all ? { all: true, start: today } : { id: p.target, start: today }
  })

export const HABIT_WRITES = [addHabit, updateHabit, logHabits, removeHabit, manageChallenge]
export const HABIT_TOOLS = [getHabits, getHabitReport, ...HABIT_WRITES]
