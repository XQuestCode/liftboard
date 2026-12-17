import { describe, expect, it } from 'vitest'
import { cleanMetrics, fromShown, toShown, metricOf, metricEntries, metricsOut } from './weight-metrics.js'

describe('scale metrics', () => {
  it('keeps known values in range, rounded, and names the first one out of range', () => {
    const { metrics, problem } = cleanMetrics({ bodyFat: 18.24, bmr: 1712.6, muscleMass: 56.333, nope: 3, bodyWater: 180, boneMass: '' })
    expect(metrics).toEqual({ bodyFat: 18.2, bmr: 1713, muscleMass: 56.33 })
    expect(problem).toEqual({ key: 'bodyWater', lo: 20, hi: 80 })
    expect(cleanMetrics(null)).toEqual({ metrics: {}, problem: null })
  })
  it('stores masses in kg and shows them in lb without drifting', () => {
    const m = metricOf('muscleMass')
    const kg = fromShown(m, 124.1, 'lb')
    expect(kg).toBeCloseTo(56.29, 2)
    expect(toShown(m, kg, 'lb')).toBe(124.1)
    expect(fromShown(metricOf('bodyFat'), 20, 'lb')).toBe(20)
    expect(metricsOut({ muscleMass: 56.29, bodyFat: 20 }, 'lb')).toEqual({ bodyFat: 20, muscleMass: 124.1 })
    expect(metricsOut({}, 'kg')).toBeUndefined()
  })
  it('lists a reading\'s values in a fixed order', () => {
    expect(metricEntries({ bmr: 1700, bodyFat: 20, x: 1 }).map(e => e.m.key)).toEqual(['bodyFat', 'bmr'])
  })
})
