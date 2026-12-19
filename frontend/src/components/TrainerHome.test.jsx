// @vitest-environment happy-dom
// xquest: the trainer's ways in from the main screens: the card and icon on Home, and the
// Clients tab that stands in for one tab of the bar once a trainer asks for it.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ members: [], requests: [] }))
vi.mock('../lib/trainer-api.js', async orig => ({
  ...(await orig()),
  getMembers: async () => ({ members: api.members }),
  getOverview: async () => ({ requests: api.requests }),
}))
const nav = vi.hoisted(() => ({ to: null }))
vi.mock('react-router-dom', () => ({ useNavigate: () => p => { nav.to = p }, useLocation: () => ({ pathname: '/home' }) }))

import { TrainerCard, ClientsButton, cardLine } from './TrainerHome.jsx'
import TabBar from './TabBar.jsx'
import { refreshTrainerHome, resetTrainerHome, clientsTabSlot, summarize } from '../lib/trainer-home.js'
import { DEF, useStore } from '../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root, saved
const trainer = { trainers: { on: true, roles: { trainer: true, lead: false } } }
const member = { trainers: { on: true, roles: { trainer: false, lead: false } } }

beforeEach(() => {
  const s = useStore.getState()
  saved = { S: s.S, user: s.user, config: s.config }
  useStore.setState({ S: JSON.parse(JSON.stringify(DEF)), user: { id: 'u1', name: 'Marco' }, config: trainer })
  api.members = [{ member: { id: 'a' }, summary: { flags: [{ kind: 'inactive', days: 9 }] } }, { member: { id: 'b' }, summary: { flags: [{ kind: 'pr', n: 1 }] } }]
  api.requests = [{ id: 'g1' }]
  nav.to = null
  resetTrainerHome()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); useStore.setState(saved) })

const settle = async () => { await act(async () => { await refreshTrainerHome(true) }) }

describe('the trainer on Home', () => {
  it('counts people, who needs a look and who wants to connect', () => {
    expect(summarize({ members: api.members }, { requests: api.requests })).toEqual({ people: 2, needs: 1, requests: 1 })
    expect(cardLine({ people: 2, needs: 1, requests: 1 })).toBe('2 people · 1 needs a look · 1 wants to connect')
    expect(cardLine({ people: 0, needs: 0, requests: 0 })).toBe('Nobody connected yet. Try a demo member.')
    expect(cardLine({ people: null })).toBe('The people you train, and how they are doing')
  })

  it('shows the card and the icon to a trainer, with a dot when someone waits, and opens the dashboard', async () => {
    act(() => { root.render(<><ClientsButton /><TrainerCard /></>) })
    await settle()
    const card = host.querySelector('[data-testid="trainer-card"]')
    expect(card.textContent).toContain('Your clients')
    expect(card.textContent).toContain('2 people · 1 needs a look · 1 wants to connect')
    const btn = host.querySelector('[data-testid="clients-btn"]')
    expect(btn.querySelector('.tab-dot')).not.toBeNull()
    act(() => { btn.click() })
    expect(nav.to).toBe('/trainer')
  })

  it('has no dot when nothing waits', async () => {
    api.members = [{ member: { id: 'b' }, summary: { flags: [{ kind: 'pr', n: 1 }] } }]; api.requests = []
    act(() => { root.render(<ClientsButton />) })
    await settle()
    expect(host.querySelector('.tab-dot')).toBeNull()
  })

  it('shows nothing to someone who trains nobody', () => {
    useStore.setState({ config: member })
    act(() => { root.render(<><ClientsButton /><TrainerCard /></>) })
    expect(host.innerHTML).toBe('')
  })
})

describe('the Clients tab', () => {
  const labels = () => [...host.querySelectorAll('#tabbar button')].map(b => b.textContent)
  it('is off by default', () => {
    act(() => { root.render(<TabBar onStart={() => {}} />) })
    expect(labels()).not.toContain('Clients')
    expect(labels()).toContain('Exercises')
  })
  it('stands in for the tab the trainer picked, and the bar keeps its size', () => {
    useStore.setState({ S: { ...useStore.getState().S, clientsTab: 'stats' } })
    act(() => { root.render(<TabBar onStart={() => {}} />) })
    expect(labels()).toHaveLength(7)
    expect(labels()).toContain('Clients')
    expect(labels()).not.toContain('Stats')
  })
  it('goes away with the role, even with the choice still saved', () => {
    useStore.setState({ S: { ...useStore.getState().S, clientsTab: 'stats' }, config: member })
    act(() => { root.render(<TabBar onStart={() => {}} />) })
    expect(labels()).toContain('Stats')
    expect(labels()).not.toContain('Clients')
    expect(clientsTabSlot({ clientsTab: 'nonsense' }, true)).toBeNull()
  })
})
