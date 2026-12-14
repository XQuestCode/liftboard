// xquest: "Send feedback" (Settings → Community, the Home community card). Signed in, it goes to
// the Team's private #feedback channel on Discord through the API (api/xquest/feedback.js); a guest
// is pointed to the Discord instead. The Discord invite and these rows are what "Community" means.
import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { DISCORD_URL } from '../lib/brand.js'
import { platform } from '../lib/install.js'
import { Button, Segmented, TextArea, Row } from './ui.jsx'

export const openDiscord = () => window.open(DISCORD_URL, '_blank', 'noopener')

export function FeedbackSheet({ close }) {
  const user = useStore(s => s.user)
  const [kind, setKind] = useState('idea')
  const [text, setText] = useState('')
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!user) return <>
    <h3>{t('Send feedback')}</h3>
    <p className="muted small" style={{ lineHeight: 1.5 }}>{t('Sign in to send feedback from here, or tell us on Discord in #ideas-and-feedback.')}</p>
    <Button variant="primary" icon="brandDiscord" onClick={openDiscord}>{t('Join the Liftboard Discord')}</Button>
  </>
  const send = async e => {
    e.preventDefault()
    if (text.trim().length < 3 || busy) return
    setBusy(true); setErr('')
    try {
      await api('/api/xquest/feedback', { method: 'POST', body: JSON.stringify({
        kind, text, reply, version: __LIFTBOARD_VERSION__, device: platform() + ' · ' + (navigator.userAgentData?.platform || navigator.platform || ''),
      }) })
      close()
      useUI.getState().toast(t('Thanks! The Liftboard team reads every message.'))
    } catch (x) {
      setErr(x?.data?.code === 'rate' ? t('That is a lot of feedback for one hour, thank you! Try again a bit later.') : (x?.message || t('Could not send it. Try again.')))
      setBusy(false)
    }
  }
  return <form onSubmit={send} noValidate>
    <h3>{t('Send feedback')}</h3>
    <p className="muted small" style={{ marginBottom: 12, lineHeight: 1.5 }}>{t('An idea, something that bugs you, or just hi. It goes straight to the Liftboard team.')}</p>
    <Segmented value={kind} onChange={setKind} options={[
      { value: 'idea', label: t('Idea') }, { value: 'problem', label: t('Problem') }, { value: 'other', label: t('Other') },
    ]} />
    <div style={{ height: 12 }} />
    <TextArea rows={5} maxLength={2000} value={text} onChange={e => setText(e.target.value)} aria-label={t('Your message')}
      placeholder={kind === 'problem' ? t('What did you do, what happened, and what did you expect?') : t('Tell us what you think…')} />
    <div style={{ height: 10 }} />
    <input className="input" maxLength={100} value={reply} onChange={e => setReply(e.target.value)} autoComplete="off"
      placeholder={t('How can we reply? Discord name or e-mail (optional)')} aria-label={t('How can we reply?')} />
    <div style={{ height: 14 }} />
    <Button variant="primary" icon="envelope" type="submit" disabled={busy || text.trim().length < 3}>{busy ? t('Sending…') : t('Send')}</Button>
    {err && <div className="small" role="alert" style={{ color: 'var(--red)', marginTop: 10 }}>{err}</div>}
    <p className="dim small" style={{ marginTop: 14, lineHeight: 1.5 }}>{t('Sent with your name and app version, nothing else. Prefer to talk? Join us on Discord.')}</p>
  </form>
}

export const openFeedback = () => useUI.getState().openSheet(close => <FeedbackSheet close={close} />)

/** The two rows Settings shows under "Community". */
export function CommunityRows() {
  return <>
    <Row icon="brandDiscord" iconTint="#5865F2" title={t('Join the Liftboard Discord')} subtitle={t('Chat, get help, compare lifts with friends')} accessory="chevron" onClick={openDiscord} />
    <Row icon="chat" iconTint="var(--acc)" title={t('Send feedback')} subtitle={t('Ideas and problems go straight to the team')} accessory="chevron" onClick={openFeedback} />
  </>
}
