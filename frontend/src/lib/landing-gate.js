// xquest: whether the site's root shows the landing page (views/Landing.jsx). Its own small file,
// so the startup file (main.jsx) can decide before loading either the page or the app.
import { isStandalone } from './install.js'
// The build flags themselves, not lib/mobile.js and lib/demo.js: those bring half the app along.
const MOBILE = import.meta.env.VITE_MOBILE === '1'
const DEMO = import.meta.env.VITE_DEMO === '1'

export const LANDING_KEY = 'xq-landing-passed'
const KEY = LANDING_KEY
/** Whether this visit can have the landing page at all (the sign-in screen then offers a way back). */
export function landingAvailable() {
  try {
    // Not in the phone build, the demo, or the unit tests (they start at the sign-in screen).
    if (MOBILE || DEMO || import.meta.env.MODE === 'test') return false
    if (isStandalone()) return false
    const h = location.hash
    return (!h || h === '#' || h === '#/' || h === '#/home') && !location.search
  } catch { return false }
}
/** Whether the root of the site should show the landing page instead of sign-in. */
export function wantsLanding() {
  try { return landingAvailable() && !sessionStorage.getItem(KEY) } catch { return false }
}
/** Back to the landing page from sign-in: forget that it was passed. */
export function forgetLandingPassed() { try { sessionStorage.removeItem(KEY) } catch {} }

