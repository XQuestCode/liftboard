// @vitest-environment happy-dom
// xquest: the bell on Home: a badge for what is new, a sheet that lists it and answers a request
// in place; and the Friends tab's dot while a request waits.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({ list: [], data: null }))
vi.mock('../lib/api.js', async orig => ({
  ...(await orig()),
  api: vi.fn(async (path, opts) => {
    calls.list.push([path, opts?.body ? JSON.parse(opts.body) : null])
    if (path.startsWith('/api/friends/answer')) { calls.data = { ...calls.data, incoming: [] }; return { ok: true } }
    return calls.data
  }),
}))
const nav = vi.hoisted(() => vi.fn())
vi.mock('react-router-dom', () => ({ useNavigate: () => nav, useLocation: () => ({ pathname: '/home' }) }))

import NotificationsBell from './NotificationsBell.jsx'
import TabBar from './TabBar.jsx'
import { readFriends } from '../lib/friends.js'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const today = new Date().toISOString().slice(0, 10)
const DATA = () => ({
  today, code: 'FR-2345-6789', link: 'x',
  me: { user: { id: 'me', name: 'Me' }, summary: { week: { done: 1 } } },
  incoming: [{ id: 'fr_r1', user: { id: 'u_a', name: 'Alex' }, at: Date.now() }],
  outgoing: [],
  friends: [{ id: 'fr_m', user: { id: 'u_m', name: 'Maya' }, since: Date.now() - 90 * 86400000, theirs: ['metrics'], summary: { lastWorkout: today, week: { done: 1 }, flags: [] } }],
})

let host, root
const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve() }) }
beforeEach(async () => {
  localStorage.clear(); calls.list = []; calls.data = DATA(); nav.mockReset()
  useStore.setState({ S: JSON.parse(JSON.stringify(DEF)), user: { id: 'me', name: 'Me' } })
  useUI.setState({ sheets: [] })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  await readFriends()
})
afterEach(() => { act(() => root.unmount()); host.remove(); useUI.setState({ sheets: [] }) })

const badge = () => host.querySelector('.nt-badge')?.textContent || ''

describe('the bell', () => {
  it('counts a request and a friend who trained today, and names them in its label', async () => {
    act(() => root.render(<NotificationsBell />))
    expect(badge()).toBe('2')
    expect(host.querySelector('.nt-bell').getAttribute('aria-label')).toBe('Notifications, 2 new')
  })

  it('opens a sheet that lists them; opening it leaves only the request on the badge', async () => {
    act(() => root.render(<><NotificationsBell /><Sheets /></>))
    act(() => host.querySelector('.nt-bell').click())
    await flush()
    const rows = [...host.querySelectorAll('.nt-row')].map(r => r.querySelector('.nt-t span').textContent)
    expect(rows).toEqual(['Alex wants to be friends', 'Maya trained today'])
    expect(host.querySelectorAll('.nt-row.new')).toHaveLength(2)
    expect(badge()).toBe('1')
  })

  it('accepts a request in place, and the badge goes', async () => {
    act(() => root.render(<><NotificationsBell /><Sheets /></>))
    act(() => host.querySelector('.nt-bell').click())
    await flush()
    const accept = [...host.querySelectorAll('.nt-row button')].find(b => b.textContent === 'Accept')
    await act(async () => { accept.click() })
    await flush()
    expect(calls.list.find(c => c[0] === '/api/friends/answer')[1]).toEqual({ id: 'fr_r1', accept: true })
    expect([...host.querySelectorAll('.nt-row .nt-t span')].map(s => s.textContent)).not.toContain('Alex wants to be friends')
    expect(badge()).toBe('')
  })

  it('a row opens that friend', async () => {
    act(() => root.render(<><NotificationsBell /><Sheets /></>))
    act(() => host.querySelector('.nt-bell').click())
    await flush()
    act(() => host.querySelectorAll('.nt-main')[1].click())
    expect(nav).toHaveBeenCalledWith('/friends?uid=u_m')
  })

  it('is not there without a profile (a guest)', () => {
    useStore.setState({ user: null })
    act(() => root.render(<NotificationsBell />))
    expect(host.querySelector('.nt-bell')).toBeNull()
  })
})

describe('the Friends tab', () => {
  it('has a dot, and says so, while a request waits', async () => {
    act(() => root.render(<TabBar onStart={() => {}} />))
    await flush()
    const tab = host.querySelector('[data-tour="tab-friends"]')
    expect(tab.querySelector('.tab-dot')).not.toBeNull()
    expect(tab.getAttribute('aria-label')).toBe('Friends, 1 friend request')
    calls.data = { ...calls.data, incoming: [] }
    await act(async () => { await readFriends() })
    expect(tab.querySelector('.tab-dot')).toBeNull()
  })
})

function Sheets() {
  const sheets = useUI(s => s.sheets)
  return <>{sheets.map(s => <div key={s.id}>{s.render(() => useUI.getState().closeSheet(s.id))}</div>)}</>
}
