// @vitest-environment happy-dom
// xquest: the global leaderboard card: the three boards, my place before I join, the join switch.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({ list: [], data: null }))
vi.mock('../lib/api.js', async orig => ({
  ...(await orig()),
  api: vi.fn(async (path, opts) => {
    calls.list.push([path, opts?.body ? JSON.parse(opts.body) : null])
    if (path === '/api/board/join') {
      const on = JSON.parse(opts.body).on
      calls.data = { ...calls.data, joined: on }
      return { ok: true, joined: on }
    }
    return calls.data
  }),
}))

import GlobalBoard from './GlobalBoard.jsx'
import { boardValue } from '../lib/board.js'
import { useUI } from '../store/useUI.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const rows = n => Array.from({ length: n }, (_, i) => ({ rank: i + 1, name: 'P' + i, value: 20 - i, tie: 0 }))
const DATA = () => ({
  today: '2026-12-17', joined: false, name: 'Me',
  mine: { week: { rank: 4, value: 3, tie: 2 }, streak: { rank: 1, value: 9, tie: 3 }, strength: null },
  boards: {
    week: { total: 12, rows: rows(12) },
    streak: { total: 2, rows: [{ rank: 1, name: 'Ana', value: 6, tie: 1 }, { rank: 2, name: 'Ben', value: 2, tie: 0 }] },
    strength: { total: 1, rows: [{ rank: 1, name: 'Ana', value: 5.25, tie: 0 }] },
  },
})

let host, root
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve() }) }
const $$ = s => [...host.querySelectorAll(s)]
const text = s => host.querySelector(s)?.textContent
const click = async el => { await act(async () => { el.click() }); await flush() }
const seg = label => $$('.fr-gseg button').find(b => b.textContent === label)
beforeEach(async () => {
  calls.list = []; calls.data = DATA()
  useUI.setState({ toast: vi.fn() })
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<GlobalBoard />) }); await flush()
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('GlobalBoard', () => {
  it('shows the week board, top ten, and where I would stand', () => {
    expect(calls.list[0][0]).toMatch(/^\/api\/board\?today=\d{4}-\d{2}-\d{2}$/)
    expect(text('.card-head')).toContain('You would be #4 of 13')
    expect($$('.fr-grow').length).toBe(11)   // ten, then my faint row
    const me = host.querySelector('[data-testid="board-me"]')
    expect(me.className).toContain('ghost')
    expect(me.textContent).toContain('You (hidden)')
    expect($$('.fr-gmore').length).toBe(1)
  })
  it('shows all of them on Show top', async () => {
    await click(host.querySelector('.fr-gmore'))
    expect($$('.fr-grow').length).toBe(13)
  })
  it('switches boards, with the unit of each and a hint when I am not on it', async () => {
    await click(seg('Streak'))
    expect($$('.fr-grow .fr-bn').map(e => e.textContent)).toEqual(['6 wk', '2 wk', '9 wk'])
    await click(seg('Strength'))
    expect($$('.fr-grow .fr-bn').map(e => e.textContent)).toEqual(['5.25×'])
    expect(host.textContent).toContain('Log a squat, a bench press, a deadlift and a weigh-in')
    expect(text('.card-head')).toContain('See where you stand')
  })
  it('joins and leaves with the switch', async () => {
    await click(host.querySelector('[role="switch"]'))
    expect(calls.list.find(c => c[0] === '/api/board/join')[1]).toEqual({ on: true })
    expect(host.querySelector('[role="switch"]').getAttribute('aria-checked')).toBe('true')
    expect(text('.card-head')).toContain('You are #4 of 12')
    expect(host.querySelector('[data-testid="board-me"]').className).not.toContain('ghost')
    expect(useUI.getState().toast).toHaveBeenCalledWith('You are on the board')
  })
})

describe('boardValue', () => {
  it('formats each board', () => {
    expect(boardValue('week', 4)).toBe('4')
    expect(boardValue('strength', 5)).toBe('5.00×')
    expect(boardValue('strength', null)).toBe('')
  })
})
