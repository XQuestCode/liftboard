// xquest: the landing page. Anyone not signed in meets this first at the site's root. It shows the
// product working instead of describing it: a barbell you load plate by plate, a weekly board you
// climb by logging that set, and an assistant you can tap a message to. Every button that is not
// part of a demo goes to the sign-in screen (views/Login.jsx). Not shown inside the installed app,
// on a link that goes somewhere specific (an assistant's #/connect sign-in, an invite), or once
// someone pressed through it this session.
import { useEffect, useRef, useState } from 'react'
import { BrandMark, BetaPill } from '../components/BrandLogo.jsx'
import { BRAND_SHOWN } from '../lib/brand.js'
import { SOURCE_URL, UPSTREAM_URL, DISCORD_URL } from '../lib/brand.js'
import './landing.css'
import MovedNotice from '../components/MovedNotice.jsx'   // xquest: "We've moved" at an old address

// When the landing page shows lives in lib/landing-gate.js, so the startup file can ask without loading this page.
import { landingAvailable, wantsLanding, forgetLandingPassed, LANDING_KEY as KEY } from '../lib/landing-gate.js'
export { landingAvailable, wantsLanding, forgetLandingPassed }

// Competition bumper colours. h/w in the barbell drawing's units.
export const PLATES = [
  { kg: 25, h: 196, w: 30, c: '#e0312b', d: '#a81f1b' },
  { kg: 20, h: 196, w: 26, c: '#1e5fd8', d: '#13409a' },
  { kg: 15, h: 168, w: 24, c: '#f4c21a', d: '#c49408' },
  { kg: 10, h: 140, w: 22, c: '#1d9a4b', d: '#126b33' },
  { kg: 5, h: 104, w: 18, c: '#f2efe6', d: '#c9c4b6' },
  { kg: 2.5, h: 82, w: 14, c: '#2a2c2e', d: '#151617' },
  { kg: 1.25, h: 66, w: 12, c: '#c3c7cc', d: '#8d9298' },
]
export const BAR_KG = 20
const SLEEVE = 186   // room on each sleeve, in drawing units
const fmt = n => (Math.round(n * 100) / 100).toLocaleString('en', { maximumFractionDigits: 2 })
export const totalOf = plates => BAR_KG + 2 * plates.reduce((s, p) => s + p.kg, 0)
export const fits = (plates, p) => plates.reduce((s, x) => s + x.w, 0) + p.w <= SLEEVE

// Sample week (marked on the page as an example).
const FRIENDS = [
  { id: 'maya', n: 'Maya', t: 14.2, c: '#e0312b' },
  { id: 'jon', n: 'Jon', t: 11.8, c: '#1e5fd8' },
  { id: 'you', n: 'You', t: 9.6, c: '#0d0f0a', me: true },
  { id: 'sam', n: 'Sam', t: 6.1, c: '#f4c21a', tc: '#0d0f0a' },
]
/** Rows ranked by tonnes this week, highest first. */
export const rank = rows => [...rows].sort((a, b) => b.t - a.t)

const PROMPTS = [
  { q: 'Log 3 eggs, oats and a coffee', a: 'Breakfast logged: 3 eggs, 80 g oats, black coffee. 560 kcal and 33 g protein.', kcal: 560, p: 33 },
  { q: 'Bench 80 kg for 5, 5 and 4', a: 'Bench press logged, 80 kg × 5, 5, 4. Your estimated max is now 92 kg, a new best.', t: 1.12 },
  { q: 'Chicken wrap and a shake for lunch', a: 'Lunch logged: chicken wrap and a whey shake. 780 kcal and 61 g protein.', kcal: 780, p: 61 },
  { q: 'Plan next week, 4 days', a: 'Upper, Lower, Push and Pull are in your plan from Monday. Each starts a little heavier than last time.' },
]
const KCAL_GOAL = 2600, P_GOAL = 160
const FOOD0 = { kcal: 1240, p: 74 }

function Barbell({ plates, last }) {
  const right = [], left = []
  let x = 0
  // Loaded like a real bar: heaviest nearest the collar. `last` is the plate just added.
  const order = plates.map((p, i) => ({ ...p, i })).sort((a, b) => b.kg - a.kg || a.i - b.i)
  order.forEach(p => {
    const i = p.i
    const y = 120 - p.h / 2
    const shape = side => <g key={side + i} className={'bb-plate' + (i === last ? ' new' : '')} style={{ '--from': side === 'r' ? '60px' : '-60px' }}>
      <rect x={side === 'r' ? 584 + x : 216 - x - p.w} y={y} width={p.w} height={p.h} rx="5" fill={p.c} />
      <rect x={side === 'r' ? 584 + x + p.w * 0.62 : 216 - x - p.w * 0.38} y={y} width={p.w * 0.38} height={p.h} rx="4" fill={p.d} />
      <rect x={side === 'r' ? 584 + x + 2 : 216 - x - p.w + 2} y={y + 6} width="3" height={p.h - 12} rx="1.5" fill="#fff" opacity=".35" />
    </g>
    right.push(shape('r')); left.push(shape('l'))
    x += p.w
  })
  return <svg className="bb" viewBox="0 0 800 260" role="img" aria-label={`Barbell loaded to ${fmt(totalOf(plates))} kilograms`}>
    <defs>
      <linearGradient id="bb-steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f4f5f6" /><stop offset=".45" stopColor="#a7acb1" /><stop offset="1" stopColor="#5d6267" /></linearGradient>
    </defs>
    <ellipse cx="400" cy="236" rx={250 + x} ry="9" fill="#0d0f0a" opacity=".16" />
    <rect x="200" y="112" width="400" height="14" rx="7" fill="url(#bb-steel)" />
    <g opacity=".28">{Array.from({ length: 34 }, (_, i) => <rect key={i} x={300 + i * 6} y="113" width="2" height="12" fill="#2c3034" />)}</g>
    <rect x="28" y="106" width="200" height="26" rx="6" fill="url(#bb-steel)" />
    <rect x="572" y="106" width="200" height="26" rx="6" fill="url(#bb-steel)" />
    <rect x="216" y="92" width="14" height="54" rx="4" fill="#4b5055" />
    <rect x="570" y="92" width="14" height="54" rx="4" fill="#4b5055" />
    {left}{right}
  </svg>
}

// The reply comes as a real assistant's does: a moment of "thinking" dots, then the words
// streaming in, with a caret at the end until it is done. Instant under reduced motion.
const THINK_MS = 1300, WORD_MS = 55
function Chat({ onDone }) {
  const [log, setLog] = useState([])
  const [busy, setBusy] = useState(null)   // null | 'think' | 'write'
  const timers = useRef([])
  const box = useRef(null)
  const used = new Set(log.map(m => m.q).filter(Boolean))
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms))
  const ask = p => {
    if (busy) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    setLog(l => [...l, { q: p.q }]); setBusy('think')
    later(() => {
      const words = p.a.split(' ')
      if (still) { setLog(l => [...l, { a: p.a, n: words.length }]); setBusy(null); onDone(p); return }
      setLog(l => [...l, { a: p.a, n: 0 }]); setBusy('write')
      words.forEach((_, i) => later(() => {
        setLog(l => l.map((m, j) => (j === l.length - 1 ? { ...m, n: i + 1 } : m)))
        if (i === words.length - 1) { setBusy(null); onDone(p) }
      }, (i + 1) * WORD_MS))
    }, still ? 300 : THINK_MS)
  }
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight }, [log, busy])
  return <div className="lp-chat">
    <div className="lp-chat-head"><span className={'lp-dot' + (busy ? ' on' : '')} /> Your assistant <small>{busy === 'think' ? 'thinking…' : busy === 'write' ? 'writing…' : 'connected to ' + BRAND_SHOWN}</small></div>
    <div className="lp-chat-log" ref={box}>
      {!log.length && <p className="lp-chat-empty">Tap a message below. This is what it looks like once Claude, ChatGPT or Gemini is connected.</p>}
      {log.map((m, i) => m.q ? <p key={i} className="lp-q">{m.q}</p>
        : <p key={i} className="lp-a" aria-label={m.a}>
          <span aria-hidden="true">{m.a.split(' ').slice(0, m.n).map((w, k) => <span key={k} className="lp-w">{w} </span>)}</span>
          {m.n < m.a.split(' ').length && <b className="lp-caret" aria-hidden="true" />}
        </p>)}
      {busy === 'think' && <p className="lp-a lp-typing" role="status" aria-label="Thinking"><i /><i /><i /></p>}
    </div>
    <div className="lp-chips">
      {PROMPTS.filter(p => !used.has(p.q)).map(p => <button key={p.q} type="button" onClick={() => ask(p)} disabled={!!busy}>{p.q}</button>)}
      {used.size === PROMPTS.length && !busy && <button type="button" onClick={() => { setLog([]); onDone(null) }}>Start over</button>}
    </div>
  </div>
}

export default function Landing({ onEnter }) {
  const [plates, setPlates] = useState([PLATES[1], PLATES[3]])
  const [last, setLast] = useState(-1)
  const [reps, setReps] = useState(5)
  const [board, setBoard] = useState(FRIENDS)
  const [news, setNews] = useState('')
  const [food, setFood] = useState(FOOD0)
  const boardRef = useRef(null)

  const enter = () => {
    try { sessionStorage.setItem(KEY, '1'); history.pushState({ ...(history.state || {}), lpSignIn: 1 }, '') } catch {}
    window.scrollTo(0, 0); onEnter()
  }
  useEffect(() => { document.documentElement.classList.add('lp-page'); return () => document.documentElement.classList.remove('lp-page') }, [])

  const total = totalOf(plates)
  const add = p => { if (!fits(plates, p)) return; setLast(plates.length); setPlates([...plates, p]) }
  const undo = () => { setLast(-1); setPlates(plates.slice(0, -1)) }
  const addTonnes = t => {
    const before = rank(board).findIndex(r => r.me)
    const next = board.map(r => (r.me ? { ...r, t: Math.round((r.t + t) * 100) / 100 } : r))
    const ranked = rank(next), after = ranked.findIndex(r => r.me)
    setBoard(next)
    setNews(after < before ? `You passed ${ranked[after + 1].n}. You're #${after + 1} this week.`
      : after === 0 ? `+${fmt(t * 1000)} kg. Still on top.`
        : `+${fmt(t * 1000)} kg. ${fmt((ranked[after - 1].t - ranked[after].t) * 1000)} kg behind ${ranked[after - 1].n}.`)
  }
  const logSet = () => {
    addTonnes(total * reps / 1000)
    boardRef.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })
  }
  const fromChat = p => {
    if (!p) { setFood(FOOD0); return }
    if (p.kcal) setFood(f => ({ kcal: f.kcal + p.kcal, p: f.p + p.p }))
    if (p.t) addTonnes(p.t)
  }
  const ranked = rank(board)
  const top = ranked[0].t

  return <div className="lp">
    <MovedNotice />
    <section className="lp-hero">
      <nav className="lp-nav">
        <span className="lp-logo"><BrandMark height={24} color="#0d0f0a" /><span>Liftboard</span><BetaPill /></span>
        <button type="button" className="lp-signin" onClick={enter}>Sign in</button>
      </nav>
      <div className="lp-hero-grid">
        <div className="lp-copy">
          <h1>Lift more when your friends can see it.</h1>
          <p>{BRAND_SHOWN} logs your sets and meals, ranks you against your friends every week, and lets your AI assistant do the typing.</p>
          <div className="lp-ctas">
            <button type="button" className="lp-cta" onClick={enter}>Create your profile</button>
            <span>Free, and works in any browser.</span>
          </div>
        </div>
        <div className="lp-rack">
          <div className="lp-total" aria-live="polite"><b>{fmt(total)}</b><span>kg on the bar</span></div>
          <Barbell plates={plates} last={last} />
          <div className="lp-plates" role="group" aria-label="Add a pair of plates">
            {PLATES.map(p => <button key={p.kg} type="button" className={'lp-plate' + ([15, 5, 1.25].includes(p.kg) ? ' light' : '')} style={{ '--c': p.c, '--d': p.d }}
              disabled={!fits(plates, p)} onClick={() => add(p)} aria-label={`Add two ${p.kg} kg plates`}>{p.kg}</button>)}
          </div>
          <div className="lp-log">
            <button type="button" className="lp-ghost" onClick={undo} disabled={!plates.length}>Take off</button>
            <div className="lp-reps" role="group" aria-label="Reps">
              <button type="button" onClick={() => setReps(Math.max(1, reps - 1))} aria-label="Fewer reps">−</button>
              <span>× {reps}</span>
              <button type="button" onClick={() => setReps(Math.min(20, reps + 1))} aria-label="More reps">+</button>
            </div>
            <button type="button" className="lp-dark" onClick={logSet}>Log this set</button>
          </div>
        </div>
      </div>
    </section>

    <section className="lp-board-band" ref={boardRef}>
      <div className="lp-split">
        <div>
          <h2>The board resets every Monday.</h2>
          <p>Friends rank by weight moved this week. Add someone with their code, choose what they see of you, and open their sessions to see exactly what they lifted.</p>
          <p className="lp-news" key={news} aria-live="polite">{news || 'Load the bar above and log a set to climb.'}</p>
        </div>
        <div className="lp-board" style={{ '--n': ranked.length }}>
          {board.map(r => { const i = ranked.indexOf(r); return <div key={r.id} className={'lp-row' + (r.me ? ' me' : '')} style={{ '--y': i, '--c': r.c, ...(r.tc ? { '--tc': r.tc } : {}) }}>
            <span className="lp-rank">{i + 1}</span>
            <span className="lp-av">{r.n[0]}</span>
            <span className="lp-name">{r.n}</span>
            <span className="lp-bar"><i style={{ width: (r.t / top * 100) + '%' }} /></span>
            <span className="lp-t">{fmt(r.t)} t</span>
          </div> })}
          <small className="lp-note">Example week</small>
        </div>
      </div>
    </section>

    <section className="lp-ai-band">
      <div className="lp-split">
        <div>
          <h2>Tell your assistant. It does the logging.</h2>
          <p>Add {BRAND_SHOWN} to Claude, ChatGPT or Gemini as a connector, sign in, and choose what it may read and change. From then on it logs meals and sets, builds your plan and answers questions about your progress.</p>
          <div className="lp-today">
            <div><b>{food.kcal.toLocaleString('en')}</b><span>of {KCAL_GOAL.toLocaleString('en')} kcal today</span><em><i style={{ width: Math.min(100, food.kcal / KCAL_GOAL * 100) + '%' }} /></em></div>
            <div><b>{food.p} g</b><span>of {P_GOAL} g protein</span><em><i style={{ width: Math.min(100, food.p / P_GOAL * 100) + '%' }} /></em></div>
          </div>
        </div>
        <Chat onDone={fromChat} />
      </div>
    </section>

    <section className="lp-facts">
      <div><b>An app without the app store</b><span>Add it to your home screen from Safari or Chrome. It opens full screen.</span></div>
      <div><b>Signed in for good</b><span>Open it once in a while and you stay signed in.</span></div>
      <div><b>Yours to check</b><span>Free and open source. Friends see only what you share with them.</span></div>
    </section>

    <section className="lp-end">
      <BrandMark height={56} color="#0d0f0a" />
      <h2>Your spot on the board is open.</h2>
      <button type="button" className="lp-cta" onClick={enter}>Create your profile</button>
      <button type="button" className="lp-link" onClick={enter}>I already have one</button>
      {/* xquest: the community, for people who want to see who else lifts here first. */}
      <a className="lp-discord" href={DISCORD_URL} target="_blank" rel="noopener">
        <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20"><path fill="currentColor" d="M19.3 5.3A16.6 16.6 0 0 0 15.2 4l-.5 1a15.4 15.4 0 0 0-5.4 0l-.5-1a16.6 16.6 0 0 0-4.1 1.3C2.1 9.2 1.4 13 1.8 16.7a16.7 16.7 0 0 0 5 2.5l1.1-1.7a10.8 10.8 0 0 1-1.7-.8l.4-.3a11.9 11.9 0 0 0 10.8 0l.4.3c-.5.3-1.1.6-1.7.8l1.1 1.7a16.6 16.6 0 0 0 5-2.5c.5-4.3-.8-8-2.9-11.4ZM8.7 14.5c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z"/></svg>
        Join the community on Discord
      </a>
    </section>

    <footer className="lp-foot">{BRAND_SHOWN} · free &amp; open source (AGPL v3) · <a href={DISCORD_URL} target="_blank" rel="noopener">Discord</a> · <a href="/legal/privacy.html">Privacy</a> · <a href="/legal/terms.html">Terms</a> · <a href={SOURCE_URL} target="_blank" rel="noopener">Source code</a> · built on <a href={UPSTREAM_URL} target="_blank" rel="noopener">openGym</a>
      {/* The credit, and Ko-fi's "Support me" button drawn here as a plain link: their widget script
          is an outside script, which this page's Content-Security-Policy does not run. */}
      <div className="lp-credit">
        <span>Built by <a href="https://xquest.dev" target="_blank" rel="noopener">Aditya | XQuest</a></span>
        <a className="lp-kofi" href="https://ko-fi.com/W0F72CE6HB" target="_blank" rel="noopener">
          <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="currentColor" d="M3 6h13v7a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V6Zm13 1.5h1.5a3 3 0 0 1 0 6H16v-2h1.5a1 1 0 0 0 0-2H16v-2Z"/><path fill="#0d0f0a" d="M9.5 9.2c.7-.8 2.2-.5 2.2.8 0 1.2-1.6 2.3-2.2 2.7-.6-.4-2.2-1.5-2.2-2.7 0-1.3 1.5-1.6 2.2-.8Z"/></svg>
          Support me on Ko-fi
        </a>
        <a className="lp-kofi lp-bmc" href="https://buymeacoffee.com/xquestcodes" target="_blank" rel="noopener">Buy me a coffee</a>
      </div>
    </footer>
  </div>
}
