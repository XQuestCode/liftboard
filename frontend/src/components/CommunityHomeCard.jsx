// xquest: Home card that says there is a Liftboard community and a team that reads feedback.
// Signed in only; × puts it away for three weeks (lib/install.js hide), like the install card.
import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import { hidden, hide } from '../lib/install.js'
import Icon from './Icon.jsx'
import CardHead from './CardHead.jsx'
import { Button } from './ui.jsx'
import { openDiscord, openFeedback } from './Feedback.jsx'
import './xquest-cards.css'

export default function CommunityHomeCard() {
  const user = useStore(s => s.user)
  const [away, setAway] = useState(() => hidden('community'))
  if (!user || away) return null
  const close = () => { hide('community'); setAway(true) }
  return <div className="card xq-install">
    <CardHead icon="brandDiscord" tint="#5865F2" eyebrow={t('Community')}
      title={t('Lift with the Liftboard crowd')}
      sub={t('Get help, compare lifts with friends, and tell us what to build next.')}
      action={<button type="button" className="iconbtn" onClick={close} aria-label={t('Not now')}><Icon name="xmark" /></button>} />
    <div className="xq-actions">
      <Button variant="primary" icon="brandDiscord" onClick={openDiscord}>{t('Join the Discord')}</Button>
      <Button icon="chat" onClick={openFeedback}>{t('Send feedback')}</Button>
    </div>
  </div>
}
