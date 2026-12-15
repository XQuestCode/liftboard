// @vitest-environment happy-dom
// xquest: meals on the Diet tab: each meal with its foods, total, photos and note; a meal of
// several foods logged at once; "Same as yesterday"; a photo straight onto a meal.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({ list: [], data: null, uploads: [] }))
vi.mock('../lib/api.js', async orig => ({
  ...(await orig()),
  api: vi.fn(async (path, opts) => {
    calls.list.push([path, opts?.body ? JSON.parse(opts.body) : null])
    if (opts?.method === 'POST') return { rev: 2, results: [] }
    return calls.data
  }),
  apiUpload: vi.fn(async (path, blob, mime, opts) => { calls.uploads.push([path, mime, opts?.headers]); return { existed: false } }),
}))
// The picker's ingest (decoding, re-encoding) is the app's own and tested on its own: here it
// answers a photo, or a GIF, as the file's name says.
const PIC = (hash, mime = 'image/jpeg', kind = 'image') => ({ kind, hash, mime, size: 1234, width: 800, height: 600, at: 0 })
vi.mock('../components/CustomMediaField.jsx', () => ({
  useMediaPicker: () => ({
    pick: async file => (file.name.endsWith('.gif') ? PIC('9'.repeat(64), 'image/gif', 'gif') : PIC(file.name.slice(0, 1).repeat(64))),
    busy: false, busyLabel: 'Loading…',
  }),
}))
vi.mock('../lib/media-store.js', () => ({
  mediaStore: {
    get: async hash => ({ blob: new Blob(['x']), mime: 'image/jpeg', size: 1, pending: true }),
    markSynced: async () => {}, url: async () => null, subscribe: () => () => {}, release: () => {},
  },
}))

import Nutrition from './Nutrition.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { addDays } from '../lib/nutrition.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const today = todayISO()
const yesterday = addDays(today, -1)
const F = (id, meal, name, kcal, extra = {}) => ({ id, t: 1, meal, name, amount: '', kcal, protein: null, carbs: null, fat: null, note: '', ...extra })
const day = (date, food, meals = []) => ({
  date, note: '', water: [], supplements: [], due: [], food, meals,
  totals: { kcal: food.reduce((n, f) => n + (f.kcal || 0), 0), protein: 0, carbs: 0, fat: 0, waterMl: 0, foods: food.length, nutrients: {} },
})
const PHOTO = { hash: 'a'.repeat(64), mime: 'image/jpeg', size: 1000, width: 800, height: 600, t: 5 }
const DATA = () => {
  const eggs = F('f1', 'breakfast', 'Eggs', 140), toast = F('f2', 'breakfast', 'Toast', 90)
  return {
    rev: 1, today, tz: null, targets: { kcal: 2500, waterMl: 3000 }, supplements: [], nutrients: [], removedNutrients: {},
    days: [
      day(today, [eggs, toast], [{ meal: 'breakfast', foods: [eggs, toast], photos: [PHOTO], note: 'at home', totals: { kcal: 230 } }]),
      day(yesterday, [F('y1', 'lunch', 'Chicken wrap', 520), F('y2', 'lunch', 'Apple', 80)]),
    ],
  }
}

let host, root
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await Promise.resolve() }) }
function Sheets() {
  const sheets = useUI(s => s.sheets)
  return <>{sheets.map(s => <div key={s.id} className="sheet-host">{s.render(() => useUI.getState().closeSheet(s.id))}</div>)}</>
}
beforeEach(async () => {
  calls.list = []; calls.uploads = []; calls.data = DATA()
  useStore.setState({ S: JSON.parse(JSON.stringify(DEF)), user: { id: 'me', name: 'Me' }, config: { media: {} } })
  useUI.setState({ sheets: [] })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<><Nutrition /><Sheets /></>))
  await flush()
})
afterEach(() => { act(() => root.unmount()); host.remove(); useUI.setState({ sheets: [] }) })
const sheet = () => host.querySelector('.sheet-host:last-child')
const posted = () => calls.list.filter(([, b]) => b).map(([, b]) => b.ops).flat()
const meal = name => [...host.querySelectorAll('.ml-meal')].find(m => m.getAttribute('aria-label') === name)
const button = (scope, text) => [...scope.querySelectorAll('button')].find(b => b.textContent.trim() === text || b.getAttribute('aria-label') === text)
function type(el, value) {
  act(() => {
    Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function choose(input, names) {
  const files = names.map(n => new File(['x'], n, { type: n.endsWith('.gif') ? 'image/gif' : 'image/jpeg' }))
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
  await flush()
}

describe('meals on the Diet tab', () => {
  it('shows every meal; a meal with its foods, total, photo and note', () => {
    expect([...host.querySelectorAll('.ml-meal')].map(m => m.getAttribute('aria-label'))).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snacks'])
    const b = meal('Breakfast')
    expect(b.querySelector('.ml-meal-k').textContent).toBe('230 kcal')
    expect([...b.querySelectorAll('.nu-li-n')].map(e => e.textContent)).toEqual(['Eggs', 'Toast'])
    expect(b.querySelectorAll('.ml-strip .ml-photo')).toHaveLength(1)
    expect(b.querySelector('.ml-note').textContent).toBe('at home')
    expect(meal('Dinner').classList.contains('empty')).toBe(true)
  })

  it('logs several foods as one meal, with a photo uploaded first', async () => {
    act(() => button(meal('Dinner'), 'Log Dinner').click())
    await flush()
    const s = sheet()
    expect(s.querySelector('h3').textContent).toBe('Log a meal')
    type(s.querySelector('input[aria-label="Food"]'), 'Salmon')
    act(() => button(s, 'Add another food').click())
    const foods = s.querySelectorAll('input[aria-label="Food"]')
    expect(foods).toHaveLength(2)
    type(foods[1], 'Rice')
    const kcal = [...s.querySelectorAll('.ml-item')].map(i => [...i.querySelectorAll('.measure-field')].find(f => f.textContent.startsWith('Energy')).querySelector('input'))
    type(kcal[0], '420'); type(kcal[1], '200')
    await choose(s.querySelector('input[type="file"]'), ['b.jpg'])
    expect(calls.uploads[0]).toEqual(['/api/media/' + 'b'.repeat(64), 'image/jpeg', { 'X-OpenGym-Account': 'me' }])
    expect(s.querySelector('.ml-total').textContent).toContain('2 foods · 620 kcal')
    act(() => button(s, 'Log Dinner').click())
    await flush()
    const op = posted().find(o => o.op === 'logMeal')
    expect(op).toMatchObject({ meal: 'dinner', date: today })
    expect(op.foods.map(f => [f.name, f.kcal])).toEqual([['Salmon', 420], ['Rice', 200]])
    expect(op.photos).toEqual([{ hash: 'b'.repeat(64), mime: 'image/jpeg', size: 1234, width: 800, height: 600 }])
  })

  it('a meal can be just a photo for now; a GIF is not a meal photo', async () => {
    act(() => button(meal('Snacks'), 'Log Snacks').click())
    await flush()
    const s = sheet()
    const log = () => button(s, 'Log Snacks')
    expect(log().disabled).toBe(true)
    await choose(s.querySelector('input[type="file"]'), ['x.gif'])
    expect(s.querySelectorAll('.ml-photos .ml-photo')).toHaveLength(0)
    await choose(s.querySelector('input[type="file"]'), ['c.jpg'])
    expect(s.querySelector('.ml-total').textContent).toContain('Just the photo')
    expect(log().disabled).toBe(false)
    act(() => log().click())
    await flush()
    expect(posted().find(o => o.op === 'logMeal')).toMatchObject({ meal: 'snack', foods: [], photos: [{ hash: 'c'.repeat(64) }] })
  })

  it('the camera on a meal adds the photo straight to it', async () => {
    await choose(host.querySelector('.ml-meals > input[type="file"]'), [])   // nothing picked: nothing sent
    act(() => button(meal('Lunch'), 'Add a photo to Lunch').click())
    await choose(host.querySelector('.ml-meals > input[type="file"]'), ['d.jpg'])
    expect(posted().find(o => o.op === 'addMealPhoto')).toMatchObject({ meal: 'lunch', date: today, photo: { hash: 'd'.repeat(64) } })
  })

  it('an empty meal offers yesterday\'s again', async () => {
    const chip = meal('Lunch').querySelector('.ml-repeat')
    expect(chip.textContent).toContain('Chicken wrap, Apple')
    expect(meal('Dinner').querySelector('.ml-repeat')).toBeNull()
    act(() => chip.click())
    await flush()
    expect(posted().find(o => o.op === 'copyMeal')).toEqual({ op: 'copyMeal', from: yesterday, meal: 'lunch', date: today, ...(posted()[0].tz ? { tz: posted()[0].tz } : {}) })
  })

  it('a photo opens with a way to remove it, asked twice', async () => {
    act(() => meal('Breakfast').querySelector('.ml-strip .ml-photo').click())
    await flush()
    act(() => button(sheet(), 'Remove photo').click())
    expect(posted().find(o => o.op === 'removeMealPhoto')).toBeUndefined()
    act(() => button(sheet(), 'Remove it for good').click())
    await flush()
    expect(posted().find(o => o.op === 'removeMealPhoto')).toMatchObject({ meal: 'breakfast', hash: PHOTO.hash })
  })
})
