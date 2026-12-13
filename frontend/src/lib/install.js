// xquest: "Install Liftboard" — the website as an app on the home screen (a PWA). Chrome, Edge and
// Samsung Internet fire `beforeinstallprompt` once the page is installable; it has to be caught
// early (main.jsx imports this at start) and kept, because the browser fires it only once per
// load. Safari has no prompt: on an iPhone or iPad the card shows Share → Add to Home Screen.
import { useEffect, useState } from 'react'

let deferred = null
let installed = false
const listeners = new Set()
const ping = () => { for (const l of listeners) l() }

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; ping() })
  window.addEventListener('appinstalled', () => { deferred = null; installed = true; ping() })
}

/** Running as the installed app (home-screen icon), not in a browser tab. */
export const isStandalone = () => typeof window !== 'undefined' && (
  window.matchMedia?.('(display-mode: standalone)').matches ||
  window.matchMedia?.('(display-mode: fullscreen)').matches ||
  window.navigator.standalone === true)

/** 'ios' (Safari's Share menu), 'android', or 'desktop'. An iPad says Macintosh but has touch. */
export function platform(nav = typeof navigator !== 'undefined' ? navigator : {}) {
  const ua = nav.userAgent || ''
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'desktop'
}

/** Shows the browser's own install dialog. → 'accepted' | 'dismissed' | 'unavailable'. */
export async function promptInstall() {
  if (!deferred) return 'unavailable'
  const e = deferred
  deferred = null
  ping()
  try {
    await e.prompt()
    const { outcome } = await e.userChoice
    if (outcome === 'accepted') { installed = true; ping() }
    return outcome
  } catch { return 'unavailable' }
}

/** { canPrompt, installed, platform } kept current. */
export function useInstall() {
  const [, bump] = useState(0)
  useEffect(() => { const l = () => bump(n => n + 1); listeners.add(l); return () => listeners.delete(l) }, [])
  return { canPrompt: !!deferred, installed: installed || isStandalone(), platform: platform() }
}

// A card put away stays away for a while, not for ever.
const HIDE_DAYS = 21
export function hidden(key) {
  try { const at = +localStorage.getItem('xq-hide-' + key) || 0; return Date.now() - at < HIDE_DAYS * 86400000 } catch { return false }
}
export function hide(key) { try { localStorage.setItem('xq-hide-' + key, String(Date.now())) } catch {} }
