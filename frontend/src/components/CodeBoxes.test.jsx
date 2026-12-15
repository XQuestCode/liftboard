// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest'
import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import CodeBoxes, { splitCode } from './CodeBoxes.jsx'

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
  return { host, seen, boxes: () => [...host.querySelectorAll('input')] }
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

  it('shows three boxes, the first one named for autofill', () => {
    const { boxes } = mount()
    expect(boxes()).toHaveLength(3)
    expect(boxes()[0].name).toBe('device-code')
    expect(boxes()[0].autocomplete).toBe('one-time-code')
  })

  it('a pasted code fills every box, and the value carries the dashes', () => {
    const { boxes, seen } = mount()
    type(boxes()[0], 'k7wq 2mzp 4hxa')
    expect(boxes().map(b => b.value)).toEqual(['K7WQ', '2MZP', '4HXA'])
    expect(seen.value).toBe('K7WQ-2MZP-4HXA')
  })

  it('typing box by box needs no dash', () => {
    const { boxes, seen } = mount()
    type(boxes()[0], 'K7WQ')
    type(boxes()[1], '2MZP')
    type(boxes()[2], '4hxa')
    expect(seen.value).toBe('K7WQ-2MZP-4HXA')
  })

  it('typing on into a full box moves the extra on and keeps what the next box holds', () => {
    const { boxes, seen } = mount('K7WQ-2MZP-H')
    type(boxes()[1], '2MZP4')
    expect(seen.value).toBe('K7WQ-2MZP-4H')
  })

  it('clearing every box gives an empty value', () => {
    const { boxes, seen } = mount('K7WQ')
    type(boxes()[0], '')
    expect(seen.value).toBe('')
  })
})
