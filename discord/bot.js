// The Liftboard Discord bot: slash commands, role buttons, uptime watch, deploy/backup/disk alerts,
// daily insights and the GitHub feed. Runs on the VPS as the `liftboard-discord` systemd service;
// the server's layout comes from setup.js (channel ids in the state file).
import { Client, GatewayIntentBits, EmbedBuilder, SlashCommandBuilder, PermissionFlagsBits as P, ActivityType, ChannelType, MessageFlags } from 'discord.js'
import { CFG, ROLES, loadState, saveState, health, mcpUp, appStats, backupInfo, hostInfo, github, ago } from './lib.js'
import { MEMBER_COMMANDS, MEMBER_NAMES, onMemberCommand, onMemberAutocomplete, onShareButton, onSharePicture } from './member.js'
import { startCallbackServer, linkedCount } from './link.js'
import { onGuideSelect } from './guides.js'

const state = loadState()
state.seen ||= {}
const save = () => saveState(state)
const intents = [GatewayIntentBits.Guilds, ...(process.env.MEMBERS_INTENT === '1' ? [GatewayIntentBits.GuildMembers] : [])]
const client = new Client({ intents })

const channel = async key => {
  const id = state.channels?.[key]
  return id ? client.channels.fetch(id).catch(() => null) : null
}
async function post(key, payload) {
  const ch = await channel(key)
  if (!ch) return null
  return ch.send(typeof payload === 'string' ? { content: payload } : payload).catch(e => { console.error('post', key, e.message); return null })
}
const teamPing = () => (state.roles?.team ? `<@&${state.roles.team}> ` : '')
const embed = (color, title) => new EmbedBuilder().setColor(color).setTitle(title).setTimestamp()

/* ---------- slash commands ---------- */
const COMMANDS = [
  new SlashCommandBuilder().setName('status').setDescription('Is Liftboard up? Response time, version, server health.'),
  new SlashCommandBuilder().setName('app').setDescription('The Liftboard link, and how to put it on your phone.'),
  new SlashCommandBuilder().setName('changelog').setDescription('What changed in the latest Liftboard release.'),
  new SlashCommandBuilder().setName('stats').setDescription('Team: users, activity, AI use (same as the admin analytics).')
    .addIntegerOption(o => o.setName('days').setDescription('Period in days (default 30)').setMinValue(7).setMaxValue(365))
    .setDefaultMemberPermissions(P.ManageGuild),
  new SlashCommandBuilder().setName('announce').setDescription('Team: post an announcement.')
    .addStringOption(o => o.setName('title').setDescription('Headline').setRequired(true).setMaxLength(200))
    .addStringOption(o => o.setName('message').setDescription('The text (use \\n for a new line)').setRequired(true).setMaxLength(3500))
    .addBooleanOption(o => o.setName('ping').setDescription('Ping the "Announcement pings" role'))
    .addStringOption(o => o.setName('link').setDescription('Optional link'))
    .setDefaultMemberPermissions(P.ManageGuild),
  new SlashCommandBuilder().setName('backup').setDescription('Team: when the last nightly backup ran, and whether it worked.')
    .setDefaultMemberPermissions(P.ManageGuild),
].map(c => c.toJSON())

async function statusEmbed() {
  const [h, host, b, ai] = await Promise.all([health(), hostInfo(), backupInfo(), mcpUp()])
  return embed(h.ok ? CFG.green : CFG.red, h.ok ? '🟢 Liftboard is up' : '🔴 Liftboard is not answering')
    .setURL(CFG.site)
    .addFields(
      { name: 'Response', value: h.ok ? `${h.ms} ms` : (h.error || `HTTP ${h.status}`), inline: true },
      { name: 'AI connector', value: ai ? '🟢 up' : '🔴 down', inline: true },
      { name: 'Version', value: host.version ? `v${host.version}` : '?', inline: true },
      { name: 'Up for', value: `${host.uptimeDays} days`, inline: true },
      { name: 'Disk', value: `${host.diskUsedPct}% used, ${host.diskFreeGb} GB free`, inline: true },
      { name: 'Memory', value: `${host.memUsedPct}% used`, inline: true },
      { name: 'Last backup', value: b.at ? `${b.ok ? '✅' : '❌'} ${ago(b.at)}` : 'none yet', inline: true },
      { name: 'Discord members linked', value: String(linkedCount()), inline: true },
    )
}

const pct = n => (n == null ? '–' : `${n}%`)
async function statsEmbed(days = 30) {
  const r = await appStats(days)
  const t = r.totals
  const last = r.daily.slice(-7)
  const ai = Object.entries(r.aiBy || {}).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ') || 'none yet'
  return embed(CFG.lime, `📊 Liftboard, last ${days} days`)
    .addFields(
      { name: 'Users', value: `${t.users} total\n+${t.new7} this week (prev ${t.prev7})\n+${t.new30} in 30 days`, inline: true },
      { name: 'Active', value: `${t.dau} today\n${t.wau} this week\n${t.mau} this month\nstickiness ${pct(t.stickiness)}`, inline: true },
      { name: 'AI', value: `${t.aiConnected} connected\n${t.aiCalls30} calls / 30 d by ${t.aiUsers30}\n${ai}`, inline: true },
      { name: 'Training', value: `${t.workouts} workouts\n${t.sets} sets\n${t.tonnes} t lifted`, inline: true },
      { name: 'Diet', value: `${t.meals} meals\n${t.waterLogs} water logs\n${t.suppLogs} supplements`, inline: true },
      { name: 'Social', value: `${t.friendships} friendships\n${t.pending} pending\n${t.installed} installed the app`, inline: true },
      { name: 'Adoption', value: r.adoption.map(a => `${a.label}: **${a.users}** (${pct(a.pct)})`).join('\n') },
      { name: 'Last 7 days (sign-ups / active / workouts / meals / AI calls)',
        value: '```\n' + last.map(d => `${d.day.slice(5)}  ${String(d.signups).padStart(3)} ${String(d.active).padStart(4)} ${String(d.workouts).padStart(4)} ${String(d.meals).padStart(4)} ${String(d.aiCalls).padStart(4)}`).join('\n') + '\n```' },
    )
}

async function releaseEmbed(rel) {
  const body = (rel.body || '').replace(/\r/g, '').slice(0, 3800)
  return embed(CFG.lime, `🚀 ${rel.name || rel.tag_name}`).setURL(rel.html_url).setDescription(body || 'No notes.')
    .setTimestamp(new Date(rel.published_at || rel.created_at))
}
const latestRelease = async () => (await github('/releases?per_page=10')).find(r => !r.draft && /^liftboard-v/.test(r.tag_name))

async function onCommand(i) {
  const n = i.commandName
  if (n === 'status') { await i.deferReply(); return i.editReply({ embeds: [await statusEmbed()] }) }
  if (n === 'app') {
    return i.reply({ embeds: [embed(CFG.lime, 'Get Liftboard').setURL(CFG.site).setDescription([
      `Open **${CFG.site}** and create a profile (a passkey: your fingerprint or face, no password).`,
      '', '**iPhone:** Safari → Share → *Add to Home Screen*.', '**Android:** Chrome → ⋮ menu → *Install app* (or *Add to Home screen*).',
      '', 'Then connect your AI in **Settings → Connect your AI** so it can log meals and workouts for you.',
    ].join('\n'))] })
  }
  if (n === 'changelog') {
    await i.deferReply()
    const rel = await latestRelease().catch(() => null)
    return i.editReply(rel ? { embeds: [await releaseEmbed(rel)] } : { content: 'No release found.' })
  }
  if (n === 'stats') {
    await i.deferReply({ flags: i.channelId === state.channels?.insights ? undefined : MessageFlags.Ephemeral })
    return i.editReply({ embeds: [await statsEmbed(i.options.getInteger('days') || 30)] })
  }
  if (n === 'backup') {
    const b = await backupInfo()
    return i.reply({ flags: MessageFlags.Ephemeral, content: b.at ? `${b.ok ? '✅ Worked' : '❌ Failed'} ${ago(b.at)} (${new Date(b.at).toISOString().slice(0, 16).replace('T', ' ')} UTC). Next one tonight around 03:17 UTC.` : 'No backup has run yet.' })
  }
  if (n === 'announce') {
    const ch = await channel('announcements')
    if (!ch) return i.reply({ flags: MessageFlags.Ephemeral, content: 'No announcements channel. Run setup first.' })
    const e = embed(CFG.lime, i.options.getString('title')).setDescription(i.options.getString('message').replace(/\\n/g, '\n'))
      .setFooter({ text: `Posted by ${i.user.displayName || i.user.username}` })
    const link = i.options.getString('link'); if (link && /^https?:\/\//.test(link)) e.setURL(link)
    const ping = i.options.getBoolean('ping') && state.roles?.pings
    const m = await ch.send({ content: ping ? `<@&${state.roles.pings}>` : undefined, embeds: [e], allowedMentions: { roles: ping ? [state.roles.pings] : [] } })
    if (ch.type === ChannelType.GuildAnnouncement) await m.crosspost().catch(() => {})
    return i.reply({ flags: MessageFlags.Ephemeral, content: `Posted in <#${ch.id}>: ${m.url}` })
  }
}

async function onButton(i) {
  const key = i.customId.slice(5)
  const def = ROLES.find(r => r.key === key && r.self)
  const roleId = def && state.roles?.[key]
  if (!roleId) return i.reply({ flags: MessageFlags.Ephemeral, content: 'That role is not set up.' })
  const member = await i.guild.members.fetch(i.user.id)
  if (member.roles.cache.has(roleId)) { await member.roles.remove(roleId); return i.reply({ flags: MessageFlags.Ephemeral, content: `Removed **${def.name}**.` }) }
  await member.roles.add(roleId)
  return i.reply({ flags: MessageFlags.Ephemeral, content: `You now have **${def.name}**. Tap again to remove it.` })
}

const memberCtx = { postWin: payload => post('wins', payload) }
client.on('interactionCreate', async i => {
  try {
    if (i.isAutocomplete()) return await onMemberAutocomplete(i).catch(() => i.respond([]).catch(() => {}))
    if (i.isChatInputCommand() && MEMBER_NAMES.has(i.commandName)) await onMemberCommand(i, memberCtx)
    else if (i.isChatInputCommand()) await onCommand(i)
    else if (i.isButton() && i.customId.startsWith('role:')) await onButton(i)
    else if (i.isButton() && i.customId === 'share:last') await onShareButton(i, memberCtx)
    else if (i.isButton() && i.customId.startsWith('sharepic:')) await onSharePicture(i, memberCtx)
    else if (i.isStringSelectMenu() && i.customId.startsWith('guide:')) await onGuideSelect(i)
  } catch (e) {
    if (e.code !== 'TOOL' && e.code !== 'NOT_LINKED') console.error('interaction', i.commandName || i.customId, e.message)
    const msg = { flags: MessageFlags.Ephemeral, components: [], content: e.code === 'NOT_LINKED' ? 'Your Liftboard link has ended. Run `/link` to connect again.' : e.code === 'TOOL' ? '⚠️ ' + e.message.slice(0, 400) : 'Something went wrong: ' + e.message.slice(0, 300) }
    if (i.deferred || i.replied) i.editReply(msg).catch(() => {}); else i.reply(msg).catch(() => {})
  }
})

client.on('guildMemberAdd', async m => {   // only with MEMBERS_INTENT=1 (Server Members Intent on in the portal)
  await post('general', { content: `Welcome <@${m.id}>! 👋 Start in <#${state.channels.welcome}> and grab roles in <#${state.channels.roles}>.`, allowedMentions: { users: [m.id] } })
})

/* ---------- watchers ---------- */
let down = null, fails = 0
let aiFails = 0
async function watchAi() {
  const up = await mcpUp()
  if (up) { if (aiFails >= 3) await post('status', { embeds: [embed(CFG.green, '🟢 The AI connector is back')] }); aiFails = 0; return }
  if (++aiFails === 3) await post('status', { content: teamPing(), embeds: [embed(CFG.red, '🔴 The AI connector is down').setDescription('Claude, ChatGPT and Gemini cannot reach Liftboard, and the Discord commands fail. Check: `docker compose logs mcp`.')], allowedMentions: { roles: state.roles?.team ? [state.roles.team] : [] } })
}

async function watchHealth() {
  await watchAi()
  const h = await health()
  if (h.ok) {
    if (down) { await post('status', { embeds: [embed(CFG.green, '🟢 Liftboard is back').setDescription(`Down for about ${Math.max(1, Math.round((Date.now() - down) / 60000))} min.`)] }); down = null }
    fails = 0
    return
  }
  fails++
  if (fails === 2 && !down) {
    down = Date.now() - 60000
    await post('status', { content: teamPing(), embeds: [embed(CFG.red, '🔴 Liftboard is down').setURL(CFG.site).setDescription(`Two checks in a row failed: ${h.error || 'HTTP ' + h.status}.`)], allowedMentions: { roles: state.roles?.team ? [state.roles.team] : [] } })
  }
}

async function watchHost() {
  const [host, b] = await Promise.all([hostInfo(), backupInfo()])
  const flag = async (key, bad, text) => {
    if (bad && !state.seen[key]) { state.seen[key] = Date.now(); save(); await post('status', { content: teamPing(), embeds: [embed(CFG.amber, '⚠️ ' + text)], allowedMentions: { roles: state.roles?.team ? [state.roles.team] : [] } }) }
    else if (!bad && state.seen[key]) { delete state.seen[key]; save(); await post('status', { embeds: [embed(CFG.green, '✅ Resolved: ' + text)] }) }
  }
  await flag('disk', host.diskUsedPct >= 85, `Disk is ${host.diskUsedPct}% full (${host.diskFreeGb} GB free)`)
  await flag('backupFailed', b.result !== 'unknown' && b.at && !b.ok, 'The last nightly backup failed')
  await flag('backupOld', b.at && Date.now() - b.at > 30 * 3600 * 1000, 'No backup in over 30 hours')
  if (b.at && b.ok && state.seen.lastBackupPosted !== b.at) {   // one quiet line per good backup
    if (state.seen.lastBackupPosted) await post('status', `💾 Nightly backup done (${new Date(b.at).toISOString().slice(11, 16)} UTC).`)
    state.seen.lastBackupPosted = b.at; save()
  }
}

async function watchGithub() {
  // New commits on the live branch.
  const commits = await github(`/commits?sha=${CFG.branch}&per_page=10`)
  if (commits.length) {
    const lastSeen = state.seen.commit
    const fresh = lastSeen ? commits.slice(0, Math.max(0, commits.findIndex(c => c.sha === lastSeen))) : []
    if (lastSeen && commits.findIndex(c => c.sha === lastSeen) === -1) fresh.push(...commits.slice(0, 5))
    if (fresh.length) {
      const lines = fresh.reverse().filter(c => !/^Merge /.test(c.commit.message)).map(c => `[\`${c.sha.slice(0, 7)}\`](${c.html_url}) ${c.commit.message.split('\n')[0].slice(0, 120)}`)
      if (lines.length) await post('github', { embeds: [embed(CFG.ink, `🔨 ${lines.length} new commit${lines.length > 1 ? 's' : ''} on ${CFG.branch}`).setURL(`https://github.com/${CFG.repo}/commits/${CFG.branch}`).setDescription(lines.join('\n').slice(0, 4000))] })
    }
    state.seen.commit = commits[0].sha
  }
  // Deploys (the "xquest deploy" workflow).
  const runs = (await github('/actions/runs?per_page=5')).workflow_runs || []
  const done = runs.filter(r => r.status === 'completed' && r.head_branch === CFG.branch)
  if (done.length) {
    if (state.seen.run) for (const r of done.filter(r => r.id > state.seen.run).reverse()) {
      const ok = r.conclusion === 'success'
      await post('status', { embeds: [embed(ok ? CFG.green : CFG.red, ok ? '🚢 Deployed' : '❌ Deploy failed').setURL(r.html_url)
        .setDescription(`\`${r.head_sha.slice(0, 7)}\` ${(r.display_title || '').slice(0, 200)}`)] , ...(ok ? {} : { content: teamPing(), allowedMentions: { roles: state.roles?.team ? [state.roles.team] : [] } }) })
    }
    state.seen.run = Math.max(state.seen.run || 0, ...done.map(r => r.id))
  }
  // Releases.
  const rel = await latestRelease()
  if (rel) {
    if (state.seen.release && state.seen.release !== rel.tag_name) await post('changelog', { embeds: [await releaseEmbed(rel)] })
    if (!state.seen.release) await post('changelog', { embeds: [await releaseEmbed(rel)] })   // the first run posts the current one
    state.seen.release = rel.tag_name
  }
  save()
}

async function dailyInsights() {
  const today = new Date().toISOString().slice(0, 10)
  if (new Date().getUTCHours() < CFG.insightsHourUtc || state.seen.insightsDay === today) return
  state.seen.insightsDay = today; save()
  await post('insights', { embeds: [await statsEmbed(30)] })
}

const every = (ms, fn, name) => {
  const tick = () => fn().catch(e => console.error(name, e.message))
  tick(); setInterval(tick, ms)
}

client.once('clientReady', async () => {
  console.log('logged in as', client.user.tag)
  client.user.setActivity('liftboard.xquest.dev', { type: ActivityType.Watching })
  await client.rest.put(`/applications/${CFG.clientId}/guilds/${CFG.guildId}/commands`, { body: [...COMMANDS, ...MEMBER_COMMANDS] })
  startCallbackServer()
  if (!state.channels) console.error('no channel ids: run `node setup.js` first')
  every(60 * 1000, watchHealth, 'health')
  every(10 * 60 * 1000, watchHost, 'host')
  every(5 * 60 * 1000, watchGithub, 'github')
  every(5 * 60 * 1000, dailyInsights, 'insights')
})

process.on('SIGTERM', () => { client.destroy(); process.exit(0) })
await client.login(CFG.token)
