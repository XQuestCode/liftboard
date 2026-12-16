import { useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import { fmtDate, fmtDateRange } from '../lib/format.ts'
import { challengeSetup, closeChallenge, CHALLENGE_DAYS, MAX_CHALLENGE_DAYS, habitChallenge, habitsForDay } from '../lib/habits.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import DateField from './DateField.jsx'
import Icon from './Icon.jsx'
import { Button, Row, SelectRow, Stepper } from './ui.jsx'

function Track({ run, today }) {
  // A long challenge still occupies one line on the Home calendar.
  if (run.duration > 31) return <div className="habit-meter" aria-hidden="true">
    <i style={{ width: 100 * run.count / run.duration + '%' }} />
  </div>
  return <div className="habit-track" aria-hidden="true" style={{ gridTemplateColumns: 'repeat(' + run.duration + ', 1fr)' }}>
    {run.days.map(d => <i key={d.date} title={fmtDate(d.date, true)}
      className={d.done ? 'done' : d.missed ? 'missed' : d.date === today ? 'current' : ''} />)}
  </div>
}

function ChallengeEditor({ S, today, starters, choices, run, save, cancel }) {
  const editor = useRef(null)
  useEffect(() => { editor.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
  const [target, setTarget] = useState(choices.some(r => r.id === run?.id) ? run.id : 'all')
  const [start, setStart] = useState(run?.start || today)
  const [duration, setDuration] = useState(run?.duration ?? CHALLENGE_DAYS)
  const { config, error, earliest } = challengeSetup(S, starters, today, { target, start, duration })
  const preview = config && habitChallenge(S, today, starters, config)
  const min = target === 'all' ? undefined : S.habits?.[target]?.start
  const options = [{ value: 'all', label: t('All habits') }, ...choices.map(r => ({ value: r.id, label: r.name }))]
  return <div className="habit-editor" ref={editor}>
    <SelectRow title={t('Target')} value={target} options={options} onChange={setTarget} />
    <Row title={t('Start date')}>
      <DateField compact label={t('Start date')} value={start} min={min} onChange={setStart} />
    </Row>
    <Row title={t('Duration')}>
      <Stepper ariaLabel={t('Duration')} unit={duration === 1 ? t('Day') : t('days')}
        value={duration} min={1} max={MAX_CHALLENGE_DAYS} decimal={false}
        invalid={error === 'duration'} onChange={setDuration} />
    </Row>
    <div className="habit-preview" aria-live="polite">
      {preview ? <>
        <div className="row between"><b>{t('Progress')} · {preview.count}/{duration}</b>
          <span>{fmtDateRange(start, preview.end)}</span>
        </div>
        <Track run={preview} today={today} />
      </> : <span role="alert">{error === 'duration' ? t('Duration') + ' · 1–' + MAX_CHALLENGE_DAYS + ' ' + t('days')
        : earliest ? t('Start date') + ' ≥ ' + fmtDate(earliest, false, true) : t('Pick a day')}</span>}
    </div>
    <div className="row">
      <Button variant="ghost" size="sm" onClick={cancel}>{t('Cancel')}</Button>
      <Button variant="primary" size="sm" disabled={!preview} onClick={() => save(config)}>{run ? t('Save') : t('Start')}</Button>
    </div>
  </div>
}

export default function HabitChallenge({ S, today, starters, compact = false }) {
  const [expanded, setExpanded] = useState(false)
  const [editing, setEditing] = useState(false)
  const update = useStore(s => s.update)
  const run = habitChallenge(S, today, starters)
  const choices = habitsForDay(S, today, starters).rows.filter(r => !r.removed)
  if (!run && (compact || !choices.length)) return null
  const name = run?.all ? t('All habits') : run?.name
  const title = run && run.duration !== CHALLENGE_DAYS ? t('Habit challenge') : t('21-day challenge')

  function save(config) {
    update(s => { s.habitChallenge = config })
    setEditing(false)
    setExpanded(false)
  }
  function quickStart(target) {
    const { config } = challengeSetup(S, starters, today, { target, start: today, duration: CHALLENGE_DAYS })
    if (config) save(config)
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
        if (key) s.habitRuns[key] = { void: true, _ts: Date.now() }
      }),
    })
  }

  return <div className="habit-challenge">
    <button className="row" aria-expanded={expanded} onClick={() => { setExpanded(!expanded); setEditing(false) }}>
      <Icon name={run?.complete ? 'trophy' : 'target'} />
      <span className="grow">
        <b>{editing ? (run ? t('Edit challenge') : t('Habit challenge')) : title}</b>
        {run && !editing && <span className="muted">{name}{run.finished ? ' · ' + (run.complete ? t('Completed') : t('Finished'))
          : run.start > today ? ' · ' + fmtDate(run.start, false, true) : ''}</span>}
      </span>
      {run && !editing && <b>{run.count}/{run.duration}</b>}
      <Icon name={expanded ? 'chevronUp' : 'chevronDown'} />
    </button>
    {run && !editing && <Track run={run} today={today} />}
    {expanded && (editing ? <ChallengeEditor key={JSON.stringify(S.habitChallenge)} S={S} today={today} starters={starters}
      choices={choices} run={run} save={save} cancel={() => setEditing(false)} /> : run ? <>
      <div className="small muted">{fmtDateRange(run.start, run.end)}</div>
      <div className="row between habit-actions">
        <Button variant="ghost" size="sm" onClick={stop}>{run.finished ? t('Done') : t('Stop')}</Button>
        {choices.length > 0 && <Button variant="tinted" size="sm" icon="pencil" onClick={() => setEditing(true)}>{t('Edit challenge')}</Button>}
      </div>
    </> : <>
      <p className="small muted">{t('Choose one habit or finish your whole list each day for 21 days.')}</p>
      <button className="row between" onClick={() => setEditing(true)}>
        <span>{t('Custom')}</span><Icon name="chevronRight" />
      </button>
      <button className="row between" onClick={() => quickStart('all')}>
        <span>{t('All habits')}</span><b>{t('Start')}</b>
      </button>
      {choices.map(r => <button key={r.id} className="row between" onClick={() => quickStart(r.id)}>
        <span>{r.name}</span><b>{t('Start')}</b>
      </button>)}
    </>)}
  </div>
}
