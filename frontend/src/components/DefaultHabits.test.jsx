// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.js'
import { todayISO } from '../lib/format.ts'
import DefaultHabits from './DefaultHabits.jsx'

it('offers six defaults, cancels drafts and saves only changed choices from today', () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  const root = createRoot(host)
  const close = vi.fn()
  const original = useStore.getState()
  useStore.setState({ S: { ...original.S, habits: {}, habitChecks: {} } })
  const button = text => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)
  const click = b => act(() => b.click())
  try {
    act(() => root.render(<DefaultHabits close={close} />))
    const switches = [...host.querySelectorAll('[role=switch]')]
    expect(switches.map(el => el.getAttribute('aria-label'))).toEqual(['Brush teeth', 'Shower', 'Floss', 'Stretch', 'Read', 'Meditate'])
    expect(switches.map(el => el.getAttribute('aria-checked'))).toEqual(['true', 'true', 'false', 'false', 'false', 'false'])
    expect(button('Save').disabled).toBe(true)
    click(switches[3])
    click(button('Cancel'))
    expect(useStore.getState().S.habits).toEqual({})
    act(() => root.render(<DefaultHabits key="reopen" close={close} />))
    click(host.querySelector('[aria-label="Read"]'))
    click(host.querySelector('[aria-label="Shower"]'))
    click(button('Save'))
    const { habits } = useStore.getState().S
    expect(habits.read.start).toBe(todayISO())
    expect(habits.shower.removed).toBe(todayISO())
    expect(habits.stretch).toBeUndefined()
    expect(close).toHaveBeenCalledTimes(2)
  } finally {
    act(() => root.unmount())
    useStore.setState(original, true)
  }
})
