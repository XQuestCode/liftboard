// xquest: the landing page. Anyone not signed in meets this first at the site's root: what
// Liftboard is, in one screen and a few short sections, and one button to the sign-in screen
// (views/Login.jsx). Not shown inside the installed app, on a link that goes somewhere specific
// (an assistant's #/connect sign-in, an invite), or once someone pressed through it this session.
import { useEffect, useRef, useState } from 'react'
import { BrandMark } from '../components/BrandLogo.jsx'
import Icon from '../components/Icon.jsx'
import { isStandalone } from '../lib/install.js'
import { SOURCE_URL, UPSTREAM_URL } from '../lib/brand.js'
import { MOBILE } from '../lib/mobile.js'
import { DEMO } from '../lib/demo.js'
import './landing.css'

const KEY = 'xq-landing-passed'
/** Whether the root of the site should show the landing page instead of sign-in. */
export function wantsLanding() {
  try {
    // Not in the phone build, the demo, or the unit tests (they start at the sign-in screen).
    if (MOBILE || DEMO || import.meta.env.MODE === 'test') return false
    if (isStandalone() || sessionStorage.getItem(KEY)) return false
    const h = location.hash
    return (!h || h === '#' || h === '#/' || h === '#/home') && !location.search
  } catch { return false }
}

const BOARD = [
  { n: 'Maya', s: 5, c: '#f472b6' },
  { n: 'You', s: 4, c: '#a3e635', me: true },
  { n: 'Jon', s: 3, c: '#60a5fa' },
  { n: 'Sam', s: 1, c: '#fbbf24' },
]
const CHAT = [
  { me: true, t: 'Bench 80 kg, 5 5 4. Then 3 eggs and oats.' },
  { me: false, t: 'Logged ✓ Bench press 3 sets, a new best at 80 kg. Breakfast 520 kcal · 32 g protein.' },
  { me: true, t: 'Make me a 4-day plan for next week.' },
  { me: false, t: 'Done: Upper / Lower / Push / Pull is in your plan. Starts Monday.' },
]
const FEATURES = [
  { icon: 'dumbbell', tint: '#a3e635', title: 'Every lift, tracked', body: 'Plans, sets, rest timer and PRs. Weights go up on their own as you get stronger.' },
  { icon: 'apple', tint: '#4ade80', title: 'Eat right', body: 'Calories, protein, water and creatine, all next to your training.' },
  { icon: 'trophy', tint: '#fbbf24', title: 'The board', body: 'Add friends with a code. See who trained most this week and what they lift.' },
  { icon: 'sparkles', tint: '#c084fc', title: 'Your AI runs it', body: 'Connect Claude, ChatGPT or Gemini. Say what you ate or lifted and it’s logged.' },
]

// Sections fade up as they scroll in (none of it when the system asks for less motion).
function useReveal() {
  const ref = useRef(null)
  useEffect(() => {
    const root = ref.current
    if (!root || typeof IntersectionObserver === 'undefined') { root?.classList.add('lp-all'); return }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('lp-in'); io.unobserve(e.target) } }), { threshold: 0.15 })
    root.querySelectorAll('.lp-r').forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [])
  return ref
}

function Chat() {
  const [n, setN] = useState(1)
  useEffect(() => {
    const id = setInterval(() => setN(x => (x >= CHAT.length ? 1 : x + 1)), 1700)
    return () => clearInterval(id)
  }, [])
  return <div className="lp-chat" aria-label="An assistant logging for you">
    <div className="lp-chat-top"><Icon name="sparkles" /> Your AI <span>connected to Liftboard</span></div>
    {CHAT.slice(0, n).map((m, i) => <div key={i} className={'lp-msg' + (m.me ? ' me' : '')}>{m.t}</div>)}
  </div>
}

export default function Landing({ onEnter }) {
  const ref = useReveal()
  const enter = () => { try { sessionStorage.setItem(KEY, '1') } catch {} ; window.scrollTo(0, 0); onEnter() }
  useEffect(() => { document.documentElement.classList.add('lp-page'); return () => document.documentElement.classList.remove('lp-page') }, [])
  return <div className="lp" ref={ref}>
    <div className="lp-glow" aria-hidden="true" />
    <header className="lp-nav">
      <span className="lp-logo"><BrandMark height={22} /><span><b>Lift</b>board</span></span>
      <button type="button" className="lp-link" onClick={enter}>Sign in</button>
    </header>

    <section className="lp-hero">
      <div className="lp-hero-text">
        <p className="lp-kicker">Free · No app store needed</p>
        <h1>Lift. Eat right.<br /><span className="lp-grad">Climb the board.</span></h1>
        <p className="lp-sub">The gym tracker that keeps your training, your food and your friends in one place, and lets your AI do the logging.</p>
        <div className="lp-ctas">
          <button type="button" className="lp-btn" onClick={enter}>Get started <Icon name="chevronRight" /></button>
          <button type="button" className="lp-btn ghost" onClick={enter}>I have an account</button>
        </div>
      </div>
      <div className="lp-phone" aria-hidden="true">
        <div className="lp-card">
          <div className="lp-card-h"><span className="lp-ic" style={{ background: '#fbbf24' }}><Icon name="trophy" /></span><div><small>The board</small><b>You are #2 this week</b></div></div>
          {BOARD.map((r, i) => <div key={r.n} className={'lp-row' + (r.me ? ' me' : '')} style={{ '--i': i }}>
            <span className="lp-rank">{i + 1}</span>
            <span className="lp-av" style={{ background: r.c }}>{r.n[0]}</span>
            <span className="lp-name">{r.n}</span>
            <span className="lp-bar"><i style={{ '--p': r.s / 5, background: r.c }} /></span>
            <span className="lp-num">{r.s}</span>
          </div>)}
        </div>
        <div className="lp-card lp-mini">
          <div className="lp-card-h"><span className="lp-ic" style={{ background: '#4ade80' }}><Icon name="apple" /></span><div><small>Diet</small><b>1,840 kcal today</b></div></div>
          <div className="lp-ring"><i style={{ '--p': 0.78 }} /></div>
          <div className="lp-pills"><span>142 g protein</span><span>2.5 L water</span><span>Creatine ✓</span></div>
        </div>
      </div>
    </section>

    <section className="lp-grid">
      {FEATURES.map((f, i) => <div key={f.title} className="lp-feat lp-r" style={{ '--i': i }}>
        <span className="lp-ic" style={{ background: f.tint }}><Icon name={f.icon} /></span>
        <h3>{f.title}</h3>
        <p>{f.body}</p>
      </div>)}
    </section>

    <section className="lp-ai lp-r">
      <div>
        <p className="lp-kicker">AI-native</p>
        <h2>Just tell it.</h2>
        <p className="lp-sub">Add Liftboard to Claude, ChatGPT or Gemini in a minute. You choose what it can see and change. It logs your sets and meals, builds your plan and checks your progress.</p>
      </div>
      <Chat />
    </section>

    <section className="lp-steps lp-r">
      <h2>Up and running in a minute</h2>
      <ol>
        <li><b>Make your profile</b><span>A name and a passkey or password. That’s it.</span></li>
        <li><b>Add it to your home screen</b><span>Opens like an app, stays signed in.</span></li>
        <li><b>Bring friends and your AI</b><span>Share your code, connect your assistant, start lifting.</span></li>
      </ol>
    </section>

    <section className="lp-end lp-r">
      <BrandMark height={46} />
      <h2>Your board is waiting.</h2>
      <button type="button" className="lp-btn" onClick={enter}>Get started free <Icon name="chevronRight" /></button>
    </section>

    <footer className="lp-foot">Liftboard · free &amp; open source (AGPL v3) · <a href={SOURCE_URL} target="_blank" rel="noopener">Source code</a> · built on <a href={UPSTREAM_URL} target="_blank" rel="noopener">openGym</a></footer>
  </div>
}
