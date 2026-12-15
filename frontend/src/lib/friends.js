// xquest addition: the app's side of /api/friends (api/friends/). Friends live on the server
// beside the profile (xquest.db), not in the synced document.
import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { todayISO } from './format.js'

export const FRIEND_CATS = ['metrics', 'workouts', 'plans', 'bodyweight', 'measurements']
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) })

const listeners = new Set()
let last = null
const publish = v => { last = v; for (const fn of listeners) fn(v) }

export const readFriends = async () => { const v = await api('/api/friends?today=' + todayISO()); publish(v); return v }
export const viewFriend = (uid, before) => api('/api/friends/view?' + new URLSearchParams({ uid, today: todayISO(), ...(before ? { before } : {}) }))
export const addFriend = code => post('/api/friends/add', { code })
export const answerFriend = (id, accept) => post('/api/friends/answer', { id, accept })
export const removeFriend = uid => post('/api/friends/remove', { uid })
export const shareWithFriend = (uid, levels) => post('/api/friends/share', { uid, levels })
export const newFriendCode = () => post('/api/friends/code')

/** The overview, shared by the Friends page and the Home card. */
export function useFriends() {
  const [data, setData] = useState(last)
  const [error, setError] = useState(null)
  useEffect(() => { listeners.add(setData); return () => listeners.delete(setData) }, [])
  const reload = useCallback(() => readFriends().then(() => setError(null), e => setError(e?.message || 'error')), [])
  useEffect(() => { reload() }, [reload])
  return { data, error, reload }
}

/** The last overview read, without asking the server again (the tab bar's dot, the bell). */
export function useFriendsData() {
  const [data, setData] = useState(last)
  useEffect(() => { listeners.add(setData); setData(last); return () => listeners.delete(setData) }, [])
  return data
}

/** Keeps the overview fresh while the app is open: at start, every few minutes while it is on
 * screen, and whenever it comes back to the front. So a request shows on the bell and the
 * Friends tab without opening Friends first. */
export const FRIENDS_POLL_MS = 3 * 60 * 1000
export function useFriendsPoll(on) {
  useEffect(() => {
    if (!on) return
    const go = () => { if (document.visibilityState !== 'hidden') readFriends().catch(() => {}) }
    go()
    const iv = setInterval(go, FRIENDS_POLL_MS)
    document.addEventListener('visibilitychange', go)
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', go) }
  }, [on])
}

/** "FR-ABCD-EFGH" out of a pasted link, a scanned QR or a code typed with spaces. */
export function codeFrom(text) {
  const s = String(text || '')
  const m = s.match(/add=([^&\s]+)/)
  const raw = (m ? decodeURIComponent(m[1]) : s).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^FR/, '')
  return raw.length === 8 ? `FR-${raw.slice(0, 4)}-${raw.slice(4)}` : null
}

/** Sessions this week, for the board: done, whatever was planned. */
export const weekDone = s => s?.week?.done ?? 0
