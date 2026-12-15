// Shared bits of the Liftboard Discord bot: config, saved state, host facts and the server layout.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

export const CFG = {
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.DISCORD_CLIENT_ID,
  guildId: process.env.DISCORD_GUILD_ID,
  site: process.env.SITE_URL || 'https://liftboard.xquest.dev',
  repo: process.env.GITHUB_REPO || 'XQuestCode/liftboard',
  branch: process.env.GITHUB_BRANCH || 'xquest',
  appDir: process.env.LIFTBOARD_DIR || path.join(os.homedir(), 'openGym'),
  stateFile: process.env.STATE_FILE || path.join(os.homedir(), '.local/state/liftboard-discord/state.json'),
  insightsHourUtc: Number(process.env.INSIGHTS_HOUR_UTC ?? 13),
  lime: 0xC6F432, ink: 0x0C0E12, red: 0xE5484D, green: 0x30A46C, amber: 0xF5A623,
}

/* ---------- saved state (channel ids, what was already posted) ---------- */
export function loadState() {
  try { return JSON.parse(fs.readFileSync(CFG.stateFile, 'utf8')) } catch { return {} }
}
export function saveState(s) {
  fs.mkdirSync(path.dirname(CFG.stateFile), { recursive: true })
  const tmp = CFG.stateFile + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2))
  fs.renameSync(tmp, CFG.stateFile)
}

/* ---------- the server's layout ---------- */
// Roles, from the top. `perms` are names of PermissionFlagsBits.
export const ROLES = [
  { key: 'team', name: 'Team', color: 0xC6F432, hoist: true, mentionable: true,
    perms: ['ManageMessages', 'ManageThreads', 'KickMembers', 'ModerateMembers', 'ManageNicknames', 'MentionEveryone', 'ViewAuditLog'] },
  { key: 'developer', name: 'Developer', color: 0x5B8DEF, hoist: true, self: true, emoji: '💻',
    blurb: 'Developer: you build, test or contribute code.' },
  { key: 'beta', name: 'Beta tester', color: 0xF5A623, self: true, emoji: '🧪',
    blurb: 'Beta tester: try new features first and report what breaks.' },
  { key: 'pings', name: 'Announcement pings', color: 0, mentionable: true, self: true, emoji: '📣',
    blurb: 'Announcement pings: get notified for big news.' },
]

// kind: text | readonly | private | forum | voice. `topic` is the channel description.
export const CATEGORIES = [
  { key: 'start', name: '📌 START HERE', channels: [
    { key: 'welcome', name: 'welcome', kind: 'readonly', topic: 'What Liftboard is and how to get going.' },
    { key: 'rules', name: 'rules', kind: 'readonly', topic: 'Be kind, stay on topic, no spam.' },
    { key: 'announcements', name: 'announcements', kind: 'readonly', news: true, topic: 'News about Liftboard. Pick "Announcement pings" in #get-roles to be notified.' },
    { key: 'changelog', name: 'changelog', kind: 'readonly', topic: 'Every Liftboard release, posted by the bot.' },
    { key: 'roles', name: 'get-roles', kind: 'readonly', topic: 'Tap a button to add or remove a role.' },
    { key: 'guides', name: 'guides', kind: 'readonly', topic: 'How do I…? Pick a question from the menu; the answer shows only to you.' },
  ] },
  { key: 'community', name: '💬 COMMUNITY', channels: [
    { key: 'general', name: 'general', kind: 'text', slowmode: 3, topic: 'Say hi and talk training.', adopt: 'general' },
    { key: 'wins', name: 'wins-and-prs', kind: 'text', slowmode: 10, topic: 'New PR? Hit a streak? Show it off.' },
    { key: 'diet', name: 'diet-and-nutrition', kind: 'text', slowmode: 3, topic: 'Food, water, supplements, and how you log them.' },
    { key: 'ai', name: 'ai-coaching', kind: 'text', slowmode: 3, topic: 'Using Claude, ChatGPT or Gemini with Liftboard: prompts and tips.' },
    { key: 'help', name: 'help', kind: 'text', slowmode: 5, topic: 'Stuck? Ask here. Say which phone and browser you use.' },
    { key: 'ideas', name: 'ideas-and-feedback', kind: 'text', slowmode: 10, topic: 'What should Liftboard do next?' },
    { key: 'offtopic', name: 'off-topic', kind: 'text', slowmode: 5, topic: 'Anything else.' },
  ] },
  { key: 'dev', name: '🛠 DEVELOPMENT', channels: [
    { key: 'devchat', name: 'dev-chat', kind: 'text', topic: 'Building Liftboard: code, design, ideas in progress. Source: github.com/XQuestCode/liftboard' },
    { key: 'bugs', name: 'bug-reports', kind: 'forum', slowmode: 120, topic: 'One post per bug: what you did, what happened, what you expected, your phone and browser.',
      tags: ['Bug', 'Confirmed', 'Fixed', 'Can\'t reproduce', 'Question'] },
    { key: 'github', name: 'github-feed', kind: 'readonly', topic: 'New code on Liftboard, posted by the bot.' },
  ] },
  { key: 'team', name: '🔒 TEAM', channels: [
    { key: 'status', name: 'server-status', kind: 'private', topic: 'Uptime, deploys, backups and alerts.' },
    { key: 'insights', name: 'insights', kind: 'private', topic: 'Daily numbers: sign-ups, active users, AI use.' },
    { key: 'feedback', name: 'feedback', kind: 'private', topic: 'Feedback sent from the app (Settings → Send feedback). Reply on Discord or by the contact they left.' },
    { key: 'modlog', name: 'mod-log', kind: 'private', topic: 'Team notes and Discord\'s community updates.' },
  ] },
  { key: 'voice', name: '🔊 VOICE', channels: [
    { key: 'gymfloor', name: 'Gym floor', kind: 'voice', adopt: 'General' },
    { key: 'devhangout', name: 'Dev hangout', kind: 'voice' },
  ] },
]

/* ---------- facts about this machine and the app ---------- */
export async function health() {
  const t0 = Date.now()
  try {
    const r = await fetch(CFG.site + '/api/health', { signal: AbortSignal.timeout(10000), headers: { 'cache-control': 'no-cache' } })
    const body = await r.json().catch(() => ({}))
    return { ok: r.ok && body.ok === true, status: r.status, ms: Date.now() - t0, users: body.users ?? null }
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - t0, error: e.name === 'TimeoutError' ? 'timed out' : e.message }
  }
}

/** The AI connector (MCP) answers: without a token it must say 401, anything else means it is down. */
export async function mcpUp() {
  try {
    const r = await fetch(CFG.site + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}', signal: AbortSignal.timeout(10000) })
    return r.status === 401
  } catch { return false }
}

export async function appStats(days = 30) {
  // The api container that serves now: blue or green (scripts/xquest-bluegreen.sh), named by scripts/xquest-api.sh.
  const api = (await run(CFG.appDir + '/scripts/xquest-api.sh', [], { cwd: CFG.appDir, timeout: 10000 })).stdout.trim()
  const { stdout } = await run('docker', ['exec', '-i', api, 'node', 'xquest/stats.js', String(days)], { cwd: CFG.appDir, timeout: 30000 })
  return JSON.parse(stdout)
}

export async function backupInfo() {
  try {
    const { stdout } = await run('systemctl', ['show', 'liftboard-backup.service', '-p', 'Result', '-p', 'ExecMainExitTimestamp', '-p', 'ExecMainStatus'], { timeout: 5000 })
    const kv = Object.fromEntries(stdout.trim().split('\n').map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
    const at = kv.ExecMainExitTimestamp ? Date.parse(kv.ExecMainExitTimestamp.replace(/ [A-Z]+$/, 'Z').replace(/^\w+ /, '').replace(' ', 'T')) : NaN
    return { ok: kv.Result === 'success' && kv.ExecMainStatus === '0', result: kv.Result, at: Number.isFinite(at) ? at : null }
  } catch { return { ok: false, result: 'unknown', at: null } }
}

export async function hostInfo() {
  const st = await fs.promises.statfs('/')
  const diskUsed = 1 - st.bavail / st.blocks
  let version = null
  try { version = JSON.parse(fs.readFileSync(path.join(CFG.appDir, 'frontend/liftboard.json'), 'utf8')).version } catch { /* none */ }
  return {
    diskUsedPct: Math.round(diskUsed * 100), diskFreeGb: Math.round(st.bavail * st.bsize / 1e9),
    memUsedPct: Math.round((1 - os.freemem() / os.totalmem()) * 100), load: os.loadavg()[0].toFixed(2),
    uptimeDays: (os.uptime() / 86400).toFixed(1), version,
  }
}

export async function github(pathname) {
  const r = await fetch('https://api.github.com/repos/' + CFG.repo + pathname, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'liftboard-discord-bot' }, signal: AbortSignal.timeout(15000),
  })
  if (!r.ok) throw new Error('GitHub ' + r.status)
  return r.json()
}

export const ago = ms => {
  const s = Math.round((Date.now() - ms) / 1000)
  if (s < 90) return `${s}s ago`
  if (s < 5400) return `${Math.round(s / 60)} min ago`
  if (s < 129600) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} days ago`
}
