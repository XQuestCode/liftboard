// @vitest-environment happy-dom
// xquest: pull down at the top of a page to refresh.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PullToRefresh, { TRIGGER } from './PullToRefresh.jsx'
import { useUI } from '../store/useUI.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
beforeEach(() => { useUI.setState({ sheets: [] }); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); window.scrollY = 0 })
afterEach(() => { act(() => root.unmount()); host.remove() })

const touch = (type, y, x = 100, target = document.body) => {
  const e = new Event(type, { bubbles: true, cancelable: true })
  e.touches = type === 'touchend' ? [] : [{ clientY: y, clientX: x }]
  act(() => { target.dispatchEvent(e) })
  return e
}
const pullBy = (dy, opts = {}) => { touch('touchstart', 100, 100, opts.target); touch('touchmove', 110, 100, opts.target); const mv = touch('touchmove', 100 + dy, 100, opts.target); touch('touchend', 0, 100, opts.target); return mv }

describe('pull to refresh', () => {
  it('a long enough pull at the top refreshes, and spins until it is done', async () => {
    let finish
    const onRefresh = vi.fn(() => new Promise(r => { finish = r }))
    act(() => root.render(<PullToRefresh onRefresh={onRefresh} />))
    const mv = pullBy(TRIGGER * 2 + 20)
    expect(mv.defaultPrevented).toBe(true)
    await act(async () => { await Promise.resolve() })
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.ptr.busy .ptr-spin')).toBeTruthy()
    await act(async () => { finish(); await Promise.resolve(); await Promise.resolve() })
    expect(host.querySelector('.ptr.busy')).toBeNull()
  })

  it('a short pull, a page scrolled down, an open sheet or a pull inside a field does nothing', async () => {
    const onRefresh = vi.fn(async () => {})
    act(() => root.render(<><PullToRefresh onRefresh={onRefresh} /><input id="f" /></>))
    pullBy(TRIGGER)          // half of it after the resistance: not far enough
    window.scrollY = 300; pullBy(400); window.scrollY = 0
    useUI.setState({ sheets: [{ id: 1, render: () => null }] }); pullBy(400); useUI.setState({ sheets: [] })
    pullBy(400, { target: host.querySelector('#f') })
    await act(async () => { await Promise.resolve() })
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('a sideways swipe stays the page\'s', async () => {
    const onRefresh = vi.fn(async () => {})
    act(() => root.render(<PullToRefresh onRefresh={onRefresh} />))
    touch('touchstart', 100, 100); touch('touchmove', 104, 160); touch('touchmove', 300, 300); touch('touchend', 0)
    await act(async () => { await Promise.resolve() })
    expect(onRefresh).not.toHaveBeenCalled()
  })
})
