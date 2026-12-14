// Linking a Discord member to their own Liftboard account, and acting for them.
//
// It is the same sign-in an AI connector uses (api/oauth.js): the bot registers once as an OAuth
// client, /link sends the member to Liftboard's consent page (PKCE), and the callback at
// SITE/discord/callback (host nginx → this process on 127.0.0.1:8795) swaps the code for a scoped ogt_
// token with a refresh token. Every command then calls the Liftboard MCP endpoint with that
// member's own token, so the bot can only see and change what that member allowed, and the member
// can revoke it in Liftboard (Settings → Connect your AI) or with /unlink.
//
// Tokens live in LINKS_FILE (mode 600, the deploy user's), never in the repository or a log.
import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { CFG, loadState, saveState } from './lib.js'

const LINKS_FILE = process.env.LINKS_FILE || path.join(path.dirname(CFG.stateFile), 'links.json')
const CALLBACK = CFG.site + '/discord/callback'
const PORT = Number(process.env.LINK_PORT || 8795)
const SCOPE = 'workouts:apply plans:apply bodyweight:apply measurements:apply notes:view nutrition:apply friends:view offline_access'
const PENDING_MS = 15 * 60 * 1000

const b64url = buf => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const rnd = (n = 32) => b64url(crypto.randomBytes(n))

/* ---------- stored links ---------- */
let links = {}
try { links = JSON.parse(fs.readFileSync(LINKS_FILE, 'utf8')) } catch { links = {} }
function saveLinks() {
  fs.mkdirSync(path.dirname(LINKS_FILE), { recursive: true })
  const tmp = LINKS_FILE + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(links), { mode: 0o600 })
  fs.renameSync(tmp, LINKS_FILE)
}
export const isLinked = uid => !!links[uid]
export const linkedCount = () => Object.keys(links).length

/* ---------- the OAuth client (registered once) ---------- */
async function clientId() {
  const st = loadState()
  if (st.oauthClient?.redirect === CALLBACK) return st.oauthClient.id
  const r = await fetch(CFG.site + '/api/oauth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Liftboard Discord bot', redirect_uris: [CALLBACK], grant_types: ['authorization_code', 'refresh_token'] }),
  })
  const body = await r.json()
  if (!r.ok) throw new Error('could not register with Liftboard: ' + (body.error_description || body.error || r.status))
  st.oauthClient = { id: body.client_id, redirect: CALLBACK }
  saveState(st)
  return body.client_id
}

async function tokenRequest(form) {
  const r = await fetch(CFG.site + '/api/oauth/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString(),
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(body.error_description || body.error || 'token request failed'), { code: body.error })
  return body
}
const keep = (uid, t, extra = {}) => {
  links[uid] = { ...links[uid], ...extra, access: t.access_token, refresh: t.refresh_token || links[uid]?.refresh, exp: t.expires_in ? Date.now() + t.expires_in * 1000 : null }
  saveLinks()
}

/* ---------- /link ---------- */
const pending = new Map()   // state → { uid, verifier, at, onDone }
/** The consent address for Discord user `uid`; `onDone(ok, text)` runs when they come back. */
export async function startLink(uid, onDone) {
  for (const [k, v] of pending) if (Date.now() - v.at > PENDING_MS) pending.delete(k)
  const id = await clientId()
  const verifier = rnd(48)
  const state = rnd(24)
  pending.set(state, { uid, verifier, at: Date.now(), onDone })
  const q = new URLSearchParams({
    response_type: 'code', client_id: id, redirect_uri: CALLBACK, state, scope: SCOPE,
    code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
    resource: CFG.site + '/mcp',
  })
  return CFG.site + '/api/oauth/authorize?' + q
}

export async function unlink(uid) {
  const l = links[uid]
  if (!l) return false
  for (const token of [l.refresh, l.access].filter(Boolean)) {
    await fetch(CFG.site + '/api/oauth/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token, client_id: await clientId() }).toString() }).catch(() => {})
  }
  delete links[uid]; saveLinks()
  return true
}

const page = (title, text) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font:17px/1.5 system-ui,sans-serif;background:#C6F432;color:#0C0E12;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;box-sizing:border-box}main{max-width:420px;background:#fff;border:2px solid #0C0E12;border-radius:20px;padding:28px}h1{margin:0 0 8px;font-size:26px}</style>
<main><h1>${title}</h1><p>${text}</p></main>`

/** The callback server: only GET /discord/callback, only on the loopback. */
export function startCallbackServer() {
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    const send = (status, title, text) => { res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' }); res.end(page(title, text)) }
    if (req.method !== 'GET' || u.pathname !== '/discord/callback') return send(404, 'Not found', 'Nothing here.')
    const p = pending.get(u.searchParams.get('state') || '')
    if (!p || Date.now() - p.at > PENDING_MS) return send(400, 'Link expired', 'That link is old or was already used. Run <b>/link</b> in Discord again.')
    pending.delete(u.searchParams.get('state'))
    if (u.searchParams.get('error')) { p.onDone?.(false, 'You did not allow it, so nothing was linked.'); return send(200, 'Not linked', 'Nothing was linked. You can close this tab.') }
    try {
      const t = await tokenRequest({ grant_type: 'authorization_code', code: u.searchParams.get('code') || '', redirect_uri: CALLBACK, client_id: await clientId(), code_verifier: p.verifier })
      keep(p.uid, t, { linkedAt: Date.now() })
      p.onDone?.(true, '✅ Your Liftboard is linked. Try **/today**, **/water**, **/food** or **/lift**.')
      send(200, 'Linked ✅', 'Your Liftboard is connected to Discord. You can close this tab and go back to Discord.')
    } catch (e) {
      p.onDone?.(false, 'Linking failed: ' + e.message)
      send(500, 'Something went wrong', 'Linking failed. Run <b>/link</b> in Discord to try again.')
    }
  })
  srv.on('error', e => console.error('link callback server:', e.message))   // the bot keeps running without it
  srv.listen(PORT, '127.0.0.1', () => console.log('link callback on 127.0.0.1:' + PORT))
  return srv
}

/* ---------- who is who ---------- */
/** The Liftboard user id behind a linked Discord member (asked once, then kept). */
export async function lbIdOf(uid) {
  if (!links[uid]) return null
  if (links[uid].lbId) return links[uid].lbId
  const r = await tool(uid, 'list_friends', {})
  const id = r?.me?.user?.id || null
  if (id) { links[uid].lbId = id; saveLinks() }
  return id
}
/** The Discord member linked to Liftboard user `lbId`, if any. */
export const discordOf = lbId => Object.entries(links).find(([, l]) => l.lbId === lbId)?.[0] || null

/* ---------- acting for a member ---------- */
async function accessFor(uid) {
  const l = links[uid]
  if (!l) throw Object.assign(new Error('not linked'), { code: 'NOT_LINKED' })
  if (l.exp && Date.now() > l.exp - 60000) {
    if (!l.refresh) { delete links[uid]; saveLinks(); throw Object.assign(new Error('link expired'), { code: 'NOT_LINKED' }) }
    try { keep(uid, await tokenRequest({ grant_type: 'refresh_token', refresh_token: l.refresh, client_id: await clientId() })) }
    catch (e) { if (e.code === 'invalid_grant') { delete links[uid]; saveLinks(); throw Object.assign(new Error('link revoked'), { code: 'NOT_LINKED' }) } throw e }
  }
  return links[uid].access
}

/** Calls Liftboard tool `name` for Discord user `uid`; returns the tool's JSON answer. */
export async function tool(uid, name, args = {}) {
  const token = await accessFor(uid)
  const r = await fetch(CFG.site + '/mcp', {
    method: 'POST', signal: AbortSignal.timeout(20000),
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  if (r.status === 401) { delete links[uid]; saveLinks(); throw Object.assign(new Error('link revoked'), { code: 'NOT_LINKED' }) }
  const raw = await r.text()
  const msg = raw.startsWith('event:') || raw.startsWith('data:') ? JSON.parse(raw.split('\n').find(l => l.startsWith('data:')).slice(5)) : JSON.parse(raw)
  if (msg.error) throw new Error(msg.error.message)
  const text = msg.result?.content?.[0]?.text || ''
  if (msg.result?.isError) throw Object.assign(new Error(text.replace(/^[A-Z_]+: /, '').slice(0, 400)), { code: 'TOOL' })
  try { return JSON.parse(text) } catch { return text }
}
