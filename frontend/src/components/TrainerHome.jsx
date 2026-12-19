// xquest: a trainer's two ways into the dashboard from Home (lib/trainer-home.js): the card at the
// top, always there for a trainer or gym lead, and the Clients icon beside the bell, with a dot when
// someone needs a look or wants to connect. Nothing at all for everyone else.
import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { useTrainerHome } from '../lib/trainer-home.js'
import Icon from './Icon.jsx'

/** The card's second line: the counts that are known, in a few words. */
export function cardLine({ people, needs, requests }) {
  if (people == null) return t('The people you train, and how they are doing')
  if (!people && !requests) return t('Nobody connected yet. Try a demo member.')
  const parts = []
  if (people) parts.push(people === 1 ? t('1 person') : t('{0} people', people))
  if (needs) parts.push(needs === 1 ? t('1 needs a look') : t('{0} need a look', needs))
  if (requests) parts.push(requests === 1 ? t('1 wants to connect') : t('{0} want to connect', requests))
  return parts.join(' · ')
}

export function TrainerCard() {
  const nav = useNavigate()
  const s = useTrainerHome()
  if (!s.on) return null
  return <button className="tr-notice tr-home" onClick={() => nav('/trainer')} data-testid="trainer-card">
    <span className="tr-inbox-i" style={{ '--tint': 'var(--orange)' }}><Icon name="clipboard" />{s.attention && <span className="tab-dot" aria-hidden="true" />}</span>
    <span className="tr-notice-t"><span className="tr-home-h">{t('Your clients')}</span><span className="tr-home-s">{cardLine(s)}</span></span>
    <Icon name="chevronRight" className="tr-row-c" />
  </button>
}

export function ClientsButton() {
  const nav = useNavigate()
  const s = useTrainerHome()
  if (!s.on) return null
  return <button className="iconbtn" onClick={() => nav('/trainer')} data-testid="clients-btn"
    aria-label={s.attention ? t('Clients') + ', ' + t('someone needs you') : t('Clients')}>
    <Icon name="clipboard" />{s.attention && <span className="tab-dot" aria-hidden="true" />}
  </button>
}
