import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { fmtDate, fmtDateRange } from '../lib/format.ts'
import { closeChallenge, CHALLENGE_DAYS, habitChallenge, habitsForDay } from '../lib/habits.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'

export default function HabitChallenge({ S, today, starters, compact = false }) {
  const [expanded, setExpanded] = useState(false)
  const update = useStore(s => s.update)
  const run = habitChallenge(S, today, starters)
  const choices = habitsForDay(S, today, starters).rows.filter(r => !r.removed)
  if (!run && (compact || !choices.length)) return null
  const name = run?.all ? t('All habits') : run && (starters[run.id]?.name || S.habits?.[run.id]?.name)
  const title = t('21-day challenge')

  function start(id) {
    update(s => { s.habitChallenge = id ? { id, start: today } : { all: true, start: today } })
    setExpanded(false)
  }
  function stop() {
    const previous = S.habitChallenge
    let key
    update(s => { key = closeChallenge(s, today) })
    setExpanded(false)
    useUI.getState().toast(title + ' · ' + name, {
      action: t('Undo'),
      onAction: () => update(s => {
        if (s.habitChallenge) return
        s.habitChallenge = previous
        s.habitRuns[key] = { void: true, _ts: Date.now() }
      }),
    })
  }

  return <div className="habit-challenge">
    <button className="row" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <Icon name={run?.complete ? 'trophy' : 'target'} />
      <span className="grow">
        <b>{title}</b>
        {run && <span className="muted">{name}{run.finished && ' · ' + (run.complete ? t('Completed') : t('Finished'))}</span>}
      </span>
      {run && <b>{run.count}/{CHALLENGE_DAYS}</b>}
      <Icon name={expanded ? 'chevronUp' : 'chevronDown'} />
    </button>
    {run && <div className="habit-track" aria-hidden="true">
      {run.days.map(d => <i key={d.date} title={fmtDate(d.date, true)}
        className={d.done ? 'done' : d.missed ? 'missed' : d.date === today ? 'current' : ''} />)}
    </div>}
    {expanded && (run ? <div className="row between small">
      <span>{fmtDateRange(run.start, run.end)}</span>
      <Button variant="ghost" size="sm" onClick={stop}>{run.finished ? t('Done') : t('Stop')}</Button>
    </div> : <>
      <p className="small muted">{t('Choose one habit or finish your whole list each day for 21 days.')}</p>
      <button className="row between" onClick={() => start()}>
        <span>{t('All habits')}</span><b>{t('Start')}</b>
      </button>
      {choices.map(r => <button key={r.id} className="row between" onClick={() => start(r.id)}>
        <span>{r.name}</span><b>{t('Start')}</b>
      </button>)}
    </>)}
  </div>
}
