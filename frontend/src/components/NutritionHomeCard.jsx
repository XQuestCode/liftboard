// xquest addition: the Diet card on Home. Today's kcal and water, one tap for a glass of water and
// for each daily supplement still due (creatine first), and the way into the Diet tab.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from './Icon.jsx'
import { useNutrition, changeNutrition, readNutrition, ratio, round, fmtMl } from '../lib/nutrition.js'
import '../views/nutrition.css'

export default function NutritionHomeCard() {
  const user = useStore(s => s.user)
  const nav = useNavigate()
  const { data } = useNutrition()
  const [busy, setBusy] = useState(false)
  if (!user || !data) return null
  const day = data.days?.[0]
  const targets = data.targets || {}
  const run = async (op, done) => {
    if (busy) return
    setBusy(true)
    try { await changeNutrition({ date: data.today, ...op }); await readNutrition(); if (done) useUI.getState().toast(done) }
    catch (e) { useUI.getState().toast(e?.message || t('That did not save')) }
    finally { setBusy(false) }
  }
  return <div className="card nu-home">
    <button className="nu-head nu-toggle" onClick={() => nav('/nutrition')}>
      <Icon name="apple" /><h2 style={{ fontSize: 'var(--fs-headline)', fontWeight: 600, margin: 0 }}>{t('Diet')}</h2><Icon name="chevronRight" />
    </button>
    <div className="nu-sum small">
      <span>{round(day?.totals.kcal) || 0}{targets.kcal ? ' / ' + round(targets.kcal) : ''} kcal · P {round(day?.totals.protein) || 0} g</span>
      <span>{fmtMl(day?.totals.waterMl || 0)}{targets.waterMl ? ' / ' + fmtMl(targets.waterMl) : ''}</span>
    </div>
    {targets.waterMl ? <div className="pbar" style={{ marginTop: 6 }}><i style={{ '--p': ratio(day?.totals.waterMl, targets.waterMl), background: 'var(--blue)' }} /></div> : null}
    <div className="nu-row">
      <button className="chip" disabled={busy} onClick={() => run({ op: 'addWater', ml: 250 })}>+250 ml</button>
      <button className="chip" disabled={busy} onClick={() => run({ op: 'addWater', ml: 500 })}>+500 ml</button>
      {(day?.due || []).slice(0, 3).map(s =>
        <button key={s.id} className="chip" disabled={busy} onClick={() => run({ op: 'takeSupplement', supplement: s.id }, t('{0} taken', s.name))}>
          <Icon name="check" /> {s.name.replace(/ monohydrate$/i, '')}
        </button>)}
      {day && !day.due?.length && (data.supplements || []).some(s => s.active && s.daily) && <span className="small muted"><Icon name="check" /> {t('Supplements done')}</span>}
    </div>
  </div>
}
