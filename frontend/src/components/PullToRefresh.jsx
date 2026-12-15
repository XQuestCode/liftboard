// xquest: pull down at the top of a page to read everything from the server again: workouts and
// the plan (the store's sync), the diet log and friends. Touch only; the page itself never moves,
// a round indicator slides down instead, turns when it is far enough, and spins while it reads.
// Not over a sheet, a text field or a sideways strip, and only when the page is at its top.
import { useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { nutritionChanged } from '../lib/nutrition.js'
import { readFriends } from '../lib/friends.js'
import Icon from './Icon.jsx'
import './pull-to-refresh.css'

export const TRIGGER = 64   // px the indicator travels before a release refreshes
const MAX = 96
const RESIST = 0.5          // the indicator moves half as far as the finger

export function refreshEverything() {
  return Promise.allSettled([useStore.getState().syncNow(), nutritionChanged(), readFriends()])
}

const SKIP = '.sheet, .sheet-host, [role="dialog"], input, textarea, select, [contenteditable="true"], [data-no-ptr], .chips, .hm-wrap'
const atTop = () => (window.scrollY || document.documentElement.scrollTop || 0) <= 0

export default function PullToRefresh({ enabled = true, onRefresh = refreshEverything }) {
  const [pull, setPull] = useState(0)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const doneRef = useRef(onRefresh)
  doneRef.current = onRefresh

  useEffect(() => {
    if (!enabled) return
    let startY = null, startX = 0, dy = 0, active = false
    const reset = () => { startY = null; active = false; dy = 0 }
    const onStart = e => {
      reset()
      if (busyRef.current || e.touches.length !== 1 || !atTop() || useUI.getState().sheets.length) return
      if (e.target?.closest?.(SKIP)) return
      startY = e.touches[0].clientY; startX = e.touches[0].clientX
    }
    const onMove = e => {
      if (startY == null) return
      const y = e.touches[0].clientY - startY
      const x = Math.abs(e.touches[0].clientX - startX)
      if (!active) {
        // Down, more down than sideways, and still at the top: a pull. Anything else is the page's.
        if (y > 8 && y > x * 1.5 && atTop()) active = true
        else { if (y < 0 || x > 12) reset(); return }
      }
      dy = Math.max(0, y)
      setPull(Math.min(MAX, dy * RESIST))
      if (e.cancelable) e.preventDefault()
    }
    const onEnd = () => {
      if (startY == null) return
      const go = active && dy * RESIST >= TRIGGER
      reset(); setPull(0)
      if (!go) return
      busyRef.current = true; setBusy(true)
      Promise.resolve().then(() => doneRef.current()).finally(() => { busyRef.current = false; setBusy(false) })
    }
    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: false })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', onEnd)
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onEnd)
    }
  }, [enabled])

  const shown = busy ? TRIGGER : pull
  return <div className={'ptr' + (busy ? ' busy' : '') + (!busy && pull >= TRIGGER ? ' ready' : '')}
    style={{ '--ptr-y': shown + 'px', opacity: shown ? Math.min(1, shown / TRIGGER) : 0 }}
    role="status" aria-live="polite">
    <span className="ptr-dot">{busy ? <span className="ptr-spin" /> : <Icon name="arrowDown" />}</span>
    {busy && <span className="vh">{t('Refreshing')}</span>}
  </div>
}
