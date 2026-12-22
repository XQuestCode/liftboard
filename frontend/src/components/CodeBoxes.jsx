// xquest: a code typed in boxes (the "Add this device" code, XXXX-XXXX-XXXX). Nobody types a dash,
// and a pasted or autofilled code, dashes or not, fills every box. The value handed up is the code
// with dashes, which the server ignores anyway (api/device-link.js `clean`).
//
// One real text field lies over the boxes and takes every key; the boxes only draw what it holds.
// Moving focus from one field to the next closed the keyboard on iPhone after each box, so focus
// never moves here: the box the next character goes into is the one that lights up.
import { useState } from 'react'
import './code-boxes.css'

const clean = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

export function splitCode(value, groups, size) {
  const c = clean(value).slice(0, groups * size)
  return Array.from({ length: groups }, (_, i) => c.slice(i * size, i * size + size))
}

/** The boxes as the value handed up: groups joined by dashes, no dash after the last one typed. */
export const joinCode = parts => parts.filter(Boolean).length ? parts.join('-').replace(/-+$/, '') : ''

/** What the field holds after a paste: a whole code (or a paste over a selection) replaces what
 *  was there, anything shorter is added to the end, where the caret always is. */
export function pastedCode(current, text, { groups, size, replace = false }) {
  const got = clean(text)
  const base = replace || got.length >= groups * size ? '' : clean(current)
  return joinCode(splitCode(base + got, groups, size))
}

export default function CodeBoxes({ value, onChange, groups = 3, size = 4, firstRef, autoComplete = 'one-time-code', label }) {
  const [focused, setFocused] = useState(false)
  const parts = splitCode(value, groups, size)
  // The field holds the code without dashes, so typing is never rewritten under the keyboard
  // (an inserted dash can make Android keyboards repeat what they were composing).
  const typed = parts.join('')
  const filled = typed.length
  const active = Math.min(groups - 1, Math.floor(filled / size))

  // The caret stays at the end, so what is typed always lands in the lit box. A selection (select
  // all, to type or paste over the code) is left alone.
  const toEnd = el => {
    const n = el.value.length
    if (el.selectionStart !== el.selectionEnd || el.selectionStart === n) return
    try { el.setSelectionRange(n, n) } catch { /* not a text field */ }
  }
  const paste = e => {
    const text = e.clipboardData?.getData('text')
    if (!clean(text)) return
    e.preventDefault()
    const el = e.currentTarget
    onChange(pastedCode(el.value, text, { groups, size, replace: el.selectionStart !== el.selectionEnd }))
  }

  return <div className="code-boxes" dir="ltr">
    {parts.map((p, i) => <span key={i} className="code-box-wrap" aria-hidden="true">
      {i > 0 && <span className="code-dash">–</span>}
      <span className={'input code-box' + (focused && i === active ? ' on' : '')}>
        {p || <span className="code-ph">{'•'.repeat(size)}</span>}
      </span>
    </span>)}
    <input ref={firstRef} className="code-field" value={typed}
      onChange={e => onChange(joinCode(splitCode(e.target.value, groups, size)))}
      onPaste={paste} onSelect={e => toEnd(e.currentTarget)}
      onFocus={e => { setFocused(true); toEnd(e.currentTarget) }} onBlur={() => setFocused(false)}
      name="device-code" autoComplete={autoComplete}
      autoCapitalize="characters" autoCorrect="off" spellCheck={false} inputMode="text"
      aria-label={label} />
  </div>
}
