// Keep scale readings in fixed units, independent of changes to the profile weight unit.
export const metricFields = (t = key => key) => [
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

// Shared by the app, the MCP tools and the report. Ignore unrecognised fields in old imports.
export function validMetric(value, unit) {
  return Number.isFinite(value) && (unit === '%' ? value >= 0 && value <= 100 : value > 0)
}

const fields = metricFields()
export function readingMetrics(reading) {
  const metrics = {}
  for (const [key, , unit] of fields) {
    const value = reading?.metrics?.[key]
    if (validMetric(value, unit)) metrics[key] = value
  }
  return Object.keys(metrics).length ? { metrics } : {}
}
