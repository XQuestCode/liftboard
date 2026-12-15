// @vitest-environment happy-dom
import React, { act } from 'react'
import { expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import HabitReport from './HabitReport.jsx'
import { checkHabit } from '../lib/habits.js'

it('opens a month from the year, opens a date and avoids navigating into the future', () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 1, 5, 12))
  const host = document.createElement('div')
  const root = createRoot(host)
  const S = {}
  const openDay = vi.fn()
  checkHabit(S, '2026-01-31', 'brush', true)
  try {
    act(() => root.render(<HabitReport S={S} openDay={openDay} />))
    const click = selector => act(() => host.querySelector(selector).click())
    expect(host.querySelectorAll('.cal-d')).toHaveLength(7)
    expect(host.querySelector('[aria-label="Next"]').disabled).toBe(true)
    click('.seg button:last-child')
    expect(host.querySelectorAll('.habit-months button')).toHaveLength(12)
    expect(host.querySelector('.habit-months b').textContent).toBe('50%')
    click('.habit-months button')
    expect(host.querySelectorAll('.cal-d')).toHaveLength(31)
    click('.cal-d:last-child')
    expect(openDay).toHaveBeenCalledWith('2026-01-31')
    click('[aria-label="Next"]')
    expect(host.querySelectorAll('.cal-d')).toHaveLength(28)
    expect(host.querySelector('.cal-d:last-child').disabled).toBe(true)
  } finally {
    act(() => root.unmount())
    vi.useRealTimers()
  }
})
