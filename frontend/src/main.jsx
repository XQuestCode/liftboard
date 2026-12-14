// xquest: the startup file. Small on purpose: it decides what this visit needs and loads only that.
// Someone signed in on this device (lib/signed-in-hint.js), the phone build, or any link into the
// app: the app (app-main.jsx, which was main.jsx) at once. A signed-out visitor at the site's root:
// the landing page alone, drawn in a fraction of the app's download, with the app fetched quietly
// behind it and started when they press through (or at once, if it turns out they are signed in).
import './lib/install.js'   // catches the browser's install prompt, which fires only once per load
import { signedInHint, setSignedInHint } from './lib/signed-in-hint.js'
import { wantsLanding } from './lib/landing-gate.js'

const loadApp = (() => { let p = null; return () => p || (p = import('./app-main.jsx')) })()

// The boot screen (index.html) without lib/boot.js, which brings the phone plugins along.
function hideBootNow() {
  const b = document.getElementById('boot')
  if (!b || b.dataset.leaving) return
  b.dataset.leaving = '1'
  b.className = 'out'
  setTimeout(() => b.remove(), 260)
}

function landingFirst() {
  Promise.all([import('react'), import('react-dom/client'), import('./views/Landing.jsx')]).then(([{ createElement }, { createRoot }, L]) => {
    const el = document.getElementById('root')
    const root = createRoot(el)
    let gone = false
    const toApp = () => {
      if (gone) return
      gone = true
      loadApp().then(m => { root.unmount(); m.startApp() })
    }
    root.render(createElement(L.default, { onEnter: toApp }))
    requestAnimationFrame(() => requestAnimationFrame(hideBootNow))
    // The app, quietly, once the page is up: Create your profile then opens without a wait.
    const idle = window.requestIdleCallback || (f => setTimeout(f, 1200))
    idle(() => { loadApp().catch(() => {}) }, { timeout: 3000 })
    // Signed in, but this device had no hint yet (cleared storage, an older version): straight in.
    fetch('api/me', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(r => r.ok ? r.json() : null)
      .then(me => { if (me && (me.user || me.id)) { setSignedInHint(true); toApp() } })
      .catch(() => {})
  }).catch(() => loadApp().then(m => m.startApp()))
}

if (signedInHint() || !wantsLanding()) loadApp().then(m => m.startApp())
else landingFirst()
