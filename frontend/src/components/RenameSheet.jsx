// xquest: a new name for a profile, from Settings (your own) or the Admin dashboard (someone's).
// The caller passes its words, so each side keeps its own translations.
import { useState } from 'react'
import { Button } from './ui.jsx'

export default function RenameSheet({ title, hint, current, saveLabel, save, close }) {
  const [name, setName] = useState(current || '')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const go = async () => {
    const n = name.trim()
    if (!n || n === current) { close(); return }
    setBusy(true); setProblem(null)
    try { await save(n); close() } catch (e) { setProblem(e?.message || String(e)); setBusy(false) }
  }
  return <>
    <h3>{title}</h3>
    {hint && <div className="muted small" style={{ marginBottom: 12 }}>{hint}</div>}
    <input className="input" value={name} maxLength={40} autoFocus autoComplete="nickname" data-testid="rename-input"
      onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') go() }} />
    {problem && <div className="small" role="alert" style={{ color: 'var(--red)', marginTop: 8 }}>{problem}</div>}
    <div style={{ height: 12 }} />
    <Button variant="primary" disabled={busy} onClick={go}>{saveLabel}</Button>
  </>
}
