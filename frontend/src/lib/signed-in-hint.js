// xquest: a hint, kept on this device, that someone is signed in here (or uses a local profile).
// The startup file (main.jsx) reads it to go straight to the app instead of loading the landing
// page first. Only a hint: a wrong one costs a moment, the app checks the real session itself.
const KEY = 'xq-signed-in'
export const signedInHint = () => { try { return localStorage.getItem(KEY) === '1' } catch { return false } }
export function setSignedInHint(on) {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY) } catch {}
}
