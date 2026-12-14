// Posts one line to a channel of the Liftboard server without starting the bot (REST only).
// For the host's own scripts, e.g. the backup's OnFailure unit:
//   node notify.js "Nightly backup failed" [channelKey=status] [--ping]
import { REST } from 'discord.js'
import { CFG, loadState } from './lib.js'

const args = process.argv.slice(2)
const ping = args.includes('--ping')
const [text, key = 'status'] = args.filter(a => a !== '--ping')
if (!text) { console.error('usage: node notify.js "<message>" [channelKey] [--ping]'); process.exit(2) }
const state = loadState()
const id = state.channels?.[key]
if (!id) { console.error('unknown channel', key); process.exit(1) }
const team = state.roles?.team
const rest = new REST().setToken(CFG.token)
await rest.post(`/channels/${id}/messages`, { body: {
  content: (ping && team ? `<@&${team}> ` : '') + text.slice(0, 1900),
  allowed_mentions: { roles: ping && team ? [team] : [] },
} })
