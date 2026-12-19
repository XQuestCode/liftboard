// xquest: the trainer's way in from the main screens: the card on Home, the Clients icon in Home's
// header and the optional Clients tab. One small summary they all share (how many people, how many
// need a look, how many want to connect), fetched at most every two minutes while the app is open.
// Only counts are kept here, never member data: that stays on the dashboard.
import { useEffect, useSyncExternalStore } from 'react'
import { useStore } from '../store/useStore.js'
import { attentionOf, getMembers, getOverview, showsDashboard, trainerRoles } from './trainer-api.js'

const FRESH_MS = 2 * 60 * 1000
let summary = null      // { people, needs, requests } or null until the first answer
let fetchedAt = 0
let inFlight = null
const subs = new Set()
const emit = () => subs.forEach(f => f())

/** Counts from the dashboard's own lists. A paused connection never needs a look. */
export function summarize(members, overview) {
  const list = members?.members || []
  return {
    people: list.length,
    needs: list.filter(m => attentionOf(m) > 0).length,
    requests: (overview?.requests || []).length
  }
}

export function refreshTrainerHome(force = false) {
  if (inFlight || (!force && Date.now() - fetchedAt < FRESH_MS)) return inFlight
  inFlight = Promise.all([getMembers().catch(() => null), getOverview().catch(() => null)])
    .then(([m, o]) => { if (m || o) { summary = summarize(m, o); fetchedAt = Date.now(); emit() } })
    .finally(() => { inFlight = null })
  return inFlight
}

/** Forget the counts (signed out, or the role went away). */
export function resetTrainerHome() { summary = null; fetchedAt = 0; emit() }

/** Whether this session gets the trainer's shortcuts at all: trainer or gym lead, signed in, not the demo. */
export function useIsTrainer() {
  const config = useStore(s => s.config)
  const user = useStore(s => s.user)
  return !!user && showsDashboard(config)
}

/** `{ on, people, needs, requests, attention }`; counts are null until known. `attention`: something waits. */
export function useTrainerHome() {
  const on = useIsTrainer()
  const trains = !!trainerRoles(useStore(s => s.config)).trainer
  const s = useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => summary)
  useEffect(() => {
    if (!on || !trains) return
    refreshTrainerHome()
    const again = () => { if (document.visibilityState === 'visible') refreshTrainerHome() }
    document.addEventListener('visibilitychange', again)
    const iv = setInterval(again, FRESH_MS)
    return () => { document.removeEventListener('visibilitychange', again); clearInterval(iv) }
  }, [on, trains])
  const known = on && trains && s
  return {
    on,
    people: known ? s.people : null,
    needs: known ? s.needs : null,
    requests: known ? s.requests : null,
    attention: !!known && (s.needs > 0 || s.requests > 0)
  }
}

/** The tabs a trainer may swap for Clients, in the bar's order. */
export const CLIENT_TAB_SLOTS = ['friends', 'plan', 'nutrition', 'stats', 'library']
/** Which tab Clients stands in for, or null: the saved choice, only for a trainer. */
export const clientsTabSlot = (S, isTrainer) => (isTrainer && CLIENT_TAB_SLOTS.includes(S?.clientsTab) ? S.clientsTab : null)
