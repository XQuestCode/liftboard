// The owner's feedback and ideas, tracked in #ideas-and-feedback (REST only, no bot start needed).
// Each item is one message with a short key; when it ships, the message is crossed out and says
// where it landed. Message ids live in feedback-log.json beside the bot's state.json (a file of its
// own, so this never races the running bot's writes).
//
//   node feedback-log.js add <key> "<title>" "<details>"
//   node feedback-log.js status <key> "<where it is, e.g. On the beta: dev.liftboard.xquest.dev>"
//   node feedback-log.js done <key> "<where it shipped, e.g. Liftboard 1.5.0>"
//   node feedback-log.js list
//
// FEEDBACK_CHANNEL=bugs files the item as its own post in the #bugs forum instead (one post per
// bug, as the server's rules ask), and FEEDBACK_IMAGE=<path> attaches a screenshot to it.
// FEEDBACK_CHANNEL=premium logs it in the private channel instead (owner, bot and one member).
import fs from 'node:fs'
import path from 'node:path'
import { REST } from 'discord.js'
import { CFG, loadState } from './lib.js'

const FILE = path.join(path.dirname(CFG.stateFile), 'feedback-log.json')
const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch { return {} } }
const write = v => { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(v, null, 2)); fs.renameSync(FILE + '.tmp', FILE) }

const [cmd, key, a, b] = process.argv.slice(2)
const log = read()
if (cmd === 'list') { for (const [k, v] of Object.entries(log)) console.log(`${v.done ? '✅' : '⬜'} ${k}  ${v.title}${v.status ? '  (' + v.status + ')' : ''}`); process.exit(0) }
if (!['add', 'status', 'done'].includes(cmd) || !key) { console.error('usage: node feedback-log.js add|status|done <key> ...  |  list'); process.exit(2) }

const where = ['bugs', 'premium'].includes(process.env.FEEDBACK_CHANNEL) ? process.env.FEEDBACK_CHANNEL : 'ideas'
// The private channel's id is kept beside the state, never in the repo (premium-channel.json).
const privateChannel = () => { try { return JSON.parse(fs.readFileSync(path.join(path.dirname(CFG.stateFile), 'premium-channel.json'), 'utf8')).channel } catch { return null } }
const channel = where === 'premium' ? privateChannel() : loadState().channels?.[where]
if (!channel) { console.error(`no #${where} channel in state.json`); process.exit(1) }
const rest = new REST().setToken(CFG.token)

const embed = v => ({
  color: v.done ? CFG.green : CFG.amber,
  title: (v.done ? '✅ ~~' + v.title + '~~' : (v.where === 'bugs' ? '🐞 ' : '💡 ') + v.title).slice(0, 256),
  description: (v.done ? '~~' + v.details + '~~' : v.details).slice(0, 3500),
  fields: [{ name: v.done ? 'Done' : 'Status', value: (v.done ? v.done : v.status || 'To do').slice(0, 1000) }],
  footer: { text: (v.where === 'bugs' ? 'Bug · ' : v.where === 'premium' ? 'Premium · ' : 'Feedback · ') + key },
  timestamp: new Date(v.at).toISOString(),
})

if (cmd === 'add') {
  if (log[key]) { console.error('already logged:', key); process.exit(1) }
  if (!a) { console.error('a title is needed'); process.exit(2) }
  const v = { title: a, details: b || '', at: Date.now(), status: null, done: null, ...(where !== 'ideas' ? { where } : {}) }
  const img = process.env.FEEDBACK_IMAGE
  const files = img ? [{ name: 'screenshot' + (path.extname(img) || '.png'), data: fs.readFileSync(img) }] : undefined
  if (where === 'bugs') {
    // A forum: the post is a thread whose first message is the embed; its id is the thread's.
    const th = await rest.post(`/channels/${channel}/threads`, { body: { name: a.slice(0, 100), message: { embeds: [embed(v)], allowed_mentions: { parse: [] } } }, files })
    log[key] = { ...v, id: th.id, thread: th.id }
  } else {
    const m = await rest.post(`/channels/${channel}/messages`, { body: { embeds: [embed(v)], allowed_mentions: { parse: [] } }, files })
    log[key] = { ...v, id: m.id }
  }
} else {
  const v = log[key]
  if (!v) { console.error('unknown key', key); process.exit(1) }
  if (cmd === 'status') v.status = a || null
  else v.done = a || 'Done'
  await rest.patch(`/channels/${v.thread || (v.where === 'premium' ? privateChannel() : channel)}/messages/${v.id}`, { body: { embeds: [embed(v)] } })
}
write(log)
console.log(cmd, key, 'ok')
