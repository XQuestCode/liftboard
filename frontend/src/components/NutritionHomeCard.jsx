// xquest addition: the Diet card on Home. Today's energy and water, one tap for a glass of water and
// for each daily supplement still due (creatine first), and the way into the Diet tab. Its header is
// the shared CardHead, like every other card on Home.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from './Icon.jsx'
import CardHead from './CardHead.jsx'
import { useNutrition, changeNutrition, readNutrition, ratio, round, fmtMl } from '../lib/nutrition.js'
import '../views/nutrition.css'

/** A drop, drawn like the app's glyphs (currentColor, 24 grid). */
export const Drop = () => <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
  <path d="M12 3.2c3 3.7 6 7.2 6 10.6a6 6 0 0 1-12 0c0-3.4 3-6.9 6-10.6Z" />
</svg>

export default function NutritionHomeCard() {
  const user = useStore(s => s.user)
  const nav = useNavigate()
  const { data } = useNutrition()
  const [busy, setBusy] = useState(false)
  if (!user || !data) return null
  const day = data.days?.[0]
  const targets = data.targets || {}
  const totals = day?.totals || { kcal: 0, protein: 0, waterMl: 0 }
  const due = day?.due || []
  const run = async (op, done) => {
    if (busy) return
    setBusy(true)
    try { await changeNutrition({ date: data.today, ...op }); await readNutrition(); if (done) useUI.getState().toast(done) }
    catch (e) { useUI.getState().toast(e?.message || t('That did not save')) }
    finally { setBusy(false) }
  }
  const hasDaily = (data.supplements || []).some(s => s.active && s.daily)
  return <div className="card tap-host nu-home">
    <CardHead icon="apple" tint="var(--green)" eyebrow={t('Diet')}
      title={targets.kcal ? t('{0} of {1} kcal', round(totals.kcal) || 0, round(targets.kcal)) : t('{0} kcal today', round(totals.kcal) || 0)}
      open={{ onClick: () => nav('/nutrition') }} action={<Icon name="chevronRight" className="chev" />} />
    <div className="nu-home-sum">
      <span>{t('Protein')} <b>{round(totals.protein) || 0}</b>{targets.protein ? ' / ' + round(targets.protein) : ''} g</span>
      <span>{t('Water')} <b>{fmtMl(totals.waterMl)}</b>{targets.waterMl ? ' / ' + fmtMl(targets.waterMl) : ''}</span>
    </div>
    <div className="pbar"><i style={{ '--p': ratio(totals.waterMl, targets.waterMl || 3000), background: 'var(--blue)' }} /></div>
    <div className="nu-home-row">
      <button className="nu-chip" disabled={busy} onClick={() => run({ op: 'addWater', ml: 250 })}><Drop /> 250 ml</button>
      <button className="nu-chip" disabled={busy} onClick={() => run({ op: 'addWater', ml: 500 })}><Drop /> 500 ml</button>
      {due.slice(0, 3).map(s =>
        <button key={s.id} className="nu-chip supp" disabled={busy} onClick={() => run({ op: 'takeSupplement', supplement: s.id }, t('{0} taken', s.name))}>
          <Icon name="check" /> {s.name.replace(/ monohydrate$/i, '')}
        </button>)}
      {hasDaily && !due.length && <span className="nu-chip supp" aria-live="polite"><Icon name="check" /> {t('Supplements done')}</span>}
    </div>
  </div>
}
