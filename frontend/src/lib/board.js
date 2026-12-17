// xquest addition: the app's side of /api/board (api/board/routes.js), the global leaderboard.
// Opt-in on the server; nothing about it lives in the synced document.
import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { todayISO } from './format.js'

export const BOARD_KINDS = ['week', 'streak', 'strength']
export const readBoard = () => api('/api/board?today=' + todayISO())
export const joinBoard = on => api('/api/board/join', { method: 'POST', body: JSON.stringify({ on: !!on }) })

/** A board number as it reads in a row: 4, "6 wk", "5.25×". */
export function boardValue(kind, v) {
  if (v == null) return ''
  if (kind === 'strength') return (Math.round(v * 100) / 100).toFixed(2) + '×'
  return String(v)
}

export function useBoard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const reload = useCallback(() => readBoard().then(v => { setData(v); setError(null) }, e => setError(e?.message || 'error')), [])
  useEffect(() => { reload() }, [reload])
  return { data, error, reload }
}
