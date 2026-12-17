import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { fmtNum } from '../lib/format.ts'
import { METRICS, metricOf, metricUnit, toShown, fromShown, cleanMetrics, metricEntries } from '../lib/weight-metrics.js'
import { NumberField } from './ui.jsx'
import Icon from './Icon.jsx'

// A smart scale's other numbers on a weigh-in (lib/weight-metrics.js; first version by
// @xOscarCodes). The sheet keeps them as shown, masses in the profile's unit; `metricsToSave`
// turns them into what the log stores, or a problem to say.

const label = m => (m.raw ? m.label : t(m.label))
const unitText = (m, unit) => { const u = metricUnit(m, unit); return u === 'Level' || u === 'years' ? t(u) : u }
const withUnit = (m, unit, n) => { const u = unitText(m, unit); return fmtNum(n) + (u === '%' ? '%' : u ? ' ' + u : '') }

/** The stored metrics of a reading as the sheet's starting values, in the profile's `unit`. */
export function metricsShown(metrics, unit) {
  const out = {}
  for (const { m, v } of metricEntries(metrics)) out[m.key] = toShown(m, v, unit)
  return out
}

/** { metrics } to store, or { problem } (a sentence) for the first value out of range. */
export function metricsToSave(values, unit) {
  const stored = {}
  for (const m of METRICS) {
    const v = fromShown(m, values?.[m.key], unit)
    if (v != null) stored[m.key] = v
  }
  const { metrics, problem } = cleanMetrics(stored)
  if (!problem) return { metrics }
  const m = metricOf(problem.key)
  const show = n => withUnit(m, unit, toShown(m, n, unit))
  return { problem: t('{0} should be between {1} and {2}.', label(m), show(problem.lo), show(problem.hi)) }
}

/** The line under a weigh-in: "Fat 18.2% · Muscle 56.3 kg · +2 more" (stored metrics). */
export function metricsLine(metrics, unit, max = 2) {
  const all = metricEntries(metrics)
  if (!all.length) return ''
  const parts = all.slice(0, max).map(({ m, v }) => (m.short ? t(m.short) : label(m)) + ' ' +
    (m.kind === 'percent' || m.kind === 'mass' ? withUnit(m, unit, toShown(m, v, unit)) : fmtNum(v)))
  if (all.length > max) parts.push(t('+{0} more', all.length - max))
  return parts.join(' · ')
}

export default function WeightMetrics({ values, setValues, unit }) {
  const count = Object.keys(values).length
  const [open, setOpen] = useState(count > 0)
  function change(key, value) {
    setValues(prev => {
      const next = { ...prev }
      if (value == null) delete next[key]
      else next[key] = value
      return next
    })
  }
  return <details className="bw-metrics" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="row between small">
      <span>{t('Advanced metrics')}{count > 0 && ' · ' + count}</span>
      <Icon name="chevronDown" />
    </summary>
    <p className="small muted">{t('From a smart scale: fill only what it showed. Empty fields stay empty.')}</p>
    <div className="measure-form">
      {METRICS.map(m => <label className="measure-field" key={m.key}>
        <span>{label(m)}</span>
        <span className="measure-input">
          <NumberField nullable decimal={!m.whole} value={values[m.key]} onChange={value => change(m.key, value)} aria-label={label(m)} />
          <i>{unitText(m, unit)}</i>
        </span>
      </label>)}
    </div>
  </details>
}
