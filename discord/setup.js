// Lays out the Liftboard Discord server: roles, categories, channels, permissions, the welcome,
// rules and role-picker messages, and Community mode. Safe to run again: it finds what exists by
// name (or by the ids it saved) and only creates or updates what is missing.
//   node setup.js
import fs from 'node:fs'
import { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits as P, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js'
import { CFG, ROLES, CATEGORIES, loadState, saveState } from './lib.js'
import { guidesMessage } from './guides.js'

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
    const data = { name: def.name, parent: category.id, permissionOverwrites: overwrites(def.kind), ...(def.topic && type !== ChannelType.GuildVoice ? { topic: def.topic } : {}), ...(def.slowmode ? { rateLimitPerUser: def.slowmode } : {}) }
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
      { channel_id: state.channels.guides, description: 'How do I…? Step-by-step guides', emoji_name: '📖' },
      { channel_id: state.channels.help, description: 'Get help with the app', emoji_name: '🆘' },
    ],
  } }).catch(e => log('welcome screen:', e.message))
}
saveState(state)


/* ---------- safe for anyone to join ---------- */
// What every member may do: talk, react, attach, use commands and voice. No @everyone pings, no
// managing anything, no private threads; the Team role adds moderation on top.
const MEMBER_PERMS = ['ViewChannel', 'SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'ReadMessageHistory', 'AddReactions',
  'EmbedLinks', 'AttachFiles', 'UseExternalEmojis', 'UseApplicationCommands', 'CreateInstantInvite', 'ChangeNickname',
  'Connect', 'Speak', 'UseVAD', 'Stream', 'RequestToSpeak']
await guild.roles.everyone.setPermissions(MEMBER_PERMS.map(p => P[p]), 'Liftboard: member permissions')
await client.rest.patch(`/guilds/${guild.id}`, { body: {
  verification_level: 2,                 // a verified email and a Discord account older than 5 minutes
  explicit_content_filter: 2,            // scan images from everyone
  default_message_notifications: 1,      // only @mentions notify, so a busy server does not buzz everyone
  safety_alerts_channel_id: state.channels.modlog,
  name: 'Liftboard',
  icon: 'data:image/png;base64,' + fs.readFileSync(new URL('../frontend/public/icon-512.png', import.meta.url)).toString('base64'),
} }).then(() => log('security levels, icon set')).catch(e => log('guild security:', e.message))

// AutoMod: Discord blocks these before anyone sees them, and tells the Team in #mod-log.
const alert = { type: 2, metadata: { channel_id: state.channels.modlog } }
const block = msg => ({ type: 1, metadata: { custom_message: msg } })
const AUTOMOD = [
  { name: 'Liftboard: spam', trigger_type: 3, actions: [block('That looked like spam, so it was not posted.'), alert] },
  { name: 'Liftboard: mass mentions', trigger_type: 5, trigger_metadata: { mention_total_limit: 5, mention_raid_protection_enabled: true },
    actions: [block('Too many mentions in one message.'), alert, { type: 3, metadata: { duration_seconds: 600 } }] },
  { name: 'Liftboard: slurs and sexual content', trigger_type: 4, trigger_metadata: { presets: [2, 3] }, actions: [block('That is not allowed here (see #rules).'), alert] },
  { name: 'Liftboard: invites and scams', trigger_type: 1, trigger_metadata: {
      keyword_filter: ['*discord.gg/*', '*discord.com/invite/*', '*discordapp.com/invite/*', 'free nitro', 'nitro for free', '*steamcommunnity*', '*steamcomunity*', 'airdrop', 'crypto giveaway'],
      regex_patterns: ['(?i)\\b(dm|message) me for (signals|investment|profit)'],
    }, actions: [block('Invite links and giveaway or crypto offers are not allowed here.'), alert, { type: 3, metadata: { duration_seconds: 3600 } }],
    exempt_roles: [state.roles.team] },
]
const existing = await client.rest.get(`/guilds/${guild.id}/auto-moderation/rules`)
for (const rule of AUTOMOD) {
  const body = { ...rule, event_type: 1, enabled: true, exempt_roles: rule.exempt_roles || [] }
  const have = existing.find(r => r.name === rule.name)
  try {
    if (have) await client.rest.patch(`/guilds/${guild.id}/auto-moderation/rules/${have.id}`, { body: { name: body.name, event_type: 1, trigger_metadata: body.trigger_metadata, actions: body.actions, enabled: true, exempt_roles: body.exempt_roles } })
    else { await client.rest.post(`/guilds/${guild.id}/auto-moderation/rules`, { body }); log('automod +', rule.name) }
  } catch (e) { log('automod', rule.name + ':', e.message) }
}

// The bot wears the app's icon and banner and says what it does on its profile.
const iconData = 'data:image/png;base64,' + fs.readFileSync(new URL('../frontend/public/icon-512.png', import.meta.url)).toString('base64')
const bannerData = 'data:image/png;base64,' + fs.readFileSync(new URL('./assets/banner.png', import.meta.url)).toString('base64')
await client.rest.patch('/users/@me', { body: { avatar: iconData, banner: bannerData } }).catch(e => log('bot profile:', e.message))
await client.rest.patch('/applications/@me', { body: {
  icon: iconData, tags: ['fitness', 'gym', 'nutrition', 'leaderboard', 'tracker'],
  description: 'Liftboard\'s own bot. /link your account, then log food, water, weight and lifts, see your day with /today, and compete with friends: /compare (you vs a friend) and /board (a leaderboard for one lift). liftboard.xquest.dev',
} }).catch(e => log('bot description:', e.message))
// Not settable by a bot: the privacy policy (discord/PRIVACY.md) and terms links go in the Developer Portal.

/* ---------- onboarding: new members pick what they are here for ---------- */
// New prompts and options need ids of their own: snowflakes made from the clock and a counter.
let seq = 0n
const sid = () => String(((BigInt(Date.now()) - 1420070400000n) << 22n) + (seq++))
const opt = (title, description, emoji, roleKeys = [], channelKeys = []) => ({ id: sid(), title, description, emoji: { name: emoji },
  role_ids: roleKeys.map(k => state.roles[k]).filter(Boolean), channel_ids: channelKeys.map(k => state.channels[k]).filter(Boolean) })
await client.rest.put(`/guilds/${guild.id}/onboarding`, { body: {
  enabled: true, mode: 0,
  default_channel_ids: ['welcome', 'rules', 'announcements', 'changelog', 'roles', 'guides', 'general', 'wins', 'help', 'ideas', 'offtopic'].map(k => state.channels[k]),
  prompts: [
    { id: sid(), type: 0, title: 'What brings you to Liftboard?', single_select: false, required: false, in_onboarding: true, options: [
      opt('I lift', 'Training, PRs and streaks', '🏋️', [], ['wins']),
      opt('I track my diet', 'Food, water, supplements', '🥗', [], ['diet']),
      opt('I use AI with it', 'Claude, ChatGPT or Gemini', '🤖', [], ['ai']),
      opt('I build things', 'Code, design, testing', '💻', ['developer'], ['devchat', 'bugs', 'github']),
    ] },
    { id: sid(), type: 0, title: 'Stay in the loop?', single_select: false, required: false, in_onboarding: true, options: [
      opt('Ping me for big news', 'Announcement pings role', '📣', ['pings']),
      opt('Let me test new features', 'Beta tester role', '🧪', ['beta'], ['bugs']),
    ] },
  ],
} }).then(() => log('onboarding on')).catch(e => log('onboarding:', e.message))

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
      '',
      '**Use Liftboard from Discord:** type `/link` to connect your account, then `/today`, `/food`, `/water`, `/weight`, `/lift`, `/supplement`, `/lastworkout` and `/friends`. Compete with `/compare` (you vs a friend) and `/board` (a leaderboard for one lift). Only you see your own data; nothing is posted unless you press Share.',
    ].join('\n')),
  new EmbedBuilder().setColor(CFG.ink).setTitle('Find your way around').setDescription([
    `${c('announcements')} news, ${c('changelog')} every release`,
    `${c('guides')} how do I…? step-by-step answers`,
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

await standing('guides', 'guides', guidesMessage(c))

log('done')
await client.destroy()
