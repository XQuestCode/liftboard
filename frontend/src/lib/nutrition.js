// xquest addition: the app's side of /api/nutrition (api/nutrition/). Food, water and supplements
// live on the server beside the profile, not in the synced document, so this talks to the api
// directly and keeps the last answer in memory for the Home card and the Diet tab.
import { useEffect, useState, useCallback } from 'react'
import { api } from './api.js'

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack']
export const WHEN = ['any', 'morning', 'midday', 'evening', 'bedtime', 'pre-workout', 'post-workout', 'with-meal']
export const UNITS = ['g', 'mg', 'mcg', 'ml', 'IU', 'capsule', 'tablet', 'scoop', 'serving']
export const WATER_STEPS = [250, 500, 750]

const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null } catch { return null } }
const listeners = new Set()
let last = null
const publish = v => { last = v; for (const fn of listeners) fn(v) }

export const readNutrition = async ({ from, to } = {}) => {
  const q = new URLSearchParams(Object.entries({ from, to }).filter(([, v]) => v))
  const v = await api('/api/nutrition' + (q.size ? '?' + q : ''))
  publish(v)
  return v
}

/** One op or a list, all or nothing. The profile's time zone rides along, so "today" on the server
 *  (and for Claude) is the user's today. */
export async function changeNutrition(ops) {
  const zone = tz()
  const list = (Array.isArray(ops) ? ops : [ops]).map(o => (zone ? { tz: zone, ...o } : o))
  const out = await api('/api/nutrition', { method: 'POST', body: JSON.stringify({ ops: list }) })
  return out
}

// xquest: told when the log changed somewhere else (the AI, another device: lib/live-events.js) or
// on a pull to refresh. Every open view reads its own days again; Home's card reads the default.
const changeListeners = new Set()
export function nutritionChanged() {
  if (!changeListeners.size) return readNutrition().catch(() => null)
  return Promise.all([...changeListeners].map(fn => fn()))
}

/** The nutrition view for the days `from`..`to`, kept fresh: { data, error, loading, reload }. */
export function useNutrition({ from, to } = {}) {
  const [data, setData] = useState(last)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(!last)
  const reload = useCallback(async () => {
    try { setError(null); const v = await readNutrition({ from, to }); setData(v) }
    catch (e) { setError(e?.message || String(e)) }
    finally { setLoading(false) }
  }, [from, to])
  useEffect(() => { reload() }, [reload])
  useEffect(() => {
    const fn = () => reload()
    changeListeners.add(fn)
    return () => changeListeners.delete(fn)
  }, [reload])
  useEffect(() => {
    const fn = v => { if (!from && !to) setData(v) }
    listeners.add(fn)
    return () => listeners.delete(fn)
  }, [from, to])
  return { data, error, loading, reload }
}

export const round = n => (n == null ? null : Math.round(Number(n) * 10) / 10)
export const ratio = (have, goal) => (goal ? Math.max(0, Math.min(1, (Number(have) || 0) / goal)) : 0)
export const fmtMl = ml => (ml >= 1000 ? round(ml / 1000) + ' L' : Math.round(ml || 0) + ' ml')
export const doseText = s => (s.dose != null ? `${round(s.dose)} ${s.unit || ''}`.trim() : s.unit || '')

export function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}
