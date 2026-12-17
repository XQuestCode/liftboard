// xquest: Home's "Getting started" card for a new profile. One checklist instead of five cards
// asking for attention at once (the Welcome card, the board, Your AI, Get the app, the streak
// question): the next thing to do is open with its button, the rest are one line each, and each
// can be skipped. While it shows, Home holds back the cards it covers (views/Home.jsx). It goes
// away for good once everything is done or skipped, or on "Hide"; it is remembered per profile on
// this device (localStorage), since it is only a guide and nothing is lost if it shows again.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import { MOBILE } from '../lib/mobile.js'
import { useFriends } from '../lib/friends.js'
import { listTokens } from '../lib/api-tokens.js'
import { connectorsOf } from '../lib/assistants.js'
import { useInstall, promptInstall } from '../lib/install.js'
import { starterPlanSheet } from '../sheets.jsx'
import { startPickerSheet } from './StartSheets.jsx'
import Icon from './Icon.jsx'
import { SETUP_VIDEO, videosShown, openVideo } from '../lib/liftboard-videos.js'
import CardHead from './CardHead.jsx'
import { Button } from './ui.jsx'
import './welcome.css'
import './xquest-cards.css'

const key = uid => 'xq-start-' + uid
function readRec(uid) {
  try { const r = JSON.parse(localStorage.getItem(key(uid)) || '{}'); return { skip: [], ...r } } catch { return { skip: [] } }
}
function writeRec(uid, r) { try { localStorage.setItem(key(uid), JSON.stringify(r)) } catch {} }
const listeners = new Set()
/** Marks step `id` skipped for profile `uid` (the welcome's "Just log as I go" skips the plan). */
export function skipStep(uid, id) {
  const r = readRec(uid || 'local')
  if (!r.skip.includes(id)) writeRec(uid || 'local', { ...r, skip: [...r.skip, id] })
  for (const l of listeners) l()
}

/** The profile's record, kept current across the card and Home. */
function useRec(uid) {
  const [rec, setRec] = useState(() => readRec(uid))
  useEffect(() => { setRec(readRec(uid)); const l = () => setRec(readRec(uid)); listeners.add(l); return () => listeners.delete(l) }, [uid])
  const save = r => { writeRec(uid, r); for (const l of listeners) l() }
  return [rec, save]
}

// Whether an assistant has ever used its connector (shared between renders of this session).
let aiUsed = null
function useAiConnected(on) {
  const [v, setV] = useState(aiUsed)
  useEffect(() => {
    if (!on || aiUsed === true) return
    let live = true
    listTokens().then(d => { aiUsed = connectorsOf(d?.tokens).some(tok => tok.used); if (live) setV(aiUsed) }).catch(() => {})
    return () => { live = false }
  }, [on])
  return v
}

/**
 * The checklist for this profile: { steps, show, rec, save }. `show` decides whether Home swaps
 * its first-run cards for this one, so it is known at once (no wait for the network): a step
 * whose answer is still loading counts as not done.
 */
export function useStartHere() {
  const user = useStore(s => s.user)
  const S = useStore(s => s.S)
  const config = useStore(s => s.config)
  const uid = user?.id || 'local'
  const [rec, save] = useRec(uid)
  const { data: fr } = useFriends()
  const inst = useInstall()
  const aiOn = !!(user && config?.mcp) && !MOBILE
  const ai = useAiConnected(aiOn && !rec.closed)
  useEffect(() => { if (inst.installed && !rec.installed && user) save({ ...rec, installed: true }) }, [inst.installed, rec.installed, user])
  const steps = [
    // First: once it's on the home screen it opens like an app and stays signed in.
    !MOBILE && (inst.platform !== 'desktop' || inst.canPrompt || rec.installed) && { id: 'install', icon: 'phoneScreen', done: !!(inst.installed || rec.installed),
      title: t('Put it on your home screen'), sub: t('Opens like an app and stays signed in.') },
    { id: 'plan', icon: 'calendar', done: !!S?.routines?.length,
      title: t('Choose a plan'), sub: t('A starter plan, or your own week.') },
    { id: 'workout', icon: 'dumbbell', done: !!S?.workouts?.length,
      title: t('Log your first workout'), sub: t('Tap Start, add sets as you go, then Finish.') },
    user && { id: 'friend', icon: 'trophy', done: !!(fr?.friends?.length || fr?.outgoing?.length),
      title: t('Add a friend'), sub: t('Share your code and race up the weekly board.') },
    aiOn && { id: 'ai', icon: 'sparkles', done: ai === true,
      title: t('Connect your AI'), sub: t('Claude, ChatGPT or Gemini can log meals and lifts for you.') },
  ].filter(Boolean).map(s => ({ ...s, skipped: !s.done && rec.skip.includes(s.id) }))
  const open = steps.filter(s => !s.done && !s.skipped)
  const show = !!S && !S.active && !rec.closed && open.length > 0
  return { steps, open, show, rec, save, platform: inst.platform, canPrompt: inst.canPrompt }
}

export default function StartHereCard({ sh }) {
  const nav = useNavigate()
  const [hint, setHint] = useState(false)
  if (!sh.show) return null
  const { steps, open, rec, save } = sh
  const next = open[0]
  const doneN = steps.filter(s => s.done).length
  const skip = id => save({ ...rec, skip: [...rec.skip, id] })
  const go = id => {
    if (id === 'plan') starterPlanSheet()
    else if (id === 'workout') startPickerSheet()
    else if (id === 'friend') nav('/friends')
    else if (id === 'ai') nav('/assistants')
    else if (id === 'install') { if (sh.canPrompt) promptInstall(); else setHint(h => !h) }
  }
  const label = { plan: t('Choose'), workout: t('Start'), friend: t('Add'), ai: t('Connect'), install: sh.canPrompt ? t('Install') : t('How?') }
  return <div className="card sh-card" data-tour="start-here">
    <CardHead icon="flag" tint="var(--acc)" eyebrow={t('Getting started')}
      title={doneN ? t('{0} of {1} done', doneN, steps.length) : t('Five minutes to set up')}
      action={<Button size="sm" variant="ghost" className="dim" onClick={() => save({ ...rec, closed: true })}>{t('Hide')}</Button>} />
    <div className="sh-bar" aria-hidden="true"><i style={{ '--p': doneN / steps.length }} /></div>
    {videosShown() && !doneN && <button type="button" className="xq-video" onClick={() => openVideo(SETUP_VIDEO)}>
      <Icon name="play" /><span>{t('Watch the setup video')}<i>{t('Video on YouTube')}</i></span>
    </button>}
    <ul className="sh-list">
      {steps.map(s => {
        const isNext = s === next
        return <li key={s.id} className={'sh-item' + (s.done ? ' done' : '') + (isNext ? ' next' : '')}>
          <span className="sh-tick" aria-label={s.done ? t('Done') : s.skipped ? t('Skipped') : t('To do')}>{s.done ? <Icon name="check" /> : null}</span>
          <span className="sh-m">
            <span className="sh-t">{s.title}</span>
            {isNext && <span className="sh-s">{s.sub}</span>}
            {isNext && s.id === 'install' && hint && (sh.platform === 'ios' ? <ol className="xq-steps">
              <li><span>{t('Tap')}</span> <span className="xq-key"><Icon name="share" /> {t('Share')}</span> <span>{t('at the bottom of Safari (or the top right in Chrome)')}</span></li>
              <li><span>{t('Scroll down and tap')}</span> <span className="xq-key"><Icon name="plusCircle" /> {t('Add to Home Screen')}</span></li>
              <li>{t('Tap Add. From now on, open Liftboard from the new icon.')}</li>
            </ol> : <ol className="xq-steps">
              <li><span>{t('Tap')}</span> <span className="xq-key"><Icon name="more" /> {t('the menu')}</span> <span>{t('at the top right of Chrome')}</span></li>
              <li><span>{t('Tap')}</span> <span className="xq-key"><Icon name="download" /> {t('Install app')}</span> <span>{t('or Add to Home screen')}</span></li>
              <li>{t('From now on, open Liftboard from the new icon.')}</li>
            </ol>)}
            {s.skipped && <span className="sh-s">{t('Skipped')}</span>}
          </span>
          {isNext && <Button size="sm" variant="primary" className="sh-go" onClick={() => go(s.id)}>{label[s.id]}</Button>}
          {isNext && <button type="button" className="sh-later" onClick={() => skip(s.id)} aria-label={t('Skip {0}', s.title)}><Icon name="xmark" /></button>}
          {!isNext && !s.done && <button type="button" className="sh-later" onClick={() => go(s.id)} aria-label={s.title}><Icon name="chevronRight" /></button>}
        </li>
      })}
    </ul>
  </div>
}
