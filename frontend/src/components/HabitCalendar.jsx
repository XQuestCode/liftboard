import { useId, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtDate, isoOf, uid, DAYS, weekOrder } from '../lib/format.ts'
import { starterHabits, habitsForDay, checkHabit } from '../lib/habits.js'
import { Button, TextField } from './ui.jsx'
import { DefaultHabitsButton } from './DefaultHabits.jsx'
import HabitChallenge from './HabitChallenge.jsx'
import Icon from './Icon.jsx'

export function HabitRows({ rows, selected, remove }) {
  const update = useStore(s => s.update)
  return <>
    {rows.map(({ id, name, done, removed }) => <div className="row habit-row" key={id}>
      <button className="row grow" role="checkbox" aria-checked={done}
        onClick={() => update(s => checkHabit(s, selected, id, !done))}>
        <span className={'chk' + (done ? ' on' : '')}><Icon name="check" /></span>
        <span>{name}</span>
      </button>
      {remove && !removed && <Button size="sm" variant="ghost" aria-label={t('Remove') + ' ' + name}
        onClick={() => remove(id, name)}>{t('Remove')}</Button>}
    </div>)}
  </>
}

export default function HabitCalendar({ initialDay, year, month, offset, days, weekStart, today, onToday }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const [picked, setPicked] = useState(initialDay || today)
  const [name, setName] = useState('')
  const nameId = useId()
  const [manage, setManage] = useState(false)
  const first = isoOf(new Date(year, month, 1, 12))
  const last = isoOf(new Date(year, month, days, 12))
  const selected = picked >= first && picked <= last ? picked : today <= last ? today : last
  const starters = starterHabits(t)
  const { rows, count } = habitsForDay(S, selected, starters)
  const clean = name.trim()
  const duplicate = habitsForDay(S, today, starters).rows.some(r => r.name.toLowerCase() === clean.toLowerCase())

  function add(e) {
    e.preventDefault()
    if (!clean || duplicate || selected > today) return
    const id = uid()
    update(s => {
      s.habits ??= {}
      s.habits[id] = { name: clean, start: selected, _ts: Date.now() }
    })
    setName('')
    setManage(false)
  }

  function remove(id, label) {
    function setRemoved(removed) {
      update(s => {
        s.habits ??= {}
        s.habits[id] = { ...s.habits[id], removed, _ts: Date.now() }
      })
    }
    setRemoved(today)
    useUI.getState().toast(label + ' · ' + t('Remove'), { action: t('Undo'), onAction: () => setRemoved(null) })
  }

  return <>
    <div className="cal-grid habit-grid">
      {weekOrder(weekStart).map(d => <div key={d} className="cal-h">{t(DAYS[d])}</div>)}
      {Array.from({ length: offset }, (_, i) => <div key={'pad' + i} />)}
      {Array.from({ length: days }, (_, i) => {
        const day = isoOf(new Date(year, month, i + 1, 12))
        const { rows, count } = habitsForDay(S, day, starters)
        const progress = count + '/' + rows.length
        return <button key={day} disabled={day > today} aria-pressed={selected === day}
          aria-label={fmtDate(day, true) + (rows.length && day <= today ? ' · ' + t('Habits') + ' ' + progress : '')}
          className={'cal-d' + (count && count === rows.length ? ' has' : '') + (day === today ? ' today' : '')}
          onClick={() => { setPicked(day); setManage(false) }}>
          {i + 1}<small>{count || (selected === day && rows.length) ? progress : ''}</small>
        </button>
      })}
    </div>
    <HabitChallenge S={S} today={today} starters={starters} />
    <div className="row between habit-head">
      <b>{selected === today ? t('Today') : fmtDate(selected, true)} · {count}/{rows.length}</b>
      {selected !== today
        ? <Button size="sm" variant="ghost" onClick={() => { setPicked(today); onToday() }}>{t('Today')}</Button>
        : rows.length > 0 && <Button size="sm" variant="ghost" onClick={() => setManage(!manage)}>{manage ? t('Done') : t('Manage')}</Button>}
    </div>
    <HabitRows rows={rows} selected={selected} remove={manage && selected === today ? remove : null} />
    <DefaultHabitsButton />
    <form className="habit-add" onSubmit={add}>
      <label className="small muted" htmlFor={nameId}>{t('Add daily habit')}</label>
      <div className="row">
        <TextField id={nameId} maxLength={60} aria-describedby={nameId + '-help'} aria-invalid={duplicate}
          value={name} onChange={e => setName(e.target.value)} />
        <Button type="submit" size="sm" variant="tinted" disabled={!clean || duplicate}>{t('Add')}</Button>
      </div>
      <p id={nameId + '-help'} className="small muted habit-repeat" aria-live="polite">
        {duplicate ? t('“{0}” already exists', clean) : t('Habits repeat daily from the selected date.')}
      </p>
    </form>
  </>
}
