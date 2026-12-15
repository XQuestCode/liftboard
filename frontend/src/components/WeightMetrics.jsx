import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { NumberField } from './ui.jsx'
import Icon from './Icon.jsx'
import { metricFields, validMetric } from '../lib/weight-metrics.js'

export function metricProblem(values) {
  for (const [key, label, unit] of metricFields(t)) {
    const value = values[key]
    if (value == null || validMetric(value, unit)) continue
    if (unit === '%') return t('{0} must be between 0 and 100%.', label)
    return label + ' > 0'
  }
}

export default function WeightMetrics({ values, setValues }) {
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
      {t('Advanced metrics')}{count > 0 && ' · ' + count}
      <Icon name="chevronDown" />
    </summary>
    <p className="small muted">{t('Fill only what you measured today. Empty fields stay empty.')}</p>
    <div className="measure-form">
      {metricFields(t).map(([key, label, unit]) => <label className="measure-field" key={key}>
        <span>{label}</span>
        <span className="measure-input">
          <NumberField nullable value={values[key]} onChange={value => change(key, value)} />
          <i>{unit}</i>
        </span>
      </label>)}
    </div>
  </details>
}
