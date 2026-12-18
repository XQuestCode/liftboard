// xquest: "We've moved". After the server moved to a new domain (api ALT_ORIGINS), the app still
// opens at the old address for anyone whose browser or installed app kept it: the server's
// redirect never comes into play then. /api/config names the new address and the old ones; at an
// old one this says so, once per page load, with a way there. Nothing on any other address.
import { useEffect, useState } from 'react'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'
import './moved.css'

export function movedTarget(cfg, here) {
  const m = cfg?.moved
  if (!m || typeof m.to !== 'string' || !Array.isArray(m.from) || !/^https:\/\/[^/]+$/.test(m.to)) return null
  return m.from.includes(here) && m.to !== here ? m.to : null
}

export default function MovedNotice() {
  const [to, setTo] = useState(null)
  useEffect(() => {
    let gone = false
    fetch('/api/config', { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)).then(cfg => {
      if (!gone) setTo(movedTarget(cfg, window.location.origin))
    }).catch(() => {})
    return () => { gone = true }
  }, [])
  if (!to) return null
  const host = to.replace(/^https:\/\//, '')
  const go = () => { window.location.href = to + '/' + window.location.hash }
  return <div className="moved-veil" role="dialog" aria-modal="true" aria-labelledby="moved-h">
    <div className="moved-card">
      <div className="moved-emoji" aria-hidden="true"><Icon name="sparkles" /></div>
      <h2 id="moved-h">{t('We have moved!')}</h2>
      <p>{t('Liftboard now lives at {0}. Sign in there once; your passkey and everything you logged come along.', host)}</p>
      <p className="moved-sub">{t('Installed it on your phone? Add it to your home screen again from the new address.')}</p>
      <button className="moved-go" onClick={go}>{t('Go to {0}', host)}</button>
      <button className="moved-later" onClick={() => setTo(null)}>{t('Not now')}</button>
    </div>
  </div>
}
