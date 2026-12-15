// xquest: "Build my week". Pick the days you train and what each one is (Pull, Push, Legs, Upper,
// Lower, Full body, or your own), in your order, and the routines are made for you with the
// starter plans' exercises (api/coach/core/starter-plans.js) and put on those weekdays. Made for
// people who would never find their way through New routine → add exercise → schedule.
import { uid } from './format.ts'
import { STARTER_PLANS } from '../../../api/coach/core/starter-plans.js'
import { starterEntry } from './starter.js'
import { chooseFixedWeek, scheduleModeOf } from './rotation.js'

export const SPLIT_KINDS = ['push', 'pull', 'legs', 'upper', 'lower', 'full', 'own']
// Which starter routine gives each kind its exercises.
const SOURCE = { push: ['ppl', 'push'], pull: ['ppl', 'pull'], legs: ['ppl', 'legs'], upper: ['upper-lower', 'upper-a'], lower: ['upper-lower', 'lower-a'], full: ['full-body', 'fb-a'] }
// Canonical English like the starter plans: they become ordinary routines, renamed at will.
export const SPLIT_NAMES = { push: 'Push Day', pull: 'Pull Day', legs: 'Leg Day', upper: 'Upper Body', lower: 'Lower Body', full: 'Full Body' }
const GLYPH = { push: 'barbell', pull: 'pullup', legs: 'legs', upper: 'barbell', lower: 'legs', full: 'figureStrength', own: 'figureStrength' }

/** What each day starts as, for n training days; every one can be changed with a tap. */
export function defaultKinds(n) {
  const by = { 1: ['full'], 2: ['upper', 'lower'], 3: ['push', 'pull', 'legs'], 4: ['upper', 'lower', 'upper', 'lower'],
    5: ['push', 'pull', 'legs', 'upper', 'lower'], 6: ['push', 'pull', 'legs', 'push', 'pull', 'legs'], 7: ['push', 'pull', 'legs', 'push', 'pull', 'legs', 'full'] }
  return by[n] || []
}

function exercisesOf(kind) {
  const src = SOURCE[kind]
  if (!src) return []
  const r = STARTER_PLANS[src[0]].routines.find(x => x[0] === src[1])
  return r ? r[3].map(starterEntry) : []
}

/**
 * days: [{ day: 0-6, kind }]. A kind used on two days is one routine trained twice; an "own" day
 * is an empty routine of its own, named by `ownName(day)`. Answers { routines, schedule }.
 */
export function buildSplit(days, { ownName = d => 'My workout ' + d } = {}) {
  const routines = [], schedule = [], byKind = {}
  for (const { day, kind } of days) {
    if (!SPLIT_KINDS.includes(kind)) continue
    let r = kind === 'own' ? null : byKind[kind]
    if (!r) {
      r = { id: uid(), name: kind === 'own' ? ownName(day) : SPLIT_NAMES[kind], emoji: GLYPH[kind], ex: exercisesOf(kind) }
      routines.push(r)
      if (kind !== 'own') byKind[kind] = r
    }
    schedule.push({ day, routineId: r.id })
  }
  return { routines, schedule }
}

/**
 * Writes a split into the state: its routines (one you already have with the same name and the
 * same exercises is reused, not added twice) on its days, and every other day a rest day. Your
 * other routines stay in your list. A rotation gives way to the fixed week this is.
 */
export function applySplit(st, split) {
  const same = (a, b) => a.name === b.name && a.ex.length === b.ex.length && a.ex.every((e, i) => e.id === b.ex[i].id)
  const idOf = {}
  for (const r of split.routines) {
    const have = r.ex.length ? st.routines.find(x => same(x, r)) : null
    if (have) idOf[r.id] = have.id
    else { st.routines.push(r); idOf[r.id] = r.id }
  }
  const on = new Set(split.schedule.map(s => s.day))
  st.week = st.week || {}
  for (let d = 0; d < 7; d++) if (!on.has(d)) delete st.week[d]
  for (const { day, routineId } of split.schedule) st.week[day] = [idOf[routineId]]
  if (scheduleModeOf(st) === 'rotation') chooseFixedWeek(st)
  return idOf
}
