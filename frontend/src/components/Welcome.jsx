// xquest: Liftboard's first run. Replaces upstream's single "How much app do you want? / Want a
// 1-minute tour?" card for a brand-new profile with three short steps: what the app is for, how
// much of it to show, and how to start training. Each step asks one thing. The 25-stop tour stays
// one link away for people who want it. Shown once (lib/tour.js markOffered), like the card it
// replaces; everything after it is on Home's "Getting started" card (StartHereCard.jsx).
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { markOffered, closeTour, openTour } from '../lib/tour.js'
import { PRESETS, presetOf, applyPreset } from '../lib/modules.js'
import { presetCopy } from '../lib/modules-copy.js'
import { starterPlanSheet } from '../sheets.jsx'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import { skipStep } from './StartHereCard.jsx'
import './welcome.css'

const STEPS = 3

function Dots({ at }) {
  return <div className="wl-dots" aria-label={t('Step {0} of {1}', at + 1, STEPS)}>
    {Array.from({ length: STEPS }, (_, i) => <i key={i} className={i === at ? 'on' : i < at ? 'done' : ''} />)}
  </div>
}

function Row({ icon, tint, title, sub }) {
  return <div className="wl-row">
    <span className="wl-ic" style={{ '--tint': tint }}><Icon name={icon} /></span>
    <span className="wl-rt"><b>{title}</b><span>{sub}</span></span>
  </div>
}

export default function Welcome() {
  const nav = useNavigate()
  const name = useStore(s => s.user?.name) || ''
  const S = useStore(s => s.S)
  const toast = useUI(s => s.toast)
  const [at, setAt] = useState(0)
  const cardRef = useRef(null)
  useEffect(() => { markOffered() }, [])
  useEffect(() => { cardRef.current?.focus() }, [at])
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') closeTour() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  const preset = presetOf(S)
  const pick = id => { if (id !== preset) useStore.getState().update(s => applyPreset(s, id)) }
  const finish = how => {
    closeTour()
    if (how === 'starter') setTimeout(starterPlanSheet, 60)
    else if (how === 'build') nav('/plan')
    else if (how === 'tour') openTour({ kind: 'run', at: null })
    else { skipStep(useStore.getState().user?.id, 'plan'); toast(t('Tap Start whenever you’re at the gym.')) }
  }

  return <div className="tour tour-ask wl">
    <div className="tour-block tour-dim" />
    <div className="wl-card" ref={cardRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="wl-t">
      <div className="wl-top">
        <Dots at={at} />
        <button type="button" className="wl-skip" onClick={() => closeTour()}>{t('Skip')}</button>
      </div>

      {at === 0 && <div className="wl-step" key="0">
        <h2 id="wl-t">{name ? t('Welcome, {0}', name) : t('Welcome to Liftboard')}</h2>
        <p className="wl-lead">{t('Here’s the whole idea in three lines.')}</p>
        <Row icon="dumbbell" tint="var(--acc)" title={t('Log your lifts')} sub={t('Tap Start at the gym and add sets as you go. It remembers last time’s weights.')} />
        <Row icon="apple" tint="var(--green)" title={t('Track what you eat')} sub={t('The Diet tab, or just tell your AI what you had.')} />
        <Row icon="trophy" tint="var(--yellow)" title={t('Lift with friends')} sub={t('Swap a code and race each other up the weekly board.')} />
        <div className="wl-acts"><Button variant="primary" trailingIcon="chevronRight" onClick={() => setAt(1)}>{t('Set me up')}</Button></div>
        <p className="wl-foot">{t('Takes 20 seconds. Everything can change later.')}</p>
      </div>}

      {at === 1 && <div className="wl-step" key="1">
        <h2 id="wl-t">{t('How much should it show?')}</h2>
        <p className="wl-lead">{t('Start small if you like. You can switch more on anytime in Settings → Modules.')}</p>
        <div className="tour-list tour-presets" role="radiogroup" aria-labelledby="wl-t">
          {PRESETS.map(p => <button key={p.id} type="button" role="radio" aria-checked={preset === p.id} className="tour-tut tour-pick" onClick={() => pick(p.id)}>
            <span className="tour-tut-m"><span className="tour-tut-t">{presetCopy()[p.id][0]}</span><span className="tour-tut-s">{presetCopy()[p.id][1]}</span></span>
            <Icon name="check" className="tour-pick-k" aria-hidden="true" />
          </button>)}
        </div>
        <div className="wl-acts two">
          <Button onClick={() => setAt(0)}>{t('Back')}</Button>
          <Button variant="primary" onClick={() => setAt(2)}>{t('Next')}</Button>
        </div>
      </div>}

      {at === 2 && <div className="wl-step" key="2">
        <h2 id="wl-t">{t('How do you want to start?')}</h2>
        <p className="wl-lead">{t('Pick one. There’s no wrong answer.')}</p>
        <div className="tour-list">
          {[
            ['starter', 'clipboard', t('Give me a starter plan'), t('A ready-made week for beginners. Tweak anything later.')],
            ['build', 'calendar', t('I’ll build my own'), t('Choose your training days and exercises.')],
            ['free', 'play', t('Just log as I go'), t('No plan. Tap Start whenever you train.')],
          ].map(([id, icon, tt, ss]) => <button key={id} type="button" className="tour-tut wl-choice" onClick={() => finish(id)}>
            <span className="wl-ic sm"><Icon name={icon} /></span>
            <span className="tour-tut-m"><span className="tour-tut-t">{tt}</span><span className="tour-tut-s">{ss}</span></span>
            <Icon name="chevronRight" />
          </button>)}
        </div>
        <div className="wl-acts two">
          <Button onClick={() => setAt(1)}>{t('Back')}</Button>
          <Button variant="ghost" onClick={() => finish('tour')}>{t('Show me around first')}</Button>
        </div>
      </div>}
    </div>
  </div>
}
