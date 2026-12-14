// xquest: Home card that puts Liftboard on the home screen like an app. Chrome/Edge/Android get
// the browser's own Install dialog; iPhone and iPad (Safari has none) get the two taps to do it.
// Gone once installed or when opened from the icon; × puts it away for three weeks.
import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { MOBILE } from '../lib/mobile.js'
import { useInstall, promptInstall, hidden, hide } from '../lib/install.js'
import Icon from './Icon.jsx'
import CardHead from './CardHead.jsx'
import { Button } from './ui.jsx'
import './xquest-cards.css'

export default function InstallHomeCard() {
  const { canPrompt, installed, platform } = useInstall()
  const [away, setAway] = useState(() => hidden('install'))
  const [steps, setSteps] = useState(false)
  if (MOBILE || installed || away) return null
  // Desktop browsers without a prompt (Firefox, Safari on a Mac) have nothing to offer.
  if (platform === 'desktop' && !canPrompt) return null
  const close = () => { hide('install'); setAway(true) }
  const install = async () => {
    if (canPrompt) { await promptInstall(); return }
    setSteps(s => !s)
  }
  return <div className="card xq-install">
    <CardHead icon="phoneScreen" tint="var(--acc)" eyebrow={t('Get the app')}
      title={t('Put Liftboard on your home screen')}
      sub={platform === 'ios'
        ? t('Opens full screen like an app, stays signed in, and on iPhone it is the only way to get notifications.')
        : t('Opens full screen like an app, and stays signed in.')}
      action={<button type="button" className="iconbtn" onClick={close} aria-label={t('Not now')}><Icon name="xmark" /></button>} />
    {steps && platform === 'ios' && <ol className="xq-steps">
      <li><span>{t('Tap')}</span> <span className="xq-key"><Icon name="share" /> {t('Share')}</span> <span>{t('in Safari’s toolbar')}</span></li>
      <li><span>{t('Choose')}</span> <span className="xq-key"><Icon name="plusCircle" /> {t('Add to Home Screen')}</span></li>
      <li>{t('Tap Add. Open Liftboard from the new icon from now on.')}</li>
    </ol>}
    {steps && platform === 'android' && <ol className="xq-steps">
      <li><span>{t('Tap')}</span> <span className="xq-key"><Icon name="more" /> {t('the menu')}</span> <span>{t('in Chrome')}</span></li>
      <li><span>{t('Choose')}</span> <span className="xq-key"><Icon name="download" /> {t('Install app')}</span> <span>{t('or Add to Home screen')}</span></li>
    </ol>}
    {!(steps && !canPrompt) && <div className="xq-actions">
      <Button variant="primary" icon="download" onClick={install}>{canPrompt ? t('Install') : t('Show me how')}</Button>
    </div>}
  </div>
}
