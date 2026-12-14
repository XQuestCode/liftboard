// xquest: tell the server the app started (counted per day for Admin → Analytics): whether it
// runs as the home-screen app and on what kind of device. Once per page load, never blocking.
import { api } from './api.js'
import { isStandalone, platform } from './install.js'
import { MOBILE } from './mobile.js'

let sent = false
export function reportOpen() {
  if (sent || MOBILE) return
  sent = true
  api('/api/analytics/open', { method: 'POST', body: JSON.stringify({ standalone: isStandalone(), platform: platform() }) }).catch(() => { sent = false })
}
