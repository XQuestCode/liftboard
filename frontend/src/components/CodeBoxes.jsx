// xquest: a code typed in boxes (the "Add this device" code, XXXX-XXXX-XXXX). Nobody types a dash:
// a full box moves on to the next one, Backspace in an empty box goes back, and a pasted or
// autofilled code, dashes or not, fills every box. The value handed up is the code with dashes,
// which the server ignores anyway (api/device-link.js `clean`).
import { useRef } from 'react'
import { t } from '../lib/i18n.js'
import './code-boxes.css'

const clean = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

export function splitCode(value, groups, size) {
  const c = clean(value).slice(0, groups * size)
  return Array.from({ length: groups }, (_, i) => c.slice(i * size, i * size + size))
}

export default function CodeBoxes({ value, onChange, groups = 3, size = 4, firstRef, autoComplete = 'one-time-code', label }) {
  const refs = useRef([])
  const parts = splitCode(value, groups, size)
  const emit = ps => onChange(ps.filter(Boolean).length ? ps.join('-').replace(/-+$/, '') : '')
  // Focus moves at once, so the next key typed lands in the next box; the caret goes to the end
  // once the new values are drawn.
  const focus = i => {
    const el = refs.current[Math.max(0, Math.min(groups - 1, i))]
    if (!el) return
    el.focus()
    setTimeout(() => { const n = el.value.length; try { el.setSelectionRange(n, n) } catch { /* not a text field */ } }, 0)
  }

  const input = i => e => {
    const typed = clean(e.target.value)
    if (typed.length > size) {
      // A paste, an autofill, or typing on into a full box: spread over the boxes, keeping what
      // the later boxes already hold (fast typing can land in a box before focus moves on).
      const all = clean(parts.slice(0, i).join('') + typed + parts.slice(i + 1).join(''))
      const ps = splitCode(all, groups, size)
      emit(ps)
      const last = ps.findIndex(p => p.length < size)
      focus(last === -1 ? groups - 1 : last)
      return
    }
    const ps = [...parts]; ps[i] = typed
    emit(ps)
    if (typed.length === size && i < groups - 1) focus(i + 1)
  }
  const key = i => e => {
    if (e.key === 'Backspace' && !e.currentTarget.value && i > 0) { e.preventDefault(); focus(i - 1) }
    else if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart === 0 && i > 0) { e.preventDefault(); focus(i - 1) }
    else if (e.key === 'ArrowRight' && e.currentTarget.selectionStart === e.currentTarget.value.length && i < groups - 1) { e.preventDefault(); focus(i + 1) }
  }

  return <div className="code-boxes" role="group" aria-label={label} dir="ltr">
    {parts.map((p, i) => <span key={i} className="code-box-wrap">
      {i > 0 && <span className="code-dash" aria-hidden="true">–</span>}
      <input ref={el => { refs.current[i] = el; if (i === 0 && firstRef) firstRef.current = el }}
        className="input code-box" value={p} onChange={input(i)} onKeyDown={key(i)}
        name={i === 0 ? 'device-code' : undefined} autoComplete={i === 0 ? autoComplete : 'off'}
        autoCapitalize="characters" autoCorrect="off" spellCheck={false} inputMode="text"
        placeholder={'•'.repeat(size)} aria-label={t('Code, part {0} of {1}', i + 1, groups)} />
    </span>)}
  </div>
}
