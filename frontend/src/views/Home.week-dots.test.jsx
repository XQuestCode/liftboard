// @vitest-environment happy-dom
// Home week strip reflects logged activities (blue) and recovery sessions (teal), matching the month calendar.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { useStore } from '../store/useStore.js'
import { isoOf, weekDayOffset } from '../lib/format.ts'
import { calendarSheet, dayOverrideSheet } from '../sheets.jsx'
import Home from './Home.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', weighInsSheet: vi.fn(),
}))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const weekDates = () => {
  const today = new Date()
  const start = new Date(today)
  start.setDate(today.getDate() - weekDayOffset(today.getDay(), 1))
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return isoOf(d)
  })
}

const routines = [{ id: 'A', name: 'Push', ex: [] }]
const mountWith = patch => {
  useStore.setState(s => ({
    S: {
      ...s.S,
      routines,
      workouts: [],
      activities: {},
      recoverySessions: {},
      dayNotes: {},
      bodyweight: [],
      dayPlan: {},
      week: {},
      active: null,
      queue: null,
      rotation: null,
      scheduleMode: null,
      weekStart: 1,
      ...patch,
    },
    user: null,
  }))
  act(() => root.render(<Home />))
}

const dotClassAt = idx => host.querySelectorAll('.week .wday .dot')[idx]?.className || ''

describe('Home week strip dots for activities and recovery sessions', () => {
  it('shows sport (blue) and recov (teal) dots and respects calendar priority', () => {
    const [mon, tue, wed, thu, fri, sat, sun] = weekDates()
    mountWith({
      week: { 1: ['A'], 2: ['A'], 5: ['A'] }, // Mon, Tue, Fri planned
      workouts: [{ id: 'w1', d: mon, start: Date.now(), name: 'Push', routineIds: ['A'], entries: [] }],
      activities: {
        a1: { d: wed, sport: 'ruck', min: 65, packKg: 10.886, _ts: 1 },
        // Lifting workout on Mon still takes priority over an activity on the same day.
        a2: { d: mon, sport: 'ruck', min: 30, _ts: 1 },
      },
      recoverySessions: {
        r1: { d: fri, kind: 'walk', min: 40, _ts: 1 },
        // Activity on Wed takes priority over a recovery session on the same day.
        r2: { d: wed, kind: 'walk', min: 20, _ts: 1 },
        r3: { d: sat, kind: 'walk', min: 30, _ts: 1 },
      },
      dayNotes: { [thu]: { tag: 'rest', _ts: 1 } },
    })

    expect(dotClassAt(0)).toBe('dot done')   // Mon: strength workout wins
    expect(dotClassAt(1)).toBe('dot plan')   // Tue: planned lifting day, nothing logged
    expect(dotClassAt(2)).toBe('dot sport')  // Wed: rucking activity logged
    expect(dotClassAt(3)).toBe('dot noted')  // Thu: day note
    expect(dotClassAt(4)).toBe('dot recov')  // Fri: walk logged on planned day
    expect(dotClassAt(5)).toBe('dot recov')  // Sat: walk logged on rest day
    expect(dotClassAt(6)).toBe('dot')        // Sun: nothing planned or logged
    void sun
  })

  it('defines matching CSS dot colors for sport and recov', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../index.css'), 'utf8')
    expect(css).toMatch(/\.wday \.dot\.sport\{background:var\(--blue\)\}/)
    expect(css).toMatch(/\.wday \.dot\.recov\{background:var\(--teal\)\}/)
  })
})

describe('habit progress in the Home week', () => {
  it('keeps the date for planning and the ring for the daily checklist', () => {
    mountWith({ habits: {}, habitChecks: {} })
    const dates = weekDates()
    const today = isoOf(new Date())
    const i = dates.indexOf(today)
    const rings = host.querySelectorAll('.habit-days button')
    expect(rings).toHaveLength(i + 1)
    act(() => host.querySelectorAll('.week .wday')[i].click())
    expect(dayOverrideSheet).toHaveBeenCalledWith(today)
    act(() => rings[i].click())
    const check = host.querySelector('.habit-week [role=checkbox]')
    expect(check.textContent).toBe('Brush teeth')
    act(() => check.click())
    expect(rings[i].getAttribute('aria-label')).toContain('1/2')
    expect(useStore.getState().S.habitChecks[today + ':brush'].done).toBe(true)
    act(() => host.querySelector('.habit-week .iconbtn').click())
    expect(calendarSheet).toHaveBeenCalledWith(today, { habits: true })
  })

  it('follows the displayed week and resets the open checklist on navigation', () => {
    mountWith({ habits: {}, habitChecks: {}, weekStart: 0 })
    const click = label => act(() => host.querySelector('[aria-label="' + label + '"]').click())
    click('Previous week')
    expect(host.querySelectorAll('.habit-days button')).toHaveLength(7)
    act(() => host.querySelector('.habit-days button').click())
    expect(host.querySelector('.habit-week [role=checkbox]')).toBeTruthy()
    click('Next week')
    expect(host.querySelector('.habit-week [role=checkbox]')).toBeNull()
    click('Next week')
    expect(host.querySelector('.habit-week')).toBeNull()
  })
})

it('starts a challenge from Home, counts the usual check and lets the user stop', () => {
  mountWith({ habits: {}, habitChecks: {}, habitChallenge: null })
  const click = selector => act(() => host.querySelector(selector).click())
  click('.habit-toggle')
  click('.habit-challenge>button')
  click('.habit-challenge>button:last-child')
  expect(useStore.getState().S.habitChallenge.id).toBe('shower')
  expect(host.querySelectorAll('.habit-track i')).toHaveLength(21)
  click('.habit-row + .habit-row [role=checkbox]')
  expect(host.querySelector('.habit-challenge').textContent).toContain('1/21')
  click('.habit-toggle')
  expect(host.querySelectorAll('.habit-track .done')).toHaveLength(1)
  click('.habit-challenge>button')
  click('.habit-challenge .btn')
  expect(useStore.getState().S.habitChallenge).toBeNull()
  expect(Object.values(useStore.getState().S.habitChecks)[0].done).toBe(true)
})

it('offers an all-habits challenge that needs the whole checklist', () => {
  mountWith({ habits: {}, habitChecks: {}, habitChallenge: null })
  const click = el => act(() => el.click())
  click(host.querySelector('.habit-toggle'))
  click(host.querySelector('.habit-challenge>button'))
  click([...host.querySelectorAll('.habit-challenge>button')].find(b => b.textContent.includes('All habits')))
  const checks = host.querySelectorAll('.habit-week [role=checkbox]')
  click(checks[0])
  expect(host.querySelector('.habit-challenge').textContent).toContain('0/21')
  click(checks[1])
  expect(host.querySelector('.habit-challenge').textContent).toContain('1/21')
})

it('previews edits with the shared picker, date field and stepper, and only persists on Save', () => {
  const start = isoOf(new Date())
  const original = { id: 'brush', start }
  mountWith({ habits: {}, habitChecks: { [start + ':brush']: { done: true } }, habitChallenge: original })
  const click = el => act(() => el.click())
  const button = name => [...host.querySelectorAll('.habit-challenge button')].find(b => b.textContent.trim() === name)
  click(host.querySelector('.habit-challenge>button'))
  click(button('Edit challenge'))
  expect(host.querySelector('.habit-editor .lrow.tap').textContent).toContain('Brush teeth')
  expect(host.querySelector('.habit-editor [data-datefield]').value).toBe(start)
  const increase = () => click(host.querySelector('.habit-editor .stp button:last-child'))
  increase()
  expect(host.querySelector('.habit-preview').textContent).toContain('1/22')
  expect(useStore.getState().S.habitChallenge).toEqual(original)
  click(button('Cancel'))
  click(button('Edit challenge'))
  expect(host.querySelector('.habit-preview').textContent).toContain('1/21')
  increase()
  click(button('Save'))
  expect(useStore.getState().S.habitChallenge).toEqual({ ...original, duration: 22 })
  expect(host.querySelectorAll('.habit-track i')).toHaveLength(22)
  expect(host.querySelector('.habit-challenge').textContent).toContain('1/22')
})
