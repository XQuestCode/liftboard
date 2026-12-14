// xquest: Admin → Analytics. Usage of the whole app for its operator (and a pitch): growth,
// activity, retention, what people use, how much the assistants do. Aggregates only: the server
// (api/analytics) never sends a name or a log. Charts are single-series, one hue, with a hover
// readout; the daily series downloads as CSV for a spreadsheet or a deck.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { api } from '../lib/api.js'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import './analytics.css'

const RANGES = [30, 60, 90, 180]
const num = n => (n == null ? '–' : Number(n).toLocaleString('en', { maximumFractionDigits: 1 }))
const short = day => new Date(day + 'T00:00:00Z').toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const ASSISTANT = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini', other: 'Other' }
const PLATFORM = { ios: 'iPhone / iPad', android: 'Android', desktop: 'Computer' }

function Stat({ label, value, note, accent }) {
  return <div className="an-stat"><span>{label}</span><b className={accent ? 'acc' : ''}>{value}</b>{note && <small>{note}</small>}</div>
}

/** Daily columns for one measure, with a readout of the hovered (or tapped) day. */
function Columns({ data, k, label, detail }) {
  const [at, setAt] = useState(null)
  const max = Math.max(1, ...data.map(r => r[k]))
  const total = data.reduce((s, r) => s + r[k], 0)
  const cur = at == null ? null : data[at]
  return <div className="an-chart">
    <div className="an-read" aria-live="polite">
      {cur ? <><b>{num(cur[k])}</b> {label} · {short(cur.day)}{detail && <span> · {detail(cur)}</span>}</>
        : <><b>{num(total)}</b> {label} in {data.length} days</>}
    </div>
    <div className="an-cols" role="img" aria-label={`${label} per day, ${num(total)} in total over ${data.length} days`} onMouseLeave={() => setAt(null)}>
      {data.map((r, i) => <button type="button" key={r.day} className={'an-col' + (i === at ? ' on' : '')}
        onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)} aria-label={`${short(r.day)}: ${r[k]} ${label}`}>
        <i style={{ height: (r[k] / max * 100) + '%' }} />
      </button>)}
    </div>
    <div className="an-axis"><span>{short(data[0].day)}</span><span>max {num(max)}</span><span>{short(data[data.length - 1].day)}</span></div>
  </div>
}

function Bars({ rows }) {
  const max = Math.max(1, ...rows.map(r => r.value))
  return <div className="an-bars">
    {rows.map(r => <div key={r.label} className="an-bar">
      <span className="an-bar-l">{r.label}</span>
      <span className="an-bar-t"><i style={{ width: (r.value / max * 100) + '%' }} /></span>
      <span className="an-bar-v">{r.text ?? num(r.value)}</span>
    </div>)}
  </div>
}

export default function Analytics() {
  const nav = useNavigate()
  const user = useStore(s => s.user)
  const [days, setDays] = useState(60)
  const [r, setR] = useState(null)
  const [err, setErr] = useState(null)
  const load = () => { setErr(null); api('/api/admin/analytics?days=' + days).then(setR).catch(e => setErr(e?.message || 'Could not load')) }
  useEffect(() => { if (user?.admin) load() }, [days, user?.admin])
  if (!user?.admin) return null
  const T = r?.totals
  const growth = T ? (T.prev7 ? Math.round((T.new7 - T.prev7) / T.prev7 * 100) : null) : null

  return <div className="narrow an">
    <div className="hdr">
      <button className="iconbtn" data-back="/admin" onClick={() => nav('/admin')} aria-label="Back"><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, marginInlineStart: 12 }}><h1 style={{ margin: 0 }}>Analytics</h1>
        <div className="sub">{r ? `Whole app · updated ${new Date(r.generated).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}` : err || 'Loading…'}</div></div>
      <button className="iconbtn" onClick={load} aria-label="Refresh"><Icon name="reset" /></button>
    </div>

    <div className="an-tools">
      <div className="an-range" role="group" aria-label="Period">
        {RANGES.map(n => <button key={n} type="button" className={n === days ? 'on' : ''} aria-pressed={n === days} onClick={() => setDays(n)}>{n} days</button>)}
      </div>
      <Button size="sm" icon="download" onClick={() => { location.href = 'api/admin/analytics?format=csv&days=' + days }}>CSV</Button>
    </div>

    {err && <div className="card" role="alert">{err} <Button size="sm" onClick={load}>Try again</Button></div>}
    {r && <>
      <div className="an-hero">
        <Stat label="Users" value={num(T.users)} note={`+${T.new7} this week` + (growth != null ? ` (${growth >= 0 ? '+' : ''}${growth}% vs last)` : '')} accent />
        <Stat label="Weekly active" value={num(T.wau)} note={`${T.users ? Math.round(T.wau / T.users * 100) : 0}% of users`} />
        <Stat label="Monthly active" value={num(T.mau)} note={`DAU/MAU ${T.stickiness}%`} />
        <Stat label="Active today" value={num(T.dau)} />
      </div>

      <section className="card">
        <h2>Active users</h2>
        <p className="adm-lead">People who opened the app, logged something, or had their AI act for them that day.</p>
        <Columns data={r.daily} k="active" label="active" detail={d => `${d.workouts} workouts · ${d.meals} meals · ${d.aiCalls} AI calls`} />
      </section>

      <section className="card">
        <h2>Sign-ups</h2>
        <p className="adm-lead">{num(T.new30)} new profiles in the last 30 days.</p>
        <Columns data={r.daily} k="signups" label="sign-ups" />
      </section>

      <div className="an-hero">
        <Stat label="Workouts logged" value={num(T.workouts)} note={`${num(T.sets)} sets`} />
        <Stat label="Weight moved" value={`${num(T.tonnes)} t`} />
        <Stat label="Meals logged" value={num(T.meals)} note={`${num(T.foodItems)} foods · ${num(T.waterLogs)} water`} />
        <Stat label="Friendships" value={num(T.friendships)} note={`${T.avgFriends} per user · ${T.pending} pending`} />
      </div>

      <section className="card">
        <h2>Workouts per day</h2>
        <Columns data={r.daily} k="workouts" label="workouts" />
      </section>

      <section className="card">
        <h2>What people use</h2>
        <p className="adm-lead">Share of the {num(T.users)} users who have done each at least once.</p>
        <Bars rows={r.adoption.map(a => ({ label: a.label, value: a.pct, text: `${a.pct}% · ${a.users}` }))} />
      </section>

      <section className="card">
        <h2>AI assistants</h2>
        <p className="adm-lead">{num(T.aiConnected)} users have an assistant connected; {num(T.aiUsers30)} used one in the last 30 days, with {num(T.aiCalls30)} requests.</p>
        <Columns data={r.daily} k="aiCalls" label="AI requests" detail={d => `${d.aiUsers} users`} />
        {Object.keys(r.aiBy).length > 0 && <Bars rows={Object.entries(r.aiBy).map(([a, n]) => ({ label: ASSISTANT[a] || a, value: n, text: `${n} connected` }))} />}
      </section>

      <section className="card">
        <h2>Retention</h2>
        <p className="adm-lead">Of each week’s new users, the share still active 1, 2, 3 and 4 weeks later.</p>
        {r.retention.length ? <div className="an-scroll"><table className="an-ret">
          <thead><tr><th>Joined week of</th><th>Users</th><th>W1</th><th>W2</th><th>W3</th><th>W4</th></tr></thead>
          <tbody>{r.retention.map(c => <tr key={c.week}><td>{short(c.week)}</td><td>{c.size}</td>
            {c.weeks.map((p, i) => <td key={i} className="an-cell" style={p == null ? undefined : { '--p': p / 100 }}>{p == null ? '' : p + '%'}</td>)}</tr>)}</tbody>
        </table></div> : <p className="dim small">Shows once people have signed up.</p>}
      </section>

      <section className="card">
        <h2>Devices and installs</h2>
        <p className="adm-lead">{num(T.installed)} users opened Liftboard from their home screen; {num(T.pushUsers)} turned on notifications. App starts in 30 days: {num(T.opens30)}.</p>
        {Object.keys(r.platforms).length ? <Bars rows={Object.entries(r.platforms).map(([p, n]) => ({ label: PLATFORM[p] || p, value: n, text: `${n} users` }))} />
          : <p className="dim small">Counted from the next time people open the app.</p>}
      </section>

      <p className="dim small an-foot">Counts only. No names, workouts or meals leave anyone’s profile for this page. Activity counting started with this version, so opens, installs and AI requests have no earlier history; workouts, meals and sign-ups do.</p>
    </>}
  </div>
}
