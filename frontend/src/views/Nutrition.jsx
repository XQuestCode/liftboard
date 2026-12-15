// xquest addition: the Diet tab. Food with kcal and macros, water, supplements (creatine and the
// rest), daily targets, and the week at a glance. The data is api/nutrition (lib/nutrition.js);
// Claude manages the same log through the MCP tools in mcp/src/nutrition-tools.js.
//
// Built from the app's own parts so it reads as openGym: CardHead on every card (tinted icon
// square, one trailing action), bottom sheets for every form (as Body measurements logs), Check
// for the checklist, the accent for the main ring.
import { useMemo, useState } from 'react'
import { t } from '../lib/i18n.js'
import { todayISO, fmtDate } from '../lib/format.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from '../components/Icon.jsx'
import CardHead from '../components/CardHead.jsx'
import { Drop } from '../components/NutritionHomeCard.jsx'
import { Button, Check, NumberField, Segmented, Switch, TextField } from '../components/ui.jsx'
import { confirmSheet } from '../sheets.jsx'
import {
  MEALS, WHEN, UNITS, WATER_STEPS, useNutrition, changeNutrition, readNutrition, addDays, round, ratio, fmtMl, doseText,
} from '../lib/nutrition.js'
import './nutrition.css'

const toast = m => useUI.getState().toast(m)
const openSheet = render => useUI.getState().openSheet(render)
const MEAL_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' }
const WHEN_LABEL = { any: 'Any time', morning: 'Morning', midday: 'Midday', evening: 'Evening', bedtime: 'Bedtime', 'pre-workout': 'Before training', 'post-workout': 'After training', 'with-meal': 'With a meal' }
// Units offered for a tracked nutrient; any other the AI set is kept and shown too.
const NUTRIENT_UNITS = ['mg', 'mcg', 'g', 'IU', 'ml']
const NUTRIENT_COLOR = 'var(--teal, #2dd4bf)'
const amountText = (v, unit) => `${round(v) || 0} ${unit || ''}`.trim()
/** How a day stands against a nutrient's target: { p (0..1), over } (a limit is over above it). */
function standing(n, total) {
  if (!n.target) return { p: 0, over: false }
  return { p: ratio(total, n.target), over: n.kind === 'limit' && total > n.target }
}
const MACROS = [
  { key: 'protein', label: 'Protein', color: 'var(--red)' },
  { key: 'carbs', label: 'Carbs', color: 'var(--orange)' },
  { key: 'fat', label: 'Fat', color: 'var(--yellow)' },
]

/** Every change goes through here: saved, the page and Home read again, and a word if asked. */
async function save(ops, { reload, done } = {}) {
  try {
    await changeNutrition(ops)
    await Promise.all([reload?.(), readNutrition().catch(() => {})])
    if (done) toast(done)
    return true
  } catch (e) { toast(e?.message || t('That did not save')); return false }
}

function Ring({ value, goal, size = 132 }) {
  const r = (size - 14) / 2, c = 2 * Math.PI * r
  const p = goal ? Math.min(1, (value || 0) / goal) : 0
  const over = goal && value > goal
  return <svg className="nu-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
    <circle cx={size / 2} cy={size / 2} r={r} className="nu-ring-track" />
    <circle cx={size / 2} cy={size / 2} r={r} className="nu-ring-fill" style={{ stroke: over ? 'var(--orange)' : undefined }}
      strokeDasharray={`${c * p} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
  </svg>
}

/* ------------------------------------------------------------------ sheets -- */

function Field({ label, unit, value, onChange, decimal = true }) {
  return <label className="measure-field">
    <span>{label}</span>
    <span className="measure-input"><NumberField nullable decimal={decimal} value={value} onChange={onChange} />{unit && <i>{unit}</i>}</span>
  </label>
}

function FoodSheet({ close, date, food, reload, nutrients = [] }) {
  const [f, setF] = useState(() => ({ meal: 'snack', name: '', amount: '', kcal: null, protein: null, carbs: null, fat: null, ...food, n: { ...(food?.n || {}) } }))
  const set = k => v => setF(x => ({ ...x, [k]: v }))
  const setN = key => v => setF(x => ({ ...x, n: { ...x.n, [key]: v } }))
  const shown = nutrients.filter(n => n.active)
  const main = shown.filter(n => n.group === 'main'), micro = shown.filter(n => n.group !== 'main')
  const ok = f.name.trim().length > 0
  const submit = async () => {
    if (!ok) return
    // Only the nutrients on the form: a new food sends what was filled in, an edit also clears what was emptied.
    const amounts = Object.fromEntries(shown.map(n => [n.key, f.n[n.key] ?? null]).filter(([k, v]) => v != null || (food?.n && k in food.n)))
    const body = { meal: f.meal, name: f.name.trim(), amount: (f.amount || '').trim(), kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, ...(Object.keys(amounts).length ? { nutrients: amounts } : {}) }
    if (await save(food ? { op: 'updateFood', date, id: food.id, ...body } : { op: 'addFood', date, ...body }, { reload, done: food ? t('Saved') : t('Logged') })) close()
  }
  const remove = async () => { if (await save({ op: 'removeEntry', date, id: food.id }, { reload, done: t('Deleted') })) close() }
  return <>
    <h3>{food ? t('Edit food') : t('Log food')}</h3>
    <div className="muted small nu-sheet-sub">{date === todayISO() ? t('Today') : fmtDate(date, true)}</div>
    <Segmented value={f.meal} onChange={set('meal')} options={MEALS.map(m => ({ value: m, label: t(MEAL_LABEL[m]) }))} />
    <div className="nu-sheet-fields">
      <TextField placeholder={t('What did you eat?')} aria-label={t('Food')} value={f.name} onChange={e => set('name')(e.target.value)} maxLength={120} autoFocus={!food} />
      <TextField placeholder={t('Amount, e.g. 200 g or 2 slices')} aria-label={t('Amount')} value={f.amount} onChange={e => set('amount')(e.target.value)} maxLength={40} />
    </div>
    <div className="measure-form">
      <Field label={t('Energy')} unit="kcal" value={f.kcal} onChange={set('kcal')} decimal={false} />
      <Field label={t('Protein')} unit="g" value={f.protein} onChange={set('protein')} />
      <Field label={t('Carbs')} unit="g" value={f.carbs} onChange={set('carbs')} />
      <Field label={t('Fat')} unit="g" value={f.fat} onChange={set('fat')} />
      {main.map(n => <Field key={n.key} label={t(n.name)} unit={n.unit} value={f.n[n.key] ?? null} onChange={setN(n.key)} />)}
    </div>
    {micro.length > 0 && <details className="nu-more" open={micro.some(n => f.n[n.key] != null) || undefined}>
      <summary>{t('Micronutrients')}</summary>
      <div className="measure-form">
        {micro.map(n => <Field key={n.key} label={t(n.name)} unit={n.unit} value={f.n[n.key] ?? null} onChange={setN(n.key)} />)}
      </div>
    </details>}
    <div style={{ height: 16 }} />
    <Button variant="primary" onClick={submit} disabled={!ok}>{food ? t('Save') : t('Log food')}</Button>
    {food && <Button variant="ghost" className="nu-danger-btn" icon="trash" onClick={remove}>{t('Delete')}</Button>}
  </>
}

function SupplementSheet({ close, supplement, reload }) {
  const [s, setS] = useState(() => ({ name: '', dose: null, unit: 'g', when: 'any', daily: true, ...supplement }))
  const set = k => v => setS(x => ({ ...x, [k]: v }))
  const ok = s.name.trim().length > 0
  const submit = async () => {
    if (!ok) return
    const body = { name: s.name.trim(), dose: s.dose, unit: s.unit, when: s.when, daily: !!s.daily }
    if (await save({ op: 'saveSupplement', ...(supplement ? { id: supplement.id } : {}), ...body }, { reload, done: supplement ? t('Saved') : t('Added') })) close()
  }
  const pause = async () => { if (await save({ op: 'saveSupplement', id: supplement.id, active: !supplement.active }, { reload, done: supplement.active ? t('Paused') : t('Resumed') })) close() }
  const remove = () => confirmSheet({
    title: t('Remove {0}?', supplement.name),
    message: t('It leaves your list. The days you took it stay in your log.'),
    confirmText: t('Remove'), danger: true,
    onConfirm: async () => { if (await save({ op: 'removeSupplement', id: supplement.id }, { reload, done: t('Removed') })) close() },
  })
  return <>
    <h3>{supplement ? t('Edit supplement') : t('Add supplement')}</h3>
    <div className="nu-sheet-fields">
      <TextField placeholder={t('Name, e.g. Vitamin D3')} aria-label={t('Name')} value={s.name} onChange={e => set('name')(e.target.value)} maxLength={60} autoFocus={!supplement} />
    </div>
    <div className="measure-form">
      <Field label={t('Dose')} value={s.dose} onChange={set('dose')} />
      <label className="measure-field"><span>{t('Unit')}</span>
        <span className="measure-input"><select className="nu-select" value={s.unit} onChange={e => set('unit')(e.target.value)}>
          {[...new Set([...UNITS, s.unit])].map(u => <option key={u} value={u}>{u}</option>)}
        </select></span>
      </label>
    </div>
    <label className="measure-field nu-when"><span>{t('When')}</span>
      <span className="measure-input"><select className="nu-select" value={s.when} onChange={e => set('when')(e.target.value)}>
        {WHEN.map(w => <option key={w} value={w}>{t(WHEN_LABEL[w])}</option>)}
      </select></span>
    </label>
    <div className="nu-switch-row"><div><div>{t('Daily')}</div><div className="muted small">{t('On the checklist every day')}</div></div>
      <Switch checked={!!s.daily} onChange={set('daily')} aria-label={t('Daily')} /></div>
    <div style={{ height: 16 }} />
    <Button variant="primary" onClick={submit} disabled={!ok}>{supplement ? t('Save') : t('Add supplement')}</Button>
    {supplement && <div className="nu-sheet-row">
      <Button variant="ghost" icon={supplement.active ? 'pause' : 'play'} onClick={pause}>{supplement.active ? t('Pause') : t('Resume')}</Button>
      <Button variant="ghost" className="nu-danger-btn" icon="trash" onClick={remove}>{t('Remove')}</Button>
    </div>}
  </>
}

function TargetsSheet({ close, targets, reload }) {
  const [v, setV] = useState(() => ({ ...targets }))
  const set = k => x => setV(o => ({ ...o, [k]: x }))
  const submit = async () => {
    const pick = k => (v[k] == null ? null : v[k])
    if (await save({ op: 'setTargets', kcal: pick('kcal'), protein: pick('protein'), carbs: pick('carbs'), fat: pick('fat'), waterMl: pick('waterMl') }, { reload, done: t('Targets saved') })) close()
  }
  return <>
    <h3>{t('Daily targets')}</h3>
    <div className="muted small nu-sheet-sub">{t('Leave one empty to not track it. Claude can set these for you too.')}</div>
    <div className="measure-form">
      <Field label={t('Energy')} unit="kcal" value={v.kcal} onChange={set('kcal')} decimal={false} />
      <Field label={t('Water')} unit="ml" value={v.waterMl} onChange={set('waterMl')} decimal={false} />
      <Field label={t('Protein')} unit="g" value={v.protein} onChange={set('protein')} />
      <Field label={t('Carbs')} unit="g" value={v.carbs} onChange={set('carbs')} />
      <Field label={t('Fat')} unit="g" value={v.fat} onChange={set('fat')} />
    </div>
    <div style={{ height: 16 }} />
    <Button variant="primary" onClick={submit}>{t('Save targets')}</Button>
  </>
}

function NutrientSheet({ close, nutrient, reload }) {
  const [n, setN] = useState(() => ({ name: '', unit: 'mg', group: 'micro', target: null, kind: 'goal', ...nutrient }))
  const set = k => v => setN(x => ({ ...x, [k]: v }))
  const ok = n.name.trim().length > 0
  const submit = async () => {
    if (!ok) return
    const body = { name: n.name.trim(), unit: n.unit, group: n.group, target: n.target, kind: n.kind }
    if (await save({ op: 'saveNutrient', ...(nutrient ? { key: nutrient.key } : {}), ...body }, { reload, done: nutrient ? t('Saved') : t('Added') })) close()
  }
  const pause = async () => { if (await save({ op: 'saveNutrient', key: nutrient.key, active: !nutrient.active }, { reload, done: nutrient.active ? t('Paused') : t('Resumed') })) close() }
  const remove = () => confirmSheet({
    title: t('Stop tracking {0}?', t(nutrient.name)),
    message: t('It leaves your list. What you already logged stays.'),
    confirmText: t('Remove'), danger: true,
    onConfirm: async () => { if (await save({ op: 'removeNutrient', key: nutrient.key }, { reload, done: t('Removed') })) close() },
  })
  return <>
    <h3>{nutrient ? t('Edit nutrient') : t('Track a nutrient')}</h3>
    <div className="nu-sheet-fields">
      <TextField placeholder={t('Name, e.g. Fiber or Omega-3')} aria-label={t('Name')} value={n.name} onChange={e => set('name')(e.target.value)} maxLength={40} autoFocus={!nutrient} />
    </div>
    <Segmented value={n.group} onChange={set('group')} options={[{ value: 'main', label: t('Beside calories') }, { value: 'micro', label: t('Micronutrients') }]} />
    <div className="measure-form nu-nutrient-form">
      <Field label={t('Daily target')} unit={n.unit} value={n.target} onChange={set('target')} />
      <label className="measure-field"><span>{t('Unit')}</span>
        <span className="measure-input"><select className="nu-select" value={n.unit} onChange={e => set('unit')(e.target.value)}>
          {[...new Set([...NUTRIENT_UNITS, n.unit])].map(u => <option key={u} value={u}>{u}</option>)}
        </select></span>
      </label>
    </div>
    <Segmented value={n.kind} onChange={set('kind')} options={[{ value: 'goal', label: t('Reach it') }, { value: 'limit', label: t('Stay under it') }]} />
    <div style={{ height: 16 }} />
    <Button variant="primary" onClick={submit} disabled={!ok}>{nutrient ? t('Save') : t('Track it')}</Button>
    {nutrient && <div className="nu-sheet-row">
      <Button variant="ghost" icon={nutrient.active ? 'pause' : 'play'} onClick={pause}>{nutrient.active ? t('Pause') : t('Resume')}</Button>
      <Button variant="ghost" className="nu-danger-btn" icon="trash" onClick={remove}>{t('Remove')}</Button>
    </div>}
  </>
}

/** Everything tracked beyond the macros, to change or take off the list, and a way to add one. */
function NutrientsSheet({ close, nutrients, reload }) {
  const open = nutrient => { close(); openSheet(c => <NutrientSheet close={c} nutrient={nutrient} reload={reload} />) }
  const groups = [['main', t('Beside calories')], ['micro', t('Micronutrients')]]
  return <>
    <h3>{t('What you track')}</h3>
    <div className="muted small nu-sheet-sub">{t('Add, change or remove what you track. Your AI can too.')}</div>
    {groups.map(([g, label]) => {
      const list = nutrients.filter(n => (n.group === 'main') === (g === 'main'))
      return list.length > 0 && <div key={g} className="nu-meal">
        <div className="nu-meal-h"><span>{label}</span></div>
        <div className="nu-list">{list.map(n => <button key={n.key} className="nu-li nu-food" onClick={() => open(n)}>
          <span className="nu-li-t">
            <span className="nu-li-n">{t(n.name)}{!n.active && <span className="muted"> · {t('paused')}</span>}</span>
            <span className="nu-li-s">{n.target ? (n.kind === 'limit' ? t('Under {0}', amountText(n.target, n.unit)) : t('Goal {0}', amountText(n.target, n.unit))) : n.unit}</span>
          </span>
          <Icon name="chevronRight" className="chev" />
        </button>)}</div>
      </div>
    })}
    <div style={{ height: 12 }} />
    <Button variant="primary" icon="plus" onClick={() => open(null)}>{t('Track a nutrient')}</Button>
  </>
}

function WaterSheet({ close, date, reload }) {
  const [ml, setMl] = useState(null)
  const submit = async () => { if (ml > 0 && await save({ op: 'addWater', date, ml }, { reload, done: t('{0} logged', fmtMl(ml)) })) close() }
  return <>
    <h3>{t('Log water')}</h3>
    <div className="measure-form nu-one">
      <Field label={t('Amount')} unit="ml" value={ml} onChange={setMl} decimal={false} />
    </div>
    <div style={{ height: 16 }} />
    <Button variant="primary" onClick={submit} disabled={!(ml > 0)}>{t('Log water')}</Button>
  </>
}

/* -------------------------------------------------------------------- page -- */

export default function Nutrition() {
  const user = useStore(s => s.user)
  const [date, setDate] = useState(todayISO())
  const range = useMemo(() => ({ from: addDays(date, -6), to: date }), [date])
  const { data, error, loading, reload } = useNutrition(range)
  const [busy, setBusy] = useState(false)

  if (!user) return <div className="narrow"><div className="hdr"><div><h1>{t('Diet')}</h1></div></div>
    <div className="card muted">{t('Sign in to your server to keep a diet log.')}</div></div>

  const today = data?.today || todayISO()
  const day = data?.days?.find(d => d.date === date)
  const targets = data?.targets || {}
  const totals = day?.totals || { kcal: 0, protein: 0, carbs: 0, fat: 0, waterMl: 0, foods: 0 }
  const active = (data?.supplements || []).filter(s => s.active)
  const paused = (data?.supplements || []).filter(s => !s.active)
  const daily = active.filter(s => s.daily)
  const taken = sid => (day?.supplements || []).filter(e => e.sid === sid).length
  const doneCount = daily.filter(s => taken(s.id)).length
  const byMeal = MEALS.map(m => ({ meal: m, items: (day?.food || []).filter(f => f.meal === m) })).filter(g => g.items.length)

  const quick = async (op, done) => {
    if (busy) return
    setBusy(true)
    await save(op, { reload, done })
    setBusy(false)
  }
  const toggle = s => taken(s.id)
    ? quick({ op: 'untakeSupplement', date, supplement: s.id })
    : quick({ op: 'takeSupplement', date, supplement: s.id }, t('{0} taken', s.name))
  const sheet = (C, props = {}) => openSheet(close => <C close={close} reload={reload} date={date} {...props} />)
  const kcalLeft = targets.kcal ? Math.round(targets.kcal - totals.kcal) : null
  const nutrients = data?.nutrients || []
  const mainN = nutrients.filter(n => n.active && n.group === 'main')
  const microN = nutrients.filter(n => n.active && n.group !== 'main')
  const nTotal = key => totals.nutrients?.[key] || 0
  const microMet = microN.filter(n => n.target && (n.kind === 'limit' ? nTotal(n.key) <= n.target : nTotal(n.key) >= n.target)).length
  const microTargets = microN.filter(n => n.target).length
  const foodSheet = (props = {}) => sheet(FoodSheet, { nutrients, ...props })

  return <div className="narrow nu">
    <div className="hdr">
      <div><h1>{t('Diet')}</h1><div className="sub">{date === today ? t('Today') : fmtDate(date, true)}</div></div>
      <div className="hdr-actions">
        <button className="iconbtn" onClick={() => setDate(addDays(date, -1))} aria-label={t('Previous day')}><Icon name="chevronLeft" /></button>
        {date !== today
          ? <Button size="sm" variant="tinted" onClick={() => setDate(today)}>{t('Today')}</Button>
          : <button className="iconbtn" disabled aria-label={t('Next day')}><Icon name="chevronRight" /></button>}
        {date !== today && <button className="iconbtn" onClick={() => setDate(addDays(date, 1))} aria-label={t('Next day')}><Icon name="chevronRight" /></button>}
        <button className="iconbtn" onClick={() => data && sheet(TargetsSheet, { targets })} aria-label={t('Daily targets')}><Icon name="target" /></button>
      </div>
    </div>

    {error && <div className="card nu-err"><span>{error}</span><Button size="sm" onClick={reload}>{t('Try again')}</Button></div>}
    {loading && !data && <div className="card nu-skel" aria-busy="true" />}

    {data && <>
      {/* Energy: the ring is the day's one number, the macros beside it. */}
      <div className="card nu-hero">
        <button className="nu-ring-wrap" onClick={() => sheet(TargetsSheet, { targets })} aria-label={t('Daily targets')}>
          <Ring value={totals.kcal} goal={targets.kcal} />
          <span className="nu-ring-c">
            <b key={round(totals.kcal) || 0} className="nu-count">{round(totals.kcal) || 0}</b>
            <span>{targets.kcal ? t('of {0} kcal', round(targets.kcal)) : 'kcal'}</span>
          </span>
        </button>
        <div className="nu-macros">
          {kcalLeft != null && <div className="nu-left"><b>{Math.abs(kcalLeft)}</b> {kcalLeft >= 0 ? t('kcal left') : t('kcal over')}</div>}
          {MACROS.map(m => <div key={m.key} className="nu-macro">
            <div className="nu-macro-t"><span>{t(m.label)}</span><span className="nu-num">{round(totals[m.key]) || 0}{targets[m.key] ? <span className="muted"> / {round(targets[m.key])}</span> : null} g</span></div>
            <div className="pbar"><i style={{ '--p': targets[m.key] ? ratio(totals[m.key], targets[m.key]) : 0, background: m.color }} /></div>
          </div>)}
          {/* What the user tracks beside the calories: caffeine to start with. */}
          {mainN.map(n => { const st = standing(n, nTotal(n.key)); return <div key={n.key} className={'nu-macro' + (st.over ? ' over' : '')}>
            <div className="nu-macro-t"><span>{t(n.name)}</span><span className="nu-num">{round(nTotal(n.key)) || 0}{n.target ? <span className="muted"> / {round(n.target)}</span> : null} {n.unit}</span></div>
            <div className="pbar"><i style={{ '--p': st.p, background: st.over ? 'var(--orange)' : NUTRIENT_COLOR }} /></div>
          </div> })}
        </div>
      </div>

      <div className="card">
        <CardHead glyph={<span className="lrow-i nu-tint-blue" style={{ background: 'var(--blue)' }}><Drop /></span>} eyebrow={t('Water')}
          title={<>{fmtMl(totals.waterMl)}{targets.waterMl ? <span className="nu-of"> / {fmtMl(targets.waterMl)}</span> : null}</>}
          action={<button className="iconbtn" onClick={() => sheet(WaterSheet)} aria-label={t('Log water')}><Icon name="plus" /></button>} />
        <div className="pbar nu-water"><i style={{ '--p': ratio(totals.waterMl, targets.waterMl || 3000), background: 'var(--blue)' }} /></div>
        <div className="nu-chips">
          {WATER_STEPS.map(ml => <button key={ml} className="nu-chip" disabled={busy} onClick={() => quick({ op: 'addWater', date, ml })}><Drop /> {ml} ml</button>)}
        </div>
        {day?.water?.length > 0 && <div className="nu-tags">{day.water.map(w =>
          <button key={w.id} className="nu-tag" onClick={() => quick({ op: 'removeEntry', date, id: w.id })} aria-label={t('Remove {0}', fmtMl(w.ml))}>
            {fmtMl(w.ml)} <span className="nu-tag-x" aria-hidden="true">×</span></button>)}</div>}
      </div>

      <div className="card">
        <CardHead icon="sparkles" tint="var(--purple)" eyebrow={t('Supplements')}
          title={daily.length ? (doneCount === daily.length ? t('All taken') : t('{0} of {1} taken', doneCount, daily.length)) : t('Your stack')}
          action={<button className="iconbtn" onClick={() => sheet(SupplementSheet)} aria-label={t('Add supplement')}><Icon name="plus" /></button>} />
        {!active.length && <div className="muted small nu-empty">{t('Nothing on your list. Add one, or ask Claude to.')}</div>}
        <div className="nu-list">
          {active.map(s => {
            const n = taken(s.id)
            return <div key={s.id} className={'nu-li' + (n ? ' done' : '')}>
              <Check checked={!!n} onChange={() => toggle(s)} label={n ? t('Undo {0}', s.name) : t('Take {0}', s.name)} />
              <button className="nu-li-t" onClick={() => sheet(SupplementSheet, { supplement: s })}>
                <span className="nu-li-n">{s.name}{n > 1 && <span className="nu-x"> ×{n}</span>}</span>
                <span className="nu-li-s">{[doseText(s), t(WHEN_LABEL[s.when] || ''), !s.daily && t('as needed')].filter(Boolean).join(' · ')}</span>
              </button>
              <Icon name="chevronRight" className="chev" />
            </div>
          })}
        </div>
        {paused.length > 0 && <div className="nu-tags">{paused.map(s =>
          <button key={s.id} className="nu-tag" onClick={() => sheet(SupplementSheet, { supplement: s })}>{s.name} · {t('paused')}</button>)}</div>}
      </div>

      <div className="card">
        <CardHead icon="apple" tint="var(--green)" eyebrow={t('Food')}
          title={totals.foods ? t('{0} kcal logged', round(totals.kcal)) : t('Nothing logged yet')}
          action={<Button size="sm" icon="plus" onClick={() => foodSheet()}>{t('Log')}</Button>} />
        {!byMeal.length && <div className="muted small nu-empty">{t('Tap Log, or tell Claude what you ate.')}</div>}
        {byMeal.map(g => <div key={g.meal} className="nu-meal">
          <div className="nu-meal-h"><span>{t(MEAL_LABEL[g.meal])}</span><span className="nu-num">{round(g.items.reduce((n, f) => n + (f.kcal || 0), 0))} kcal</span></div>
          <div className="nu-list">
            {g.items.map(f => <button key={f.id} className="nu-li nu-food" onClick={() => foodSheet({ food: f })}>
              <span className="nu-li-t">
                <span className="nu-li-n">{f.name}</span>
                <span className="nu-li-s">{[f.amount, f.protein != null && 'P ' + round(f.protein), f.carbs != null && 'C ' + round(f.carbs), f.fat != null && 'F ' + round(f.fat),
                  ...mainN.filter(n => f.n?.[n.key] != null).map(n => t(n.name) + ' ' + amountText(f.n[n.key], n.unit))].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="nu-li-v nu-num">{f.kcal != null ? round(f.kcal) : '–'}</span>
            </button>)}
          </div>
        </div>)}
      </div>

      <div className="card nu-micro">
        <CardHead icon="list" tint={NUTRIENT_COLOR} eyebrow={t('Micronutrients')}
          title={microTargets ? t('{0} of {1} on target', microMet, microTargets) : microN.length ? t('{0} tracked', microN.length) : t('Nothing tracked')}
          action={<button className="iconbtn" onClick={() => sheet(NutrientsSheet, { nutrients })} aria-label={t('What you track')}><Icon name="pencil" /></button>} />
        {!microN.length && <div className="muted small nu-empty">{t('Add what you want to follow, or ask your AI to.')}</div>}
        <div className="nu-mn">
          {microN.map(n => { const v = nTotal(n.key), st = standing(n, v); return <button key={n.key} className={'nu-mn-row' + (st.over ? ' over' : '')} onClick={() => sheet(NutrientSheet, { nutrient: n })}>
            <span className="nu-mn-n">{t(n.name)}</span>
            <span className="nu-mn-v nu-num">{v ? round(v) : '–'}{n.target ? <span className="muted"> / {round(n.target)}</span> : null} <span className="muted">{n.unit}</span></span>
            {n.target ? <span className="pbar"><i style={{ '--p': st.p, background: st.over ? 'var(--orange)' : NUTRIENT_COLOR }} /></span> : null}
          </button> })}
        </div>
      </div>

      <div className="card">
        <CardHead icon="chart" tint="var(--indigo)" eyebrow={t('Last 7 days')} title={t('Your week')} />
        <div className="nu-week">
          {[...data.days].reverse().map(d => {
            const k = ratio(d.totals.kcal, targets.kcal || Math.max(...data.days.map(x => x.totals.kcal), 1))
            const sup = daily.length ? daily.filter(s => d.supplements.some(e => e.sid === s.id)).length / daily.length : null
            return <button key={d.date} className={'nu-wd' + (d.date === date ? ' on' : '')} onClick={() => setDate(d.date)}
              aria-label={fmtDate(d.date, true) + ': ' + round(d.totals.kcal) + ' kcal, ' + fmtMl(d.totals.waterMl)}>
              <span className="nu-wbars">
                <span className="nu-wbar"><i style={{ height: Math.round(k * 100) + '%' }} /></span>
                <span className="nu-wbar w"><i style={{ height: Math.round(ratio(d.totals.waterMl, targets.waterMl || 3000) * 100) + '%' }} /></span>
              </span>
              <span className={'nu-dot' + (sup === 1 ? ' full' : sup ? ' part' : '')} />
              <span className="nu-wd-d">{new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
            </button>
          })}
        </div>
        <div className="nu-legend">
          <span><i className="k" />{t('Energy')}</span><span><i className="w" />{t('Water')}</span><span><i className="s" />{t('Supplements')}</span>
        </div>
      </div>

      <p className="nu-foot"><Icon name="sparkles" /> {t('Claude can log and change all of this for you through the openGym connector.')}</p>
    </>}
  </div>
}
