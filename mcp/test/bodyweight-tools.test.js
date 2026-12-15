import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest'
import { logBodyweight, addBodyweight, updateBodyMetrics } from '../src/bodyweight-tools.js'
import { _resetWriteWindow } from '../src/write-tools.js'
import { toolAllowed } from '../src/server.js'

const NOW = new Date('2026-12-08T07:30:00').getTime()

function stub(doc) {
  const s = { doc: structuredClone(doc), rev: 4, puts: [] }
  const json = (status, body) => ({ ok: status < 300, status, json: async () => body })
  const fetchImpl = async (url, opts = {}) => {
    const path = new URL(url).pathname
    if (path === '/api/me') return json(200, { user: { id: 'u1' } })
    if (opts.method === 'PUT') { const b = JSON.parse(opts.body); s.puts.push(b); s.doc = b.state; s.rev++; return json(200, { ok: true, rev: s.rev }) }
    return json(200, { state: s.doc, rev: s.rev })
  }
  return { s, env: { OPENGYM_URL: 'http://127.0.0.1:3000', OPENGYM_TOKEN: 'tok.secret' }, fetchImpl }
}

describe('log_bodyweight (#1736)', () => {
  beforeEach(() => { _resetWriteWindow(); vi.useFakeTimers({ now: NOW, toFake: ['Date'] }) })
  afterEach(() => vi.useRealTimers())

  test('a weigh-in today at the time it was said, beside the day\'s others, over the read revision', async () => {
    const { s, env, fetchImpl } = stub({ unit: 'kg', bodyweight: [{ d: '2026-12-07', w: 78.2, t: NOW - 86400000 }] })
    const r = await logBodyweight.handler({ weight: 78.4, time: '07:10' }, { env, fetchImpl })
    expect(r).toMatchObject({ saved: true, weigh_in: { date: '2026-12-08', time: '07:10', weight: 78.4, unit: 'kg' }, revision: 5 })
    expect(s.puts[0].baseRev).toBe(4)
    const again = await logBodyweight.handler({ weight: 79.1, time: '21:00' }, { env, fetchImpl })
    expect(again.day).toMatchObject({ weight: 78.4, daily_value: 'first', readings: [{ time: '07:10', weight: 78.4 }, { time: '21:00', weight: 79.1 }] })
    expect(s.doc.bodyweight.find(b => b.d === '2026-12-08').ins).toHaveLength(2)
  })

  test('the same time again corrects that weigh-in; no time today is now', async () => {
    const { s, env, fetchImpl } = stub({ unit: 'kg', bodyweight: [] })
    await logBodyweight.handler({ weight: 78.4, time: '07:10' }, { env, fetchImpl })
    const fix = await logBodyweight.handler({ weight: 78.0, time: '07:10' }, { env, fetchImpl })
    expect(fix.weigh_in.corrected).toBe(true)
    expect(s.doc.bodyweight[0].ins).toHaveLength(1)
    expect(s.doc.bodyweight[0].w).toBe(78)
    const now = await logBodyweight.handler({ weight: 78.2 }, { env, fetchImpl })
    expect(now.weigh_in.time).toBe('07:30')
  })

  test('in the profile\'s unit, and an earlier day at its first weigh-in\'s time', () => {
    const S = { unit: 'kg', bodyweight: [{ d: '2026-12-01', w: 80, t: 1, ins: [{ id: 'a', at: '06:45', w: 80, t: 1 }] }] }
    const out = addBodyweight(S, { weight: 176, unit: 'lb', date: '2026-12-01' }, NOW)
    expect(out.reading).toMatchObject({ at: '06:45', w: 79.8 })
    expect(out.corrected).toBe(true)
  })

  test('far off the last weigh-in asks first; a future date, a weight past any person are refused', async () => {
    const { s, env, fetchImpl } = stub({ unit: 'kg', bodyweight: [{ d: '2026-12-07', w: 78, t: 1 }] })
    const far = await logBodyweight.handler({ weight: 7.8 }, { env, fetchImpl })
    expect(far.saved).toBe(false)
    expect(far.problems[0].problem).toMatch(/confirmed: true/)
    expect((await logBodyweight.handler({ weight: 92, confirmed: true }, { env, fetchImpl })).saved).toBe(true)
    expect((await logBodyweight.handler({ weight: 78, date: '2026-12-09' }, { env, fetchImpl })).problems[0].field).toBe('date')
    expect((await logBodyweight.handler({ weight: 900, confirmed: true }, { env, fetchImpl })).problems[0].field).toBe('weight')
    expect(s.puts).toHaveLength(1)
  })

  test('a dry run saves nothing', async () => {
    const { s, env, fetchImpl } = stub({ unit: 'lb', bodyweight: [] })
    const r = await logBodyweight.handler({ weight: 172.4, dry_run: true }, { env, fetchImpl })
    expect(r).toMatchObject({ saved: false, dry_run: true, would_save: { weigh_in: { weight: 172.4, unit: 'lb' } } })
    expect(s.puts).toHaveLength(0)
  })

  test('only a token with Body weight at Change directly gets it', () => {
    expect(toolAllowed('log_bodyweight', { bodyweight: 'apply' })).toBe(true)
    expect(toolAllowed('log_bodyweight', { bodyweight: 'view', workouts: 'apply', plans: 'apply' })).toBe(false)
  })
})

describe('update_body_metrics', () => {
  const date = '2025-05-12'
  const metrics = { bodyFat: 19, muscleMass: 52.3 }
  const reading = { id: 'scale', w: 72.34, at: '06:30', t: 20, src: 'hc', sid: 'source-id', metrics }
  const other = { id: 'manual', w: 73, at: '06:30', t: 25 }
  const doc = { unit: 'kg', bodyweight: [{ d: date, w: 72.34, t: 25, ins: [reading, other] }] }

  test('requires write access and an unambiguous existing reading', async () => {
    expect(toolAllowed('update_body_metrics', { bodyweight: 'view', habits: 'apply' })).toBe(false)
    expect(toolAllowed('update_body_metrics', { bodyweight: 'apply' })).toBe(true)
    const ctx = stub(doc)
    for (const wrong of [{}, { time: '06:30' }, { reading_id: 'missing' }, { reading_id: 'scale', time: '08:00' },
      { date: '2025-05-11' }, { reading_id: 'scale', metrics: {} }, { reading_id: 'scale', metrics: { boneMass: 0 } }]) {
      const result = await updateBodyMetrics.handler({ date, metrics, ...wrong }, ctx)
      expect(result.saved).toBe(false)
    }
    expect(ctx.s.puts).toHaveLength(0)
  })

  test('keeps import identity, precision and other readings, previews clears and reuses the date', async () => {
    const ctx = stub(doc)
    const patch = { date, reading_id: 'scale', metrics: { muscleMass: null, bodyWater: 58 } }
    const preview = await updateBodyMetrics.handler({ ...patch, dry_run: true }, ctx)
    expect(preview.would_save.weigh_in.metrics).toEqual({ bodyFat: 19, bodyWater: 58 })
    expect(ctx.s.doc).toEqual(doc)
    const result = await updateBodyMetrics.handler(patch, ctx)
    expect(result.weigh_in).toEqual(preview.would_save.weigh_in)
    const day = ctx.s.doc.bodyweight[0]
    expect(day.w).toBe(72.34)
    expect(day.ins.find(r => r.id === 'scale')).toMatchObject({ ...reading, t: expect.any(Number), metrics: result.weigh_in.metrics })
    expect(day.ins.find(r => r.id === 'manual')).toEqual(other)
    await updateBodyMetrics.handler({ ...patch, metrics: { bodyWater: null, bodyFat: null } }, ctx)
    expect(ctx.s.doc.bodyweight[0].ins.find(r => r.id === 'scale')).not.toHaveProperty('metrics')
  })

  test('can add metrics to a single legacy weigh-in without creating another', async () => {
    const ctx = stub({ unit: 'lb', bodyweight: [{ d: date, w: 159, t: 12 }] })
    const saved = await updateBodyMetrics.handler({ date, metrics }, ctx)
    expect(saved.weigh_in).toMatchObject({ date, weight: 159, unit: 'lb', metrics })
    expect(ctx.s.doc.bodyweight[0].ins).toHaveLength(1)
  })
})
