// @vitest-environment happy-dom
// xquest: tracked nutrients on the Diet tab: caffeine beside the calories, the micronutrients card,
// amounts in the food form, and the list the user changes.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({ list: [], data: null }))
vi.mock('../lib/api.js', async orig => ({
  ...(await orig()),
  api: vi.fn(async (path, opts) => {
    calls.list.push([path, opts?.body ? JSON.parse(opts.body) : null])
    if (opts?.method === 'POST') return { rev: 2, results: [] }
    return calls.data
  }),
}))

import Nutrition from './Nutrition.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const today = todayISO()
const N = (key, name, unit, group, target = null, kind = 'goal') => ({ key, name, unit, group, target, kind, active: true })
const DATA = () => ({
  rev: 1, today, tz: null,
  targets: { kcal: 2500, protein: 150, carbs: null, fat: null, waterMl: 3000 },
  supplements: [],
  nutrients: [N('caffeine', 'Caffeine', 'mg', 'main', 400, 'limit'), N('sodium', 'Sodium', 'mg', 'micro', 2300, 'limit'), N('iron', 'Iron', 'mg', 'micro', 18), N('vitamin-k', 'Vitamin K', 'mcg', 'micro')],
  removedNutrients: {},
  days: [{
    date: today, note: '', water: [], supplements: [], due: [],
    food: [{ id: 'f1', t: 1, meal: 'breakfast', name: 'Flat white', amount: '', kcal: 110, protein: 6, carbs: 9, fat: 5, note: '', n: { caffeine: 450, iron: 2 } }],
    totals: { kcal: 110, protein: 6, carbs: 9, fat: 5, waterMl: 0, foods: 1, nutrients: { caffeine: 450, sodium: 0, iron: 2, 'vitamin-k': 0 } },
  }],
})

let host, root
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve() }) }
function Sheets() {
  const sheets = useUI(s => s.sheets)
  return <>{sheets.map(s => <div key={s.id} className="sheet-host">{s.render(() => useUI.getState().closeSheet(s.id))}</div>)}</>
}
beforeEach(async () => {
  calls.list = []; calls.data = DATA()
  useStore.setState({ S: JSON.parse(JSON.stringify(DEF)), user: { id: 'me', name: 'Me' } })
  useUI.setState({ sheets: [] })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<><Nutrition /><Sheets /></>))
  await flush()
})
afterEach(() => { act(() => root.unmount()); host.remove(); useUI.setState({ sheets: [] }) })
const sheet = () => host.querySelector('.sheet-host:last-child')
const posted = () => calls.list.filter(([, b]) => b).map(([, b]) => b.ops).flat()
function type(el, value) {
  act(() => {
    Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('tracked nutrients on the Diet tab', () => {
  it('shows caffeine beside the macros, over its limit in orange', () => {
    const row = [...host.querySelectorAll('.nu-hero .nu-macro')].find(r => r.textContent.startsWith('Caffeine'))
    expect(row.textContent).toContain('450 / 400 mg')
    expect(row.classList.contains('over')).toBe(true)
  })

  it('lists the micronutrients with their totals, and counts the ones on target', () => {
    const card = host.querySelector('.nu-micro')
    const rows = [...card.querySelectorAll('.nu-mn-row')].map(r => r.querySelector('.nu-mn-n').textContent)
    expect(rows).toEqual(['Sodium', 'Iron', 'Vitamin K'])
    expect(card.textContent).toContain('1 of 2 on target')   // sodium under its limit, iron short of its goal
    expect(card.querySelectorAll('.nu-mn-row')[2].textContent).toContain('–')
  })

  it('names caffeine on the food in the list', () => {
    expect(host.querySelector('.nu-food .nu-li-s').textContent).toContain('Caffeine 450 mg')
  })

  it('a food edit sends the amounts on the form, and clears one that was emptied', async () => {
    act(() => host.querySelector('.nu-food').click())
    await flush()
    const fields = [...sheet().querySelectorAll('.measure-field')]
    const caf = fields.find(f => f.textContent.startsWith('Caffeine')).querySelector('input')
    expect(caf.value).toBe('450')
    expect(sheet().querySelector('details.nu-more').open).toBe(true)
    type(caf, '')
    const iron = fields.find(f => f.textContent.startsWith('Iron')).querySelector('input')
    type(iron, '3')
    act(() => [...sheet().querySelectorAll('button')].find(b => b.textContent === 'Save').click())
    await flush()
    const op = posted().find(o => o.op === 'updateFood')
    expect(op.nutrients).toEqual({ caffeine: null, iron: 3 })
  })

  it('a nutrient is added from the list of what is tracked', async () => {
    act(() => host.querySelector('.nu-micro .iconbtn').click())
    await flush()
    expect([...sheet().querySelectorAll('.nu-li-n')].map(e => e.textContent)).toEqual(['Caffeine', 'Sodium', 'Iron', 'Vitamin K'])
    act(() => [...sheet().querySelectorAll('button')].find(b => b.textContent.includes('Track a nutrient')).click())
    await flush()
    type(sheet().querySelector('input[aria-label="Name"]'), 'Fiber')
    act(() => [...sheet().querySelectorAll('button')].find(b => b.textContent === 'Beside calories').click())
    act(() => [...sheet().querySelectorAll('button')].find(b => b.textContent === 'Track it').click())
    await flush()
    expect(posted().find(o => o.op === 'saveNutrient')).toMatchObject({ name: 'Fiber', group: 'main', unit: 'mg', kind: 'goal' })
  })
})
