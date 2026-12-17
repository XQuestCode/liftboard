// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))

// The workout's timeline (lib/set-timeline.js): a dotted line with the time between two ticked
// sets, and above an exercise the time since the one before it; Settings can turn it off.
const T0 = new Date(2026, 11, 2, 18, 0, 0).getTime()
const row = (sec, done = true) => ({ w: 80, r: 8, done, ...(done ? { at: T0 + sec * 1000 } : {}) })
const entry = (id, sets) => ({ id, target: { sets: sets.length, reps: 8 }, sets })

let root, container
function setActive(entries, wc = {}) {
  const S = clone(DEF)
  S.workoutView = 'list'
  S.collapseCompleted = false
  S.wc = { ...S.wc, ...wc }
  S.active = { id: 'tl', d: '2026-12-02', start: T0, routineId: null, name: 'Timeline', bw: null, cur: 1, entries, workoutView: 'list' }
  useStore.setState({ S, user: null })
}
function render() {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}
const texts = sel => [...container.querySelectorAll(sel)].map(el => el.textContent.trim())

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T0 + 3600e3)
  useUI.setState({ sheets: [], toastMsg: '', toastAction: null, timer: null, work: null })
  root = container = null
})
afterEach(() => {
  if (root) act(() => root.unmount())
  if (container) container.remove()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('the workout timeline', () => {
  it('shows the time between ticked sets and since the exercise before', () => {
    setActive([entry('1001', [row(0), row(105), row(230)]), entry('1002', [row(530), row(575), row(0, false)])])
    render()
    expect(texts('[data-testid="set-gap"]')).toEqual(['1:45', '2:05', '45s'])
    expect(texts('[data-testid="ex-gap"]')).toHaveLength(1)
    expect(texts('[data-testid="ex-gap"]')[0]).toMatch(/^5:00 after /)
  })
  it('is gone when Settings turns it off', () => {
    setActive([entry('1001', [row(0), row(105)])], { timeline: false })
    render()
    expect(container.querySelector('[data-testid="set-gap"]')).toBeNull()
  })
})
