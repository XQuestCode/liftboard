// Picture cards for Discord: Satori lays out a tree of boxes (flexbox, like HTML/CSS) into an SVG,
// resvg turns that into a PNG. No browser, about 100 ms a card. Fonts: Archivo, the landing
// page's face (static instances in fonts/, OFL).
import fs from 'node:fs'
import satori from 'satori'
import { Resvg } from '@resvg/resvg-js'

const font = w => fs.readFileSync(new URL(`./fonts/archivo-${w}.ttf`, import.meta.url))
const FONTS = [{ name: 'Archivo', data: font(500), weight: 500, style: 'normal' }, { name: 'Archivo', data: font(800), weight: 800, style: 'normal' }]
const INK = '#0C0E12', LIME = '#C6F432', CARD = '#171A20', MUTED = '#8A919C', THEM = '#7AA7FF'

// h('div', { style }, ...children): the element shape Satori reads, without JSX.
const h = (type, props = {}, ...children) => ({ type, props: { ...props, children: children.flat().filter(c => c !== null && c !== false && c !== undefined) } })
const row = (style, ...c) => h('div', { style: { display: 'flex', minWidth: 0, ...style } }, ...c)
const col = (style, ...c) => h('div', { style: { display: 'flex', flexDirection: 'column', minWidth: 0, ...style } }, ...c)
const text = (style, s) => h('div', { style: { display: 'flex', ...style } }, String(s))

async function avatar(url, size, ring) {
  let src = null
  try { const r = await fetch(url, { signal: AbortSignal.timeout(5000) }); if (r.ok) src = 'data:image/png;base64,' + Buffer.from(await r.arrayBuffer()).toString('base64') } catch { /* initials instead */ }
  return src
    ? h('img', { src, width: size, height: size, style: { borderRadius: size, border: `4px solid ${ring}` } })
    : row({ width: size, height: size, borderRadius: size, border: `4px solid ${ring}`, background: CARD, alignItems: 'center', justifyContent: 'center' })
}

async function png(tree, width = 1200, height = 675) {
  const svg = await satori(tree, { width, height, fonts: FONTS })
  return new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng()
}

const fmt = v => (v == null ? '–' : (Math.round(v * 2) / 2).toString())

/**
 * The head-to-head card. `me` and `them`: { name, avatarUrl, sessions8, streak }.
 * `lifts`: [{ name, mine, theirs }] in `unit` (null when one side has none).
 */
export async function compareCard({ me, them, lifts, unit }) {
  const shown = lifts.slice(0, 6)
  let myWins = 0, theirWins = 0
  for (const l of shown) { if (l.mine != null && l.theirs != null) { if (l.mine > l.theirs) myWins++; else if (l.theirs > l.mine) theirWins++ } }
  const [a1, a2] = await Promise.all([avatar(me.avatarUrl, 96, LIME), avatar(them.avatarUrl, 96, THEM)])

  const liftRow = l => {
    const max = Math.max(l.mine || 0, l.theirs || 0) || 1
    const win = l.mine != null && l.theirs != null ? (l.mine > l.theirs ? 'me' : l.theirs > l.mine ? 'them' : 'tie') : null
    const bar = (v, color, align) => row({ flex: 1, justifyContent: align, alignItems: 'center', gap: 14 },
      align === 'flex-end' ? text({ fontSize: 30, fontWeight: 800, color: win === 'me' ? LIME : '#fff' }, fmt(v)) : null,
      row({ width: Math.max(6, Math.round(190 * (v || 0) / max)), height: 22, flexShrink: 0, borderRadius: 11, background: v == null ? '#2A2F38' : color, opacity: win && ((align === 'flex-end' && win === 'them') || (align === 'flex-start' && win === 'me')) ? 0.45 : 1 }),
      align === 'flex-start' ? text({ fontSize: 30, fontWeight: 800, color: win === 'them' ? THEM : '#fff' }, fmt(v)) : null)
    return row({ width: 1032, alignItems: 'center', height: 62, borderTop: '1px solid #232730' },
      bar(l.mine, LIME, 'flex-end'),
      col({ width: 320, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
        text({ fontSize: 22, fontWeight: 800, color: '#fff', textAlign: 'center' }, l.name.length > 24 ? l.name.slice(0, 23) + '…' : l.name),
        win && win !== 'tie' ? text({ fontSize: 15, color: MUTED }, `+${fmt(Math.abs(l.mine - l.theirs))} ${unit}`) : text({ fontSize: 15, color: MUTED }, win === 'tie' ? 'tie' : 'no data')),
      bar(l.theirs, THEM, 'flex-start'))
  }

  const side = (p, av, color, align, wins) => row({ flex: 1, alignItems: 'center', gap: 20, justifyContent: align === 'left' ? 'flex-start' : 'flex-end' },
    align === 'left' ? av : null,
    col({ alignItems: align === 'left' ? 'flex-start' : 'flex-end' },
      text({ fontSize: 40, fontWeight: 800, color: '#fff' }, p.name.length > 14 ? p.name.slice(0, 13) + '…' : p.name),
      text({ fontSize: 18, color: MUTED }, `${p.sessions8 ?? '–'} sessions in 8 weeks · ${p.streak ?? 0}-week streak`)),
    align === 'right' ? av : null)

  return png(col({ width: 1200, height: 675, background: INK, padding: '36px 56px', fontFamily: 'Archivo', color: '#fff' },
    row({ width: 1088, justifyContent: 'space-between', alignItems: 'center' },
      text({ fontSize: 18, fontWeight: 800, color: LIME, letterSpacing: 3 }, 'LIFTBOARD · HEAD TO HEAD'),
      text({ fontSize: 16, color: MUTED }, `best estimated 1-rep max, last 120 days, ${unit}`)),
    row({ width: 1088, alignItems: 'center', marginTop: 22, marginBottom: 18 },
      side(me, a1, LIME, 'left'),
      row({ width: 200, flexShrink: 0, justifyContent: 'center', alignItems: 'baseline', gap: 16 },
        text({ fontSize: 72, fontWeight: 800, color: LIME }, myWins),
        text({ fontSize: 40, fontWeight: 800, color: MUTED }, '–'),
        text({ fontSize: 72, fontWeight: 800, color: THEM }, theirWins)),
      side(them, a2, THEM, 'right')),
    col({ width: 1032, background: CARD, borderRadius: 24, padding: '6px 28px' },
      shown.length ? shown.map(liftRow) : [text({ fontSize: 24, color: MUTED, margin: 'auto' }, 'No lifts to compare yet.')]),
    row({ justifyContent: 'center', marginTop: 16 }, text({ fontSize: 16, color: MUTED }, 'liftboard.xquest.dev'))))
}

/** One lift, ranked: [{ name, avatarUrl, value, me }] best first, in `unit`. */
export async function boardCard({ lift, unit, rows }) {
  const top = rows.slice(0, 8)
  const max = Math.max(...top.map(r => r.value), 1)
  const avs = await Promise.all(top.map(r => avatar(r.avatarUrl, 52, r.me ? LIME : '#2A2F38')))
  const MEDAL = ['#E8C547', '#C0C6CF', '#C98A4B']   // gold, silver, bronze
  const height = 230 + top.length * 66
  return png(col({ width: 1000, height, background: INK, padding: '34px 48px', fontFamily: 'Archivo', color: '#fff' },
    text({ fontSize: 18, fontWeight: 800, color: LIME, letterSpacing: 3 }, 'LIFTBOARD · LEADERBOARD'),
    text({ fontSize: 46, fontWeight: 800, marginTop: 6 }, lift),
    text({ fontSize: 17, color: MUTED, marginBottom: 18 }, `best estimated 1-rep max, last 120 days, ${unit}`),
    col({ width: 856, background: CARD, borderRadius: 22, padding: '8px 24px' },
      top.map((r, i) => row({ width: 856, alignItems: 'center', height: 66, gap: 16, borderTop: i ? '1px solid #232730' : 'none' },
        row({ width: 44, height: 44, borderRadius: 44, background: MEDAL[i] || '#232730', alignItems: 'center', justifyContent: 'center' }, text({ fontSize: 22, fontWeight: 800, color: MEDAL[i] ? INK : '#fff' }, i + 1)),
        avs[i],
        text({ width: 200, flexShrink: 0, fontSize: 26, fontWeight: 800, color: r.me ? LIME : '#fff' }, r.name.length > 14 ? r.name.slice(0, 13) + '…' : r.name),
        row({ flex: 1, height: 20, borderRadius: 10, background: '#232730' },
          row({ width: `${Math.round(100 * r.value / max)}%`, height: 20, borderRadius: 10, background: r.me ? LIME : THEM })),
        text({ width: 100, flexShrink: 0, justifyContent: 'flex-end', fontSize: 28, fontWeight: 800 }, fmt(r.value))))),
    row({ justifyContent: 'center', marginTop: 14 }, text({ fontSize: 15, color: MUTED }, 'liftboard.xquest.dev'))), 1000, height)
}
