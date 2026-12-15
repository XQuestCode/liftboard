// xquest: the Liftboard logo (this fork's brand; upstream's openGym logo is in git history and
// assets/logo). The mark is a barbell over a three-step podium: lifting, and the board your
// friends are on. Brand lime, not the accent: the accent is the user's, the logo is not.
// Never mirrored in RTL. The PNG icons in public/ are drawn from the same shapes.

const RECTS = [
  [2, 19, 116, 9, 4.5], [8, 4, 13, 39, 4], [23, 10, 9, 27, 3], [99, 4, 13, 39, 4], [88, 10, 9, 27, 3],
  [35, 58, 16, 40, 4], [52, 44, 16, 54, 4], [69, 68, 16, 30, 4],
]
import { BRAND, BRAND_SHOWN, IS_BETA } from '../lib/brand.js'
import { t } from '../lib/i18n.js'
import './beta-pill.css'
export { BRAND }

/** The Beta pill after the name, on the beta only. */
export function BetaPill({ className = '' }) {
  return IS_BETA ? <span className={('beta-pill ' + className).trim()}>{t('Beta')}</span> : null
}
const shapes = RECTS.map(([x, y, w, h, r]) => <rect key={x + '-' + y} x={x} y={y} width={w} height={h} rx={r} />)

/** The mark alone, `height` px high (width follows, 120:100). `color` only for a one-colour use. */
export function BrandMark({ height = 24, color = '#a3e635', className, style }) {
  return (
    <svg className={className} viewBox="0 0 120 100" width={height * 1.2} height={height}
      fill={color} aria-hidden="true" focusable="false" style={{ flex: 'none', ...style }}>{shapes}</svg>
  )
}

/** The lockup at `size` px type: the mark, then "Lift" (follows the theme) and "board" in lime. */
export default function BrandLogo({ size = 34, as: Tag = 'span', className = '', style }) {
  return (
    <Tag className={('brand-lockup ' + className).trim()} dir="ltr" style={{ fontSize: size, ...style }} aria-label={BRAND_SHOWN}>
      <svg className="brand-lockup-mark xq-mark" viewBox="0 0 120 100" aria-hidden="true" focusable="false">{shapes}</svg>
      <span className="brand-lockup-open" aria-hidden="true">Lift</span><span className="brand-lockup-gym" aria-hidden="true">board</span>{IS_BETA && <span className="beta-pill brand-beta" aria-hidden="true">{t('Beta')}</span>}
    </Tag>
  )
}
