import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { DAYS, MONTHS, MONTHS_LONG, fmtDate, fmtDateRange, todayISO, weekDayOffset, weekOrder, weekStartOf } from '../lib/format.ts'
import { habitReport } from '../lib/habit-report.js'
import { starterHabits } from '../lib/habits.js'
import { addDays } from '../lib/recap-period.ts'
import { BarRow } from './StatBars.jsx'
import { Segmented } from './ui.jsx'
import Icon from './Icon.jsx'

const percent = ({ count, total }) => total ? Math.round(100 * count / total) + '%' : '–'

export default function HabitReport({ S, openDay }) {
  const today = todayISO()
  const [period, setPeriod] = useState('week')
  const [anchor, setAnchor] = useState(null)
  const report = habitReport(S, starterHabits(t), today, anchor || today, period)
  const { from, to, first, rows, days, months, complete, tracked } = report
  const year = from.slice(0, 4)
  const label = period === 'year' ? year : period === 'month'
    ? t(MONTHS_LONG[Number(from.slice(5, 7)) - 1]) + ' ' + year
    : fmtDateRange(from, to)
  const ws = weekStartOf(S)
  const offset = weekDayOffset(new Date(from + 'T12:00:00').getDay(), ws)
  const options = [
    { value: 'week', label: t('Weekly') },
    { value: 'month', label: t('Monthly') },
    { value: 'year', label: t('Yearly') },
  ]

  return <div className="card habit-report">
    <div className="row between">
      <h2>{t('Habit report')}</h2>
      <button className="iconbtn" aria-label={t('Calendar') + ' · ' + t('Habits')}
        onClick={() => openDay(to < today ? to : today)}><Icon name="calendar" /></button>
    </div>
    <Segmented className="seg-range" value={period} options={options}
      onChange={value => { setAnchor(null); setPeriod(value) }} />
    <div className="row between habit-period">
      <button className="iconbtn" disabled={from <= first} aria-label={t('Previous')}
        onClick={() => setAnchor(addDays(from, -1))}><Icon name="chevronLeft" /></button>
      <b aria-live="polite">{label}</b>
      <button className="iconbtn" disabled={to >= today} aria-label={t('Next')}
        onClick={() => setAnchor(addDays(to, 1))}><Icon name="chevronRight" /></button>
    </div>
    {tracked ? <>
      <div className="habit-totals">
        <div><span>{t('Completed')}</span><b>{percent(report)}</b> {report.count}/{report.total}</div>
        <div><span>{t('All habits')}</span><b>{complete}/{tracked}</b> {t('days')}</div>
      </div>
      {period === 'year' ? <div className="habit-months">
        {months.map((month, i) => <button key={i} disabled={!month.total}
          onClick={() => { setAnchor(year + '-' + String(i + 1).padStart(2, '0') + '-01'); setPeriod('month') }}>
          {t(MONTHS[i])}<b>{percent(month)}</b>
        </button>)}
      </div> : <div className="cal-grid habit-grid">
        {weekOrder(ws).map(d => <div key={d} className="cal-h">{t(DAYS[d])}</div>)}
        {Array.from({ length: offset }, (_, i) => <div key={i} />)}
        {days.map(({ date, count, total }) => <button key={date} disabled={date > today}
          aria-label={fmtDate(date, true) + (total ? ' · ' + count + '/' + total : '')}
          className={'cal-d' + (total && count === total ? ' has' : '') + (date === today ? ' today' : '')}
          onClick={() => openDay(date)}>
          {Number(date.slice(-2))}<small>{total ? count + '/' + total : '–'}</small>
        </button>)}
      </div>}
      {rows.map(r => <BarRow key={r.id} label={r.name} value={r.count + '/' + r.total}
        tone="acc" fill={r.count / r.total} />)}
    </> : <div className="small muted empty">{t('No data yet')}</div>}
  </div>
}
