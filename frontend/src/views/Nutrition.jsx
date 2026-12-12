// xquest addition: the Diet tab. Food with kcal and macros, water, supplements (creatine and the
// rest), daily targets, and the week at a glance. The data is api/nutrition (lib/nutrition.js);
// Claude manages the same log through the MCP tools in mcp/src/nutrition-tools.js.
import { useMemo, useState } from 'react'
import { t } from '../lib/i18n.js'
import { todayISO, fmtDate } from '../lib/format.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from '../components/Icon.jsx'
import { Button, Segmented, TextField } from '../components/ui.jsx'
import { confirmSheet } from '../sheets.jsx'
import {
  MEALS, WHEN, UNITS, WATER_STEPS, useNutrition, changeNutrition, readNutrition, addDays, round, ratio, fmtMl, doseText,
} from '../lib/nutrition.js'
import './nutrition.css'

const toast = m => useUI.getState().toast(m)
const MEAL_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' }
const WHEN_LABEL = { any: 'Any time', morning: 'Morning', midday: 'Midday', evening: 'Evening', bedtime: 'Bedtime', 'pre-workout': 'Before training', 'post-workout': 'After training', 'with-meal': 'With a meal' }
const numOrNull = v => (v === '' || v == null ? null : Number.isFinite(+v) ? +v : null)

function Bar({ label, have, goal, unit, color }) {
  const p = ratio(have, goal)
  return <div className="nu-bar">
    <div className="pbar-t small"><span>{label}</span><span className="pbar-n">{round(have) || 0}{goal ? ` / ${round(goal)}` : ''} {unit}</span></div>
    <div className="pbar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={goal || 0} aria-valuenow={round(have) || 0}>
      <i style={{ '--p': goal ? p : 0, background: color }} />
    </div>
  </div>
}

function FoodForm({ initial, onSave, onCancel }) {
  const [f, setF] = useState(() => ({ meal: 'snack', name: '', amount: '', kcal: '', protein: '', carbs: '', fat: '', ...initial }))
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const ok = f.name.trim().length > 0
  const submit = e => {
    e.preventDefault()
    if (!ok) return
    onSave({ meal: f.meal, name: f.name.trim(), amount: f.amount.trim(), kcal: numOrNull(f.kcal), protein: numOrNull(f.protein), carbs: numOrNull(f.carbs), fat: numOrNull(f.fat) })
  }
  return <form className="nu-form" onSubmit={submit}>
    <Segmented value={f.meal} onChange={meal => setF(x => ({ ...x, meal }))} options={MEALS.map(m => ({ value: m, label: t(MEAL_LABEL[m]) }))} />
    <TextField placeholder={t('Food, e.g. Chicken breast')} value={f.name} onChange={set('name')} autoFocus maxLength={120} />
    <TextField placeholder={t('Amount, e.g. 200 g')} value={f.amount} onChange={set('amount')} maxLength={40} />
    <div className="nu-grid4">
      {[['kcal', t('kcal')], ['protein', t('Protein (g)')], ['carbs', t('Carbs (g)')], ['fat', t('Fat (g)')]].map(([k, ph]) =>
        <TextField key={k} inputMode="decimal" placeholder={ph} aria-label={ph} value={f[k] ?? ''} onChange={set(k)} />)}
    </div>
    <div className="nu-actions">
      {onCancel && <Button onClick={onCancel} type="button">{t('Cancel')}</Button>}
      <Button variant="filled" type="submit" disabled={!ok}>{initial?.id ? t('Save') : t('Add')}</Button>
    </div>
  </form>
}

function SupplementForm({ initial, onSave, onCancel }) {
  const [s, setS] = useState(() => ({ name: '', dose: '', unit: 'g', when: 'any', daily: true, note: '', ...initial, dose: initial?.dose ?? '' }))
  const ok = s.name.trim().length > 0
  return <form className="nu-form" onSubmit={e => { e.preventDefault(); if (ok) onSave({ name: s.name.trim(), dose: numOrNull(s.dose), unit: s.unit, when: s.when, daily: !!s.daily, note: s.note }) }}>
    <TextField placeholder={t('Supplement, e.g. Vitamin D3')} value={s.name} onChange={e => setS(x => ({ ...x, name: e.target.value }))} autoFocus maxLength={60} />
    <div className="nu-grid2">
      <TextField inputMode="decimal" placeholder={t('Dose')} aria-label={t('Dose')} value={s.dose} onChange={e => setS(x => ({ ...x, dose: e.target.value }))} />
      <select className="field" value={s.unit} onChange={e => setS(x => ({ ...x, unit: e.target.value }))} aria-label={t('Unit')}>
        {[...new Set([...UNITS, s.unit])].map(u => <option key={u} value={u}>{u}</option>)}
      </select>
    </div>
    <select className="field" value={s.when} onChange={e => setS(x => ({ ...x, when: e.target.value }))} aria-label={t('When')}>
      {WHEN.map(w => <option key={w} value={w}>{t(WHEN_LABEL[w])}</option>)}
    </select>
    <label className="nu-check"><input type="checkbox" checked={!!s.daily} onChange={e => setS(x => ({ ...x, daily: e.target.checked }))} /> {t('On the daily checklist')}</label>
    <div className="nu-actions">
      <Button onClick={onCancel} type="button">{t('Cancel')}</Button>
      <Button variant="filled" type="submit" disabled={!ok}>{initial?.id ? t('Save') : t('Add')}</Button>
    </div>
  </form>
}

export default function Nutrition() {
  const user = useStore(s => s.user)
  const [date, setDate] = useState(todayISO())
  const range = useMemo(() => ({ from: addDays(date, -6), to: date }), [date])
  const { data, error, loading, reload } = useNutrition(range)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(null)
  const [suppForm, setSuppForm] = useState(null)   // null, 'new' or a supplement
  const [targetsOpen, setTargetsOpen] = useState(false)
  const [waterCustom, setWaterCustom] = useState('')
  const [busy, setBusy] = useState(false)

  if (!user) return <div className="narrow"><div className="hdr"><div><h1>{t('Diet')}</h1></div></div>
    <div className="card muted">{t('Sign in to your server to keep a diet log.')}</div></div>

  const day = data?.days?.find(d => d.date === date)
  const targets = data?.targets || {}
  const today = data?.today || todayISO()

  const run = async (ops, done) => {
    if (busy) return
    setBusy(true)
    try { await changeNutrition(ops); await reload(); if (date === today) readNutrition().catch(() => {}); if (done) toast(done) }
    catch (e) { toast(e?.message || t('That did not save')) }
    finally { setBusy(false) }
  }

  const takenCount = sid => (day?.supplements || []).filter(e => e.sid === sid).length
  const toggleSupp = s => takenCount(s.id)
    ? run({ op: 'untakeSupplement', date, supplement: s.id })
    : run({ op: 'takeSupplement', date, supplement: s.id }, t('{0} taken', s.name))

  const removeSupplement = s => confirmSheet({
    title: t('Remove {0}?', s.name),
    message: t('It leaves your list. The days you took it stay in your log.'),
    confirmText: t('Remove'), danger: true,
    onConfirm: () => { setSuppForm(null); run({ op: 'removeSupplement', id: s.id }, t('Removed')) },
  })

  const byMeal = MEALS.map(m => ({ meal: m, items: (day?.food || []).filter(f => f.meal === m) })).filter(g => g.items.length)
  const active = (data?.supplements || []).filter(s => s.active)
  const paused = (data?.supplements || []).filter(s => !s.active)

  return <div className="narrow nu">
    <div className="hdr">
      <div><h1>{t('Diet')}</h1><div className="sub">{t('Food, water and supplements')}</div></div>
    </div>

    <div className="nu-date card">
      <button className="iconbtn" onClick={() => setDate(addDays(date, -1))} aria-label={t('Previous day')}><Icon name="chevronLeft" /></button>
      <button className="nu-date-t" onClick={() => setDate(today)}>
        <b>{date === today ? t('Today') : fmtDate(date, true)}</b>
        {date !== today && <span className="muted small">{t('Back to today')}</span>}
      </button>
      <button className="iconbtn" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label={t('Next day')}><Icon name="chevronRight" /></button>
    </div>

    {error && <div className="card nu-err">{error} <Button size="sm" onClick={reload}>{t('Try again')}</Button></div>}
    {loading && !data && <div className="card muted">{t('Loading…')}</div>}

    {data && <>
      <div className="card">
        <div className="nu-kcal">
          <div><div className="big">{round(day?.totals.kcal) || 0}</div><div className="muted small">{targets.kcal ? t('of {0} kcal', round(targets.kcal)) : t('kcal')}</div></div>
          {targets.kcal ? <div className="nu-left"><b>{Math.max(0, round(targets.kcal - (day?.totals.kcal || 0)))}</b><span className="muted small">{t('left')}</span></div> : null}
        </div>
        <Bar label={t('Protein')} have={day?.totals.protein} goal={targets.protein} unit="g" color="var(--red)" />
        <Bar label={t('Carbs')} have={day?.totals.carbs} goal={targets.carbs} unit="g" color="var(--orange)" />
        <Bar label={t('Fat')} have={day?.totals.fat} goal={targets.fat} unit="g" color="var(--yellow)" />
      </div>

      <div className="card">
        <div className="nu-head"><Icon name="cloud" /><h2>{t('Water')}</h2><span className="muted small nu-r">{fmtMl(day?.totals.waterMl || 0)}{targets.waterMl ? ' / ' + fmtMl(targets.waterMl) : ''}</span></div>
        <div className="pbar nu-water" role="progressbar" aria-label={t('Water')} aria-valuemin={0} aria-valuemax={targets.waterMl || 0} aria-valuenow={day?.totals.waterMl || 0}>
          <i style={{ '--p': ratio(day?.totals.waterMl, targets.waterMl), background: 'var(--blue)' }} />
        </div>
        <div className="nu-chips">
          {WATER_STEPS.map(ml => <button key={ml} className="chip" disabled={busy} onClick={() => run({ op: 'addWater', date, ml })}>+{ml} ml</button>)}
          <form className="nu-inline" onSubmit={e => { e.preventDefault(); const ml = numOrNull(waterCustom); if (ml > 0) { run({ op: 'addWater', date, ml }); setWaterCustom('') } }}>
            <TextField inputMode="numeric" placeholder="ml" aria-label={t('Water in ml')} value={waterCustom} onChange={e => setWaterCustom(e.target.value)} />
            <Button size="sm" type="submit" disabled={!numOrNull(waterCustom)}>{t('Add')}</Button>
          </form>
        </div>
        {day?.water?.length > 0 && <div className="nu-tags">{day.water.map(w =>
          <button key={w.id} className="nu-tag" onClick={() => run({ op: 'removeEntry', date, id: w.id })} aria-label={t('Remove {0}', fmtMl(w.ml))}>{fmtMl(w.ml)} <Icon name="xmark" /></button>)}</div>}
      </div>

      <div className="card">
        <div className="nu-head"><Icon name="bolt" /><h2>{t('Supplements')}</h2>
          <button className="iconbtn nu-r" onClick={() => setSuppForm('new')} aria-label={t('Add supplement')}><Icon name="plus" /></button></div>
        {suppForm === 'new' && <SupplementForm onCancel={() => setSuppForm(null)} onSave={s => { setSuppForm(null); run({ op: 'saveSupplement', ...s }, t('Added')) }} />}
        {!active.length && suppForm !== 'new' && <div className="muted small">{t('No supplements yet. Add one, or ask Claude to.')}</div>}
        <div className="nu-supps">
          {active.map(s => {
            const taken = takenCount(s.id)
            return suppForm?.id === s.id
              ? <div key={s.id}><SupplementForm initial={s} onCancel={() => setSuppForm(null)} onSave={v => { setSuppForm(null); run({ op: 'saveSupplement', id: s.id, ...v }, t('Saved')) }} />
                <div className="nu-actions"><Button size="sm" onClick={() => { setSuppForm(null); run({ op: 'saveSupplement', id: s.id, active: false }, t('Paused')) }}>{t('Pause')}</Button>
                  <Button size="sm" className="danger" onClick={() => removeSupplement(s)}>{t('Remove')}</Button></div></div>
              : <div key={s.id} className={'nu-supp' + (taken ? ' on' : '')}>
                <button className="nu-tick" onClick={() => toggleSupp(s)} disabled={busy} aria-pressed={!!taken} aria-label={taken ? t('Undo {0}', s.name) : t('Take {0}', s.name)}>{taken ? <Icon name="check" /> : null}</button>
                <div className="nu-supp-t" onClick={() => toggleSupp(s)}>
                  <b>{s.name}</b>
                  <span className="muted small">{[doseText(s), t(WHEN_LABEL[s.when] || ''), !s.daily && t('as needed'), taken > 1 && '×' + taken].filter(Boolean).join(' · ')}</span>
                </div>
                <button className="iconbtn" onClick={() => setSuppForm(s)} aria-label={t('Edit {0}', s.name)}><Icon name="pencil" /></button>
              </div>
          })}
        </div>
        {paused.length > 0 && <div className="nu-tags">{paused.map(s =>
          <button key={s.id} className="nu-tag" onClick={() => run({ op: 'saveSupplement', id: s.id, active: true }, t('Resumed'))}>{s.name} · {t('paused')}</button>)}</div>}
      </div>

      <div className="card">
        <div className="nu-head"><Icon name="apple" /><h2>{t('Food')}</h2>
          {!adding && <button className="iconbtn nu-r" onClick={() => { setAdding(true); setEditing(null) }} aria-label={t('Add food')}><Icon name="plus" /></button>}</div>
        {adding && <FoodForm onCancel={() => setAdding(false)} onSave={f => { setAdding(false); run({ op: 'addFood', date, ...f }, t('Logged')) }} />}
        {!byMeal.length && !adding && <div className="muted small">{t('Nothing logged. Tap + or tell Claude what you ate.')}</div>}
        {byMeal.map(g => <div key={g.meal} className="nu-meal">
          <div className="nu-meal-h small muted">{t(MEAL_LABEL[g.meal])} · {round(g.items.reduce((n, f) => n + (f.kcal || 0), 0))} kcal</div>
          {g.items.map(f => editing === f.id
            ? <FoodForm key={f.id} initial={f} onCancel={() => setEditing(null)} onSave={v => { setEditing(null); run({ op: 'updateFood', date, id: f.id, ...v }, t('Saved')) }} />
            : <div key={f.id} className="nu-food">
              <div className="nu-food-t" onClick={() => { setEditing(f.id); setAdding(false) }}>
                <b>{f.name}</b>{f.amount && <span className="muted small"> {f.amount}</span>}
                <div className="muted small">{[f.kcal != null && round(f.kcal) + ' kcal', f.protein != null && 'P ' + round(f.protein), f.carbs != null && 'C ' + round(f.carbs), f.fat != null && 'F ' + round(f.fat)].filter(Boolean).join(' · ')}</div>
              </div>
              <button className="iconbtn" onClick={() => run({ op: 'removeEntry', date, id: f.id }, t('Deleted'))} aria-label={t('Delete {0}', f.name)}><Icon name="trash" /></button>
            </div>)}
        </div>)}
      </div>

      <div className="card">
        <div className="nu-head"><Icon name="chart" /><h2>{t('Last 7 days')}</h2></div>
        <div className="nu-week">
          {[...data.days].reverse().map(d => {
            const supps = active.filter(s => s.daily)
            const done = supps.filter(s => d.supplements.some(e => e.sid === s.id)).length
            return <button key={d.date} className={'nu-wd' + (d.date === date ? ' on' : '')} onClick={() => setDate(d.date)}>
              <span className="small muted">{new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <b>{round(d.totals.kcal) || '–'}</b>
              <span className="nu-wbar"><i style={{ height: Math.round(ratio(d.totals.waterMl, targets.waterMl || 3000) * 100) + '%' }} /></span>
              <span className="small muted">{supps.length ? `${done}/${supps.length}` : ''}</span>
            </button>
          })}
        </div>
        <div className="muted small nu-legend">{t('kcal on top, water in blue, daily supplements taken below')}</div>
      </div>

      <div className="card">
        <button className="nu-head nu-toggle" onClick={() => setTargetsOpen(o => !o)} aria-expanded={targetsOpen}>
          <Icon name="target" /><h2>{t('Daily targets')}</h2><Icon name={targetsOpen ? 'chevronUp' : 'chevronDown'} />
        </button>
        {targetsOpen && <form className="nu-form" onSubmit={e => {
          e.preventDefault()
          const fd = new FormData(e.currentTarget)
          const v = Object.fromEntries(['kcal', 'protein', 'carbs', 'fat', 'waterMl'].map(k => [k, numOrNull(fd.get(k))]))
          run({ op: 'setTargets', ...v }, t('Targets saved'))
        }}>
          {[['kcal', t('Calories (kcal)')], ['protein', t('Protein (g)')], ['carbs', t('Carbs (g)')], ['fat', t('Fat (g)')], ['waterMl', t('Water (ml)')]].map(([k, label]) =>
            <label key={k} className="nu-target"><span>{label}</span><TextField name={k} inputMode="decimal" defaultValue={targets[k] ?? ''} placeholder={t('none')} /></label>)}
          <div className="nu-actions"><Button variant="filled" type="submit">{t('Save targets')}</Button></div>
        </form>}
      </div>

      <div className="muted small nu-foot">{t('Claude can read and change all of this through the openGym connector: say what you ate, drank or took.')}</div>
    </>}
  </div>
}
