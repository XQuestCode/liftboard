/* What a smart scale shows besides the weight, kept on the weigh-in it came with (idea and first
   version by @xOscarCodes, PR #8). Every value is optional: only what was measured is saved.

   Stored in fixed units, whatever the profile's: percentages as percent, masses in kg, BMR in kcal
   a day. A switch between kg and lb converts the weights in the log (lib/units.js) and leaves these
   alone; the sheet and the list show masses in the profile's unit and convert on the way in.

   Bounds are what a person can read on a scale: past them is a typo (18 → 180) or another
   profile's reading, and the sheet says so instead of saving it. */

export const LB_PER_KG = 2.2046226218

// kind: 'percent' | 'mass' (kg stored) | plain, with its unit after the number.
export const METRICS = [
  { key: 'bodyFat', label: 'Body fat', short: 'Fat', kind: 'percent', range: [2, 75] },
  { key: 'muscleMass', label: 'Muscle mass', short: 'Muscle', kind: 'mass', range: [10, 200] },
  { key: 'visceralFat', label: 'Visceral fat', short: 'Visceral', unit: 'Level', range: [1, 60] },
  { key: 'subcutaneousFat', label: 'Subcutaneous fat', kind: 'percent', range: [1, 70] },
  { key: 'skeletalMuscleMass', label: 'Skeletal muscle mass', kind: 'mass', range: [5, 120] },
  { key: 'boneMass', label: 'Bone mass', kind: 'mass', range: [0.3, 10] },
  { key: 'bodyWater', label: 'Body water', short: 'Water', kind: 'percent', range: [20, 80] },
  { key: 'bodyProtein', label: 'Body protein', kind: 'percent', range: [5, 40] },
  { key: 'bmi', label: 'BMI', unit: 'kg/m²', range: [10, 80], raw: true },
  { key: 'bmr', label: 'BMR', unit: 'kcal/d', range: [500, 5000], whole: true, raw: true },
  { key: 'metabolicAge', label: 'Metabolic age', unit: 'years', range: [10, 100], whole: true },
]
export const METRIC_KEYS = METRICS.map(m => m.key)
const BY_KEY = new Map(METRICS.map(m => [m.key, m]))
export const metricOf = key => BY_KEY.get(key) || null

const round = (n, whole) => (whole ? Math.round(n) : Math.round(n * 10) / 10)
const massUnit = unit => (unit === 'lb' ? 'lb' : 'kg')

/** The unit a metric is shown in, for a profile in `unit` ('kg' | 'lb'); untranslated. */
export function metricUnit(m, unit) {
  if (m.kind === 'percent') return '%'
  if (m.kind === 'mass') return massUnit(unit)
  return m.unit || ''
}

/** A stored value as shown to a profile in `unit` (masses converted from kg). */
export function toShown(m, v, unit) {
  if (v == null) return v
  return m.kind === 'mass' && unit === 'lb' ? round(v * LB_PER_KG) : v
}

/** A value typed in the profile's `unit` as stored (masses to kg, two decimals so lb → kg → lb holds). */
export function fromShown(m, v, unit) {
  if (v == null || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n)) return NaN
  return m.kind === 'mass' && unit === 'lb' ? Math.round((n / LB_PER_KG) * 100) / 100 : n
}

/**
 * The metrics as saved: only known keys with a number in range, rounded. Returns
 * { metrics, problem }: metrics the values that pass, problem the first one out of range as
 * { key, lo, hi } (bounds in stored units) or null. Unknown keys and empty values are dropped
 * without a problem.
 */
export function cleanMetrics(input) {
  const metrics = {}
  let problem = null
  if (!input || typeof input !== 'object') return { metrics, problem }
  for (const m of METRICS) {
    const raw = input[m.key]
    if (raw == null || raw === '') continue
    const v = Number(raw)
    const [lo, hi] = m.range
    if (!Number.isFinite(v) || v < lo || v > hi) { problem = problem || { key: m.key, lo, hi }; continue }
    metrics[m.key] = m.kind === 'mass' ? Math.round(v * 100) / 100 : round(v, m.whole)
  }
  return { metrics, problem }
}

/** The metrics a reading carries, in the order of METRICS: [{ m, v }] (v stored). */
export function metricEntries(metrics) {
  if (!metrics || typeof metrics !== 'object') return []
  return METRICS.filter(m => Number.isFinite(Number(metrics[m.key])) && metrics[m.key] !== null)
    .map(m => ({ m, v: Number(metrics[m.key]) }))
}

/** A reading's metrics for the assistant (MCP): by key, masses in the profile's `unit`; undefined when none. */
export function metricsOut(metrics, unit) {
  const out = {}
  for (const { m, v } of metricEntries(metrics)) out[m.key] = toShown(m, v, unit)
  return Object.keys(out).length ? out : undefined
}
