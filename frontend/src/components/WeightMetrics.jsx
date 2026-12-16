import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { NumberField } from './ui.jsx'
import Icon from './Icon.jsx'

// Keep scale readings in fixed units, independent of changes to the profile weight unit.
const fields = () => [
  ['bodyFat', t('Body fat'), '%'],
  ['muscleMass', t('Muscle mass'), 'kg'],
  ['visceralFat', t('Visceral fat'), t('Level')],
  ['subcutaneousFat', t('Subcutaneous fat'), '%'],
  ['skeletalMuscleMass', t('Skeletal muscle mass'), 'kg'],
  ['boneMass', t('Bone mass'), 'kg'],
  ['bodyWater', t('Body water'), '%'],
  ['bodyProtein', t('Body protein'), '%'],
  ['bmi', 'BMI', 'kg/m²'],
  ['bmr', 'BMR', 'kcal/d'],
  ['metabolicAge', t('Metabolic age'), t('years')],
]

export function metricProblem(values) {
  for (const [key, label, unit] of fields()) {
    const value = values[key]
    if (value == null) continue
    if (unit === '%' && !(value >= 0 && value <= 100)) return t('{0} must be between 0 and 100%.', label)
    if (!Number.isFinite(value) || (unit !== '%' && value <= 0)) return label + ' > 0'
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
      {fields().map(([key, label, unit]) => <label className="measure-field" key={key}>
        <span>{label}</span>
        <span className="measure-input">
          <NumberField nullable value={values[key]} onChange={value => change(key, value)} />
          <i>{unit}</i>
        </span>
      </label>)}
    </div>
  </details>
}
