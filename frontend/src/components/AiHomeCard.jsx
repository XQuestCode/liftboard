// xquest: Home card that gets a new profile's AI connected. Liftboard is an MCP server with its own
// sign-in (docs/MCP_REMOTE.md): Claude, ChatGPT or Gemini add it as a connector, the user approves
// what it may see and change, and the assistant can then read and log for them. The card shows the
// address to paste and leads to Coach → Use your subscription for the step-by-step. It goes away
// once an assistant is connected (a connector token exists) or for three weeks on ×.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { MOBILE } from '../lib/mobile.js'
import { copyText } from '../lib/clipboard.js'
import { listTokens, mcpAddress } from '../lib/api-tokens.js'
import { connectorsOf } from '../lib/assistants.js'
import { hidden, hide } from '../lib/install.js'
import Icon from './Icon.jsx'
import CardHead from './CardHead.jsx'
import { Button } from './ui.jsx'
import './xquest-cards.css'

export default function AiHomeCard() {
  const user = useStore(s => s.user)
  const config = useStore(s => s.config)
  const toast = useUI(s => s.toast)
  const nav = useNavigate()
  const [away, setAway] = useState(() => hidden('ai'))
  const [connected, setConnected] = useState(null)
  const on = !!(user && config?.mcp) && !MOBILE && !away
  useEffect(() => {
    if (!on) return
    let live = true
    listTokens().then(d => { if (live) setConnected(connectorsOf(d?.tokens).some(tok => tok.used)) }).catch(() => { if (live) setConnected(false) })
    return () => { live = false }
  }, [on])
  if (!on || connected !== false) return null
  const address = mcpAddress()
  const close = () => { hide('ai'); setAway(true) }
  const copy = async () => { if (await copyText(address)) toast(t('Copied')) }
  return <div className="card tap-host xq-ai">
    <CardHead icon="sparkles" tint="var(--purple)" eyebrow={t('Your AI')}
      title={t('Let your AI run Liftboard for you')}
      sub={t('Connect Claude, ChatGPT or Gemini. Tell it what you ate or lifted and it logs it, builds your plan and checks your progress.')}
      open={{ onClick: () => nav('/assistants') }}
      action={<button type="button" className="iconbtn" onClick={close} aria-label={t('Not now')}><Icon name="xmark" /></button>} />
    <div className="xq-addr">
      <code>{address}</code>
      <button type="button" className="iconbtn" onClick={copy} aria-label={t('Copy address')}><Icon name="copy" /></button>
    </div>
    <div className="xq-actions">
      <Button variant="primary" icon="plug" onClick={() => nav('/assistants')}>{t('Connect an AI')}</Button>
    </div>
  </div>
}
