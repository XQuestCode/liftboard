// xquest: Build my week (lib/split.js): your days, your order, routines with exercises.
import { describe, expect, it } from 'vitest'
import { applySplit, buildSplit, defaultKinds } from './split.js'

const names = (st, d) => [].concat(st.week[d] || []).map(id => st.routines.find(r => r.id === id)?.name)

describe('Build my week', () => {
  it('suggests a split for the number of days', () => {
    expect(defaultKinds(3)).toEqual(['push', 'pull', 'legs'])
    expect(defaultKinds(2)).toEqual(['upper', 'lower'])
    expect(defaultKinds(0)).toEqual([])
  })

  it('keeps your order: Pull on Monday, Push on Wednesday, Legs on Friday', () => {
    const st = { routines: [], week: {} }
    applySplit(st, buildSplit([{ day: 1, kind: 'pull' }, { day: 3, kind: 'push' }, { day: 5, kind: 'legs' }]))
    expect([names(st, 1), names(st, 3), names(st, 5)]).toEqual([['Pull Day'], ['Push Day'], ['Leg Day']])
    for (const r of st.routines) expect(r.ex.length).toBeGreaterThan(3)
  })

  it('trains one routine twice when a kind repeats, and gives each "own" day an empty routine', () => {
    const split = buildSplit([{ day: 1, kind: 'push' }, { day: 2, kind: 'own' }, { day: 4, kind: 'push' }, { day: 6, kind: 'own' }], { ownName: d => 'Day ' + d })
    expect(split.routines.map(r => [r.name, r.ex.length > 0])).toEqual([['Push Day', true], ['Day 2', false], ['Day 6', false]])
    expect(split.schedule[0].routineId).toBe(split.schedule[2].routineId)
  })

  it('makes the other days rest days, keeps your routines, and reuses an identical one', () => {
    const st = { routines: [], week: {} }
    applySplit(st, buildSplit([{ day: 1, kind: 'push' }]))
    const pushId = st.routines[0].id
    st.routines.push({ id: 'mine', name: 'Mine', ex: [] }); st.week[0] = ['mine']
    applySplit(st, buildSplit([{ day: 2, kind: 'push' }, { day: 4, kind: 'legs' }]))
    expect(st.week[0]).toBeUndefined()
    expect(st.week[1]).toBeUndefined()
    expect(st.week[2]).toEqual([pushId])
    expect(st.routines.map(r => r.name)).toEqual(['Push Day', 'Mine', 'Leg Day'])
  })

  it('switches a rotation back to a fixed week', () => {
    const st = { routines: [], week: {}, scheduleMode: 'rotation' }
    applySplit(st, buildSplit([{ day: 1, kind: 'full' }]))
    expect(st.scheduleMode).toBe('week')
  })
})
