// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest'
import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import CodeBoxes, { splitCode, pastedCode } from './CodeBoxes.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mounted = []
function Harness({ start = '', seen }) {
  const [v, setV] = useState(start)
  seen.value = v
  return <CodeBoxes value={v} onChange={setV} label="Code" />
}
function mount(start = '') {
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host); const seen = {}
  mounted.push({ root, host })
  act(() => root.render(<Harness start={start} seen={seen} />))
  return {
    host, seen,
    field: () => host.querySelector('input'),
    boxes: () => [...host.querySelectorAll('.code-box')].map(b => b.querySelector('.code-ph') ? '' : b.textContent),
  }
}
function type(el, value) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
afterEach(() => { for (const m of mounted.splice(0)) act(() => m.root.unmount()); document.body.innerHTML = '' })

describe('CodeBoxes: the Add this device code in three boxes', () => {
  it('splits any spelling of a code into groups, dashes or not', () => {
    expect(splitCode('k7wq2mzp4hxa', 3, 4)).toEqual(['K7WQ', '2MZP', '4HXA'])
    expect(splitCode('K7WQ-2MZP-4HXA', 3, 4)).toEqual(['K7WQ', '2MZP', '4HXA'])
    expect(splitCode('k7 wq', 3, 4)).toEqual(['K7WQ', '', ''])
  })

  it('shows three boxes over one field, named for autofill, so focus never has to move', () => {
    const { host, field, boxes } = mount()
    expect(host.querySelectorAll('input')).toHaveLength(1)
    expect(boxes()).toEqual(['', '', ''])
    expect(field().name).toBe('device-code')
    expect(field().autocomplete).toBe('one-time-code')
    expect(field().getAttribute('aria-label')).toBe('Code')
  })

  it('a pasted or autofilled code fills every box, and the value carries the dashes', () => {
    const { field, boxes, seen } = mount()
    type(field(), 'k7wq 2mzp 4hxa')
    expect(boxes()).toEqual(['K7WQ', '2MZP', '4HXA'])
    expect(seen.value).toBe('K7WQ-2MZP-4HXA')
    expect(field().value).toBe('K7WQ2MZP4HXA')
  })

  it('typing straight on runs from box to box with no dash', () => {
    const { field, boxes, seen } = mount()
    let typed = ''
    for (const ch of 'K7WQ2MZP4hxa') { typed = field().value + ch; type(field(), typed) }
    expect(seen.value).toBe('K7WQ-2MZP-4HXA')
    expect(boxes()).toEqual(['K7WQ', '2MZP', '4HXA'])
  })

  it('a key past the last box is ignored', () => {
    const { field, seen } = mount('K7WQ-2MZP-4HXA')
    type(field(), 'K7WQ2MZP4HXAZ')
    expect(seen.value).toBe('K7WQ-2MZP-4HXA')
  })

  it('backspace steps back into the box before, with no dash to delete', () => {
    const { field, seen, boxes } = mount('K7WQ-2')
    expect(field().value).toBe('K7WQ2')
    type(field(), 'K7WQ')
    expect(seen.value).toBe('K7WQ')
    type(field(), 'K7W')
    expect(seen.value).toBe('K7W')
    expect(boxes()).toEqual(['K7W', '', ''])
  })

  it('lights the box the next character goes into while the field has focus', () => {
    const { host, field } = mount('K7WQ-2M')
    const lit = () => [...host.querySelectorAll('.code-box')].findIndex(b => b.classList.contains('on'))
    expect(lit()).toBe(-1)
    act(() => field().focus())
    expect(lit()).toBe(1)
    act(() => field().blur())
    expect(lit()).toBe(-1)
  })

  it('a paste adds a part to the end, and a whole code replaces what was there', () => {
    const opts = { groups: 3, size: 4 }
    expect(pastedCode('K7WQ', '2mzp', opts)).toBe('K7WQ-2MZP')
    expect(pastedCode('K7WQ-2MZP-4HXA', 'aaaa-bbbb-cccc', opts)).toBe('AAAA-BBBB-CCCC')
    expect(pastedCode('K7WQ-2MZP', 'zz', { ...opts, replace: true })).toBe('ZZ')
  })

  it('clearing the field gives an empty value', () => {
    const { field, seen } = mount('K7WQ')
    type(field(), '')
    expect(seen.value).toBe('')
  })
})
