// xquest: "Build my week" (lib/split.js). Two taps per day: which days you train, then what each
// day is, in your own order (Pull, Push, Legs is as easy as Push, Pull, Legs). The routines come
// filled with exercises and land on those weekdays; everything stays editable in Plan afterwards.
import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { DAYS, DAYN, weekOrder, weekStartOf } from '../lib/format.ts'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { SPLIT_KINDS, applySplit, buildSplit, defaultKinds } from '../lib/split.js'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import { copyText } from '../lib/clipboard.js'
import './split-builder.css'

export const kindLabel = k => ({
  push: t('Push'), pull: t('Pull'), legs: t('Legs'), upper: t('Upper body'), lower: t('Lower body'), full: t('Full body'), own: t('My own'),
})[k]
const KIND_HINT = {
  push: 'Chest, shoulders, triceps', pull: 'Back, biceps', legs: 'Legs and glutes',
  upper: 'Chest, back, shoulders, arms', lower: 'Legs, glutes, calves', full: 'A bit of everything', own: 'Empty: you pick the exercises',
}

function SplitBuilder({ close, onDone }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const order = weekOrder(weekStartOf(S))
  // Start from Monday, Wednesday, Friday: the most common three-day week.
  const [picked, setPicked] = useState(() => new Set([1, 3, 5]))
  const [kinds, setKinds] = useState({})
  const days = order.filter(d => picked.has(d))
  const kindOf = (d, i) => kinds[d] || defaultKinds(days.length)[i] || 'full'

  const toggle = d => setPicked(p => { const n = new Set(p); if (n.has(d)) n.delete(d); else n.add(d); return n })
  // A day you set by hand keeps its choice; the others follow the suggestion for that many days.
  const setKind = (d, k) => setKinds(m => ({ ...m, [d]: k }))
  const create = () => {
    if (!days.length) return
    const split = buildSplit(days.map((day, i) => ({ day, kind: kindOf(day, i) })), { ownName: day => t('{0} workout', t(DAYN[day])) })
    update(st => { applySplit(st, split) })
    close()
    useUI.getState().toast(t('Your week is ready. Tap a routine to change its exercises.'))
    onDone?.()
  }

  return <>
    <h3>{t('Build my week')}</h3>
    <div className="muted small sb-sub">{t('Pick the days you train, then tap what each day is. The routines come with exercises, and you can change anything later.')}</div>

    <div className="sb-h">{t('1. Which days?')}</div>
    <div className="sb-days" role="group" aria-label={t('Training days')}>
      {order.map(d => <button key={d} type="button" className={'sb-day' + (picked.has(d) ? ' on' : '')} aria-pressed={picked.has(d)} onClick={() => toggle(d)}>{t(DAYS[d])}</button>)}
    </div>

    {days.length > 0 && <>
      <div className="sb-h">{t('2. What do you train each day?')}</div>
      <div className="sb-list">
        {days.map((d, i) => {
          const k = kindOf(d, i)
          return <div key={d} className="sb-row">
            <div className="sb-row-h"><b>{t(DAYN[d])}</b><span className="muted small">{t(KIND_HINT[k])}</span></div>
            <div className="sb-kinds" role="radiogroup" aria-label={t(DAYN[d])}>
              {SPLIT_KINDS.map(x => <button key={x} type="button" role="radio" aria-checked={x === k} className={'chip nocap' + (x === k ? ' on' : '')} onClick={() => setKind(d, x)}>{kindLabel(x)}</button>)}
            </div>
          </div>
        })}
      </div>
      <div className="muted small sb-note">{t('Days you do not pick become rest days. Routines you already have stay in your list.')}</div>
    </>}

    <div style={{ height: 14 }} />
    <Button variant="primary" icon="check" disabled={!days.length} onClick={create}>{days.length ? t('Create my week') : t('Pick at least one day')}</Button>
  </>
}

export const splitBuilderSheet = onDone => useUI.getState().openSheet(close => <SplitBuilder close={close} onDone={onDone} />)

/** The AI's way to the same thing: what to say, ready to copy. */
export const AI_PLAN_PROMPTS = () => [
  t('Make me a pull, push, legs routine on Monday, Wednesday and Friday, 3 to 4 exercises each, 3 sets of 8 to 12.'),
  t('Make me a 4-day upper/lower plan for building muscle, and put it on my week.'),
  t('Swap barbell bench press for dumbbell bench press in my push day.'),
]
export function AskAiCard({ onConnect }) {
  const toast = useUI(s => s.toast)
  const copy = async text => {
    if (await copyText(text)) toast(t('Copied. Paste it into Claude or ChatGPT.'))
  }
  return <div className="sb-ai">
    <div className="sb-ai-h"><Icon name="sparkles" /><b>{t('Or ask your AI')}</b></div>
    <div className="muted small">{t('With Claude or ChatGPT connected, say it in their app and the routine appears here. Tap one to copy it:')}</div>
    {AI_PLAN_PROMPTS().map((p, i) => <button key={i} type="button" className="sb-ai-p" onClick={() => copy(p)}><span>“{p}”</span><Icon name="copy" /></button>)}
    {onConnect && <Button size="sm" variant="tinted" icon="link" onClick={onConnect}>{t('Connect your AI')}</Button>}
  </div>
}
