import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { fmtDate } from '../lib/format.ts'
import { starterHabits, habitsForDay } from '../lib/habits.js'
import { HabitRows } from './HabitCalendar.jsx'
import { DefaultHabitsButton } from './DefaultHabits.jsx'
import HabitChallenge from './HabitChallenge.jsx'
import Icon from './Icon.jsx'

function ProgressRing({ count, total }) {
  const full = total > 0 && count === total
  return <span className={'habit-ring' + (full ? ' full' : '')} aria-hidden="true">
    {full ? <Icon name="check" /> : <>
      <svg className="habit-arc" viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="14" />
        {count > 0 && <circle cx="16" cy="16" r="14" pathLength="100"
          strokeDasharray={100 * count / total + ' 100'} />}
      </svg>
      {total > 0 && (total < 10 ? count + '/' + total : count)}
    </>}
  </span>
}

// The dates above still open the workout plan. Each ring opens only the habit checklist.
export default function HabitWeek({ S, dates, today, openCalendar }) {
  const [picked, setPicked] = useState(null)
  const starters = starterHabits(t)
  const days = dates.filter(d => d <= today)
  if (!days.length) return null
  const day = picked || days.at(-1)
  const { rows, count } = habitsForDay(S, day, starters)
  const label = day === today ? t('Today') : fmtDate(day, true)
  function toggle(date, total) {
    if (!total) openCalendar(date)
    else setPicked(picked === date ? null : date)
  }
  return <div className="habit-week">
    {dates.length > 1 && <div className="habit-days">
      {dates.map(d => {
        if (d > today) return <span key={d} aria-hidden="true">–</span>
        const progress = habitsForDay(S, d, starters)
        return <button key={d} aria-expanded={picked === d}
          aria-label={t('Habits') + ' · ' + fmtDate(d, true) + ' · ' + progress.count + '/' + progress.rows.length}
          onClick={() => toggle(d, progress.rows.length)}>
          <ProgressRing count={progress.count} total={progress.rows.length} />
        </button>
      })}
    </div>}
    <div className="row between">
      <button className="row grow small habit-toggle" aria-expanded={!!picked}
        onClick={() => toggle(day, rows.length)}>
        <b>{t('Habits')}</b>
        <span className="muted">{label} · {count}/{rows.length}</span>
        <Icon name={picked ? 'chevronUp' : 'chevronDown'} />
      </button>
      <button className="iconbtn" aria-label={t('Calendar') + ' · ' + t('Habits')}
        aria-haspopup="dialog" onClick={() => openCalendar(day)}><Icon name="calendar" /></button>
    </div>
    {picked && <HabitRows rows={rows} selected={picked} />}
    {picked && day === today && <DefaultHabitsButton />}
    {day === today && <HabitChallenge S={S} today={today} starters={starters} compact={!picked} />}
  </div>
}
