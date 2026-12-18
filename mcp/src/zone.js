// xquest: clock times in the workout's own zone. The MCP server runs in UTC, so a "20:00" read or
// written on its clock was 07:00 the next morning in Melbourne. Each workout carries the zone it
// was logged in (`tz`); these read and set times in it.
const pad = n => String(n).padStart(2, '0')
const fmt = new Map()
const partsOf = (ms, tz) => {
  let f = fmt.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    fmt.set(tz, f)
  }
  const o = {}
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second }
}
/** A usable IANA zone: the workout's, else the profile's, else UTC. */
export function zoneOf(...cands) {
  for (const z of cands) {
    if (typeof z !== 'string' || !z) continue
    try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return z } catch { /* not a zone */ }
  }
  return 'UTC'
}
const offset = (ms, tz) => { const p = partsOf(ms, tz); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000 }
/** The epoch of wall-clock y-m-d h:mi in `tz`. */
export function wallToMs(y, m, d, h, mi, tz) {
  const wall = Date.UTC(y, m - 1, d, h, mi)
  let t = wall - offset(wall, tz)
  t = wall - offset(t, tz)
  return t
}
/** 'HH:MM' of `ms` in `tz`, '' for no time. */
export const clockIn = (ms, tz) => { const n = Number(ms); if (!(n > 0)) return ''; const p = partsOf(n, tz); return pad(p.h) + ':' + pad(p.mi) }
/** 'YYYY-MM-DD' of `ms` in `tz`. */
export const dayIn = (ms, tz) => { const p = partsOf(Number(ms), tz); return `${p.y}-${pad(p.m)}-${pad(p.d)}` }
/** The epoch of `hhmm` on the day before, of or after `ref` (in `tz`), whichever is nearest `ref`. */
export function atClockIn(hhmm, ref, tz) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || ''))
  if (!m || !(Number(ref) > 0)) return null
  const p = partsOf(Number(ref), tz)
  let best = null
  for (const shift of [-1, 0, 1]) {
    const day = new Date(Date.UTC(p.y, p.m - 1, p.d + shift))
    const t = wallToMs(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), +m[1], +m[2], tz)
    if (best == null || Math.abs(t - ref) < Math.abs(best - ref)) best = t
  }
  return best
}
/** The epoch of 'YYYY-MM-DD' at 'HH:MM' in `tz`. */
export function startIn(iso, hhmm, tz) {
  const [y, mo, d] = String(iso).split('-').map(Number)
  const [h, mi] = String(hhmm).split(':').map(Number)
  return wallToMs(y, mo, d, h, mi, tz)
}
