// Lays out the Liftboard Discord server: roles, categories, channels, permissions, the welcome,
// rules and role-picker messages, and Community mode. Safe to run again: it finds what exists by
// name (or by the ids it saved) and only creates or updates what is missing.
//   node setup.js
import { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits as P, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js'
import { CFG, ROLES, CATEGORIES, loadState, saveState } from './lib.js'

const client = new Client({ intents: [GatewayIntentBits.Guilds] })
await client.login(CFG.token)
await new Promise(r => client.once('clientReady', r))
const guild = await client.guilds.fetch(CFG.guildId)
const state = loadState()
state.roles ||= {}; state.channels ||= {}; state.messages ||= {}
const log = (...a) => console.log(...a)

/* ---------- roles ---------- */
await guild.roles.fetch()
for (const def of ROLES) {
  let role = guild.roles.cache.get(state.roles[def.key]) || guild.roles.cache.find(r => r.name === def.name)
  const data = { name: def.name, colors: { primaryColor: def.color }, hoist: !!def.hoist, mentionable: !!def.mentionable, permissions: (def.perms || []).map(p => P[p]) }
  if (!role) { role = await guild.roles.create({ ...data, reason: 'Liftboard server layout' }); log('role +', def.name) }
  else await role.edit(data)
  state.roles[def.key] = role.id
}
// Keep the bot's own role above the roles it hands out, so it can give them.
const me = await guild.members.fetchMe()
const botRole = me.roles.botRole
if (botRole) {
  const top = Math.max(...ROLES.map(d => guild.roles.cache.get(state.roles[d.key])?.position || 0))
  if (botRole.position <= top) await botRole.setPosition(top + 1).catch(e => log('could not lift the bot role:', e.message))
}
saveState(state)

/* ---------- channels ---------- */
const everyone = guild.roles.everyone.id
const team = state.roles.team
const overwrites = kind => {
  if (kind === 'readonly') return [
    { id: everyone, deny: [P.SendMessages, P.CreatePublicThreads, P.CreatePrivateThreads, P.SendMessagesInThreads], allow: [P.ViewChannel, P.ReadMessageHistory, P.AddReactions] },
    { id: team, allow: [P.SendMessages] },
  ]
  if (kind === 'private') return [
    { id: everyone, deny: [P.ViewChannel] },
    { id: team, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory] },
  ]
  return [{ id: everyone, allow: [P.ViewChannel] }]
}
const TYPE = { text: ChannelType.GuildText, readonly: ChannelType.GuildText, private: ChannelType.GuildText, forum: ChannelType.GuildForum, voice: ChannelType.GuildVoice }

let chans = await guild.channels.fetch()
const byName = (name, type) => chans.find(c => c && c.name === name && (type == null || c.type === type))
for (const [ci, cat] of CATEGORIES.entries()) {
  let category = chans.get(state.channels['cat:' + cat.key]) || byName(cat.name, ChannelType.GuildCategory)
  const catPerms = cat.key === 'team' ? overwrites('private') : [{ id: everyone, allow: [P.ViewChannel] }]
  if (!category) { category = await guild.channels.create({ name: cat.name, type: ChannelType.GuildCategory, permissionOverwrites: catPerms }); log('category +', cat.name) }
  else await category.edit({ name: cat.name, permissionOverwrites: catPerms })
  await category.setPosition(ci).catch(() => {})
  state.channels['cat:' + cat.key] = category.id
  for (const [i, def] of cat.channels.entries()) {
    const type = TYPE[def.kind]
    let ch = chans.get(state.channels[def.key]) || byName(def.name, type) || (def.adopt && byName(def.adopt, type))
    const data = { name: def.name, parent: category.id, permissionOverwrites: overwrites(def.kind), ...(def.topic && type !== ChannelType.GuildVoice ? { topic: def.topic } : {}) }
    if (type === ChannelType.GuildForum && def.tags) data.availableTags = def.tags.map(name => ({ name }))
    if (!ch) { ch = await guild.channels.create({ ...data, type }); log('channel +', def.name) }
    else {
      // A forum keeps the ids of tags it already has; only missing ones are added.
      if (data.availableTags && ch.availableTags) data.availableTags = [...ch.availableTags, ...data.availableTags.filter(t => !ch.availableTags.some(a => a.name === t.name))]
      await ch.edit(data)
    }
    await ch.setPosition(i).catch(() => {})
    state.channels[def.key] = ch.id
  }
  saveState(state)
}
// The empty default categories ("Text Channels", "Voice Channels") go once nothing is left in them.
chans = await guild.channels.fetch()
for (const name of ['Text Channels', 'Voice Channels']) {
  const c = byName(name, ChannelType.GuildCategory)
  if (c && !chans.some(x => x && x.parentId === c.id)) { await c.delete('Liftboard server layout'); log('category -', name) }
}

/* ---------- Community mode: real announcement channel, rules, welcome screen ---------- */
const g = await guild.fetch()
if (!g.features.includes('COMMUNITY')) {
  try {
    await client.rest.patch(`/guilds/${guild.id}`, { body: {
      verification_level: 1, explicit_content_filter: 2,
      rules_channel_id: state.channels.rules, public_updates_channel_id: state.channels.modlog,
      features: [...g.features, 'COMMUNITY'],
    } })
    log('community mode on')
  } catch (e) { log('community mode not turned on:', e.message) }
}
const g2 = await guild.fetch()
await client.rest.patch(`/guilds/${guild.id}`, { body: {
  system_channel_id: state.channels.general, system_channel_flags: 0b0110,   // join messages on; boost messages and setup tips off
  description: 'The community around Liftboard: log your lifts and meals, climb the board with friends, and let your AI do the typing.',
} }).catch(e => log('guild settings:', e.message))
if (g2.features.includes('COMMUNITY')) {
  const ann = await guild.channels.fetch(state.channels.announcements)
  if (ann.type !== ChannelType.GuildAnnouncement) await ann.setType(ChannelType.GuildAnnouncement).then(() => log('announcements is an announcement channel')).catch(e => log('announcement type:', e.message))
  await client.rest.patch(`/guilds/${guild.id}/welcome-screen`, { body: {
    enabled: true, description: 'Lift more when your friends can see it.',
    welcome_channels: [
      { channel_id: state.channels.welcome, description: 'Start here: what Liftboard is', emoji_name: '👋' },
      { channel_id: state.channels.roles, description: 'Pick your roles', emoji_name: '🎛️' },
      { channel_id: state.channels.general, description: 'Say hi', emoji_name: '💬' },
      { channel_id: state.channels.help, description: 'Get help with the app', emoji_name: '🆘' },
    ],
  } }).catch(e => log('welcome screen:', e.message))
}
saveState(state)

/* ---------- the standing messages ---------- */
async function standing(key, channelKey, payload) {
  const ch = await guild.channels.fetch(state.channels[channelKey])
  const old = state.messages[key] && await ch.messages.fetch(state.messages[key]).catch(() => null)
  if (old) await old.edit(payload)
  else { const m = await ch.send(payload); state.messages[key] = m.id; log('message +', key) }
  saveState(state)
}
const c = k => `<#${state.channels[k]}>`

await standing('welcome', 'welcome', { embeds: [
  new EmbedBuilder().setColor(CFG.lime).setTitle('Welcome to Liftboard 🏋️')
    .setURL(CFG.site)
    .setDescription([
      'Liftboard is a free, open-source app to **log your workouts and meals**, **climb a weekly board with your friends**, and let **your AI assistant** (Claude, ChatGPT or Gemini) do the typing for you.',
      '',
      `**Get started:** open ${CFG.site}, create a profile with a passkey, and add it to your home screen.`,
    ].join('\n')),
  new EmbedBuilder().setColor(CFG.ink).setTitle('Find your way around').setDescription([
    `${c('announcements')} news, ${c('changelog')} every release`,
    `${c('roles')} pick roles (pings, beta tester, developer)`,
    `${c('general')} chat, ${c('wins')} show off a PR`,
    `${c('diet')} food and supplements, ${c('ai')} AI tips and prompts`,
    `${c('help')} stuck with the app? ${c('bugs')} report a bug`,
    `${c('ideas')} ideas, ${c('devchat')} build Liftboard with us`,
  ].join('\n')),
] })

await standing('rules', 'rules', { embeds: [
  new EmbedBuilder().setColor(CFG.lime).setTitle('Rules').setDescription([
    '**1. Be kind.** Every body and every level is welcome. No shaming, no harassment.',
    '**2. No medical advice as fact.** Share what worked for you; see a professional for injuries.',
    '**3. Keep it on topic.** Use the right channel; off-topic goes in #off-topic.',
    '**4. No spam or self-promotion** without asking the Team first.',
    '**5. Keep private things private.** Don\'t post other people\'s data, and never post your passkeys, tokens or passwords.',
    '**6. Bugs go in the forum**, one post per bug, so nothing gets lost.',
    '',
    'The Team may remove posts or members that break these. Questions? Ask in #help.',
  ].join('\n')),
] })

const selfRoles = ROLES.filter(r => r.self)
await standing('roles', 'roles', {
  embeds: [new EmbedBuilder().setColor(CFG.lime).setTitle('Pick your roles')
    .setDescription('Tap a button to add the role, tap again to remove it.\n\n' + selfRoles.map(r => `${r.emoji} **${r.blurb}**`).join('\n'))],
  components: [new ActionRowBuilder().addComponents(selfRoles.map(r =>
    new ButtonBuilder().setCustomId('role:' + r.key).setLabel(r.name).setEmoji(r.emoji).setStyle(ButtonStyle.Secondary)))],
})

log('done')
await client.destroy()
