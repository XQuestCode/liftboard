// Commands a member runs on their own Liftboard, once linked (link.js). Answers about their data
// are private to them (ephemeral); /share is the one thing that posts in public, and only when
// they press it.
import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } from 'discord.js'
import { CFG } from './lib.js'
import { AttachmentBuilder } from 'discord.js'
import { startLink, unlink, isLinked, tool, lbIdOf, discordOf } from './link.js'
import { compareCard, boardCard } from './cards.js'

const PRIVATE = MessageFlags.Ephemeral
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack']
const n0 = v => Math.round(Number(v) || 0)
const bar = (have, want) => {
  if (!want) return ''
  const p = Math.max(0, Math.min(1, have / want))
  return ' ' + '▰'.repeat(Math.round(p * 10)) + '▱'.repeat(10 - Math.round(p * 10)) + ` ${Math.round(p * 100)}%`
}
const card = title => new EmbedBuilder().setColor(CFG.lime).setTitle(title)

export const MEMBER_COMMANDS = [
  new SlashCommandBuilder().setName('link').setDescription('Connect your Liftboard account, so the bot can log for you.'),
  new SlashCommandBuilder().setName('unlink').setDescription('Disconnect your Liftboard account from Discord.'),
  new SlashCommandBuilder().setName('today').setDescription('Your day: calories, protein, water, supplements and this week\'s training.'),
  new SlashCommandBuilder().setName('food').setDescription('Log something you ate.')
    .addStringOption(o => o.setName('what').setDescription('e.g. "chicken rice bowl"').setRequired(true).setMaxLength(120))
    .addIntegerOption(o => o.setName('kcal').setDescription('Calories').setMinValue(0).setMaxValue(20000))
    .addNumberOption(o => o.setName('protein').setDescription('Protein, g').setMinValue(0).setMaxValue(2000))
    .addNumberOption(o => o.setName('carbs').setDescription('Carbs, g').setMinValue(0).setMaxValue(2000))
    .addNumberOption(o => o.setName('fat').setDescription('Fat, g').setMinValue(0).setMaxValue(2000))
    .addStringOption(o => o.setName('meal').setDescription('Which meal').addChoices(...MEALS.map(m => ({ name: m, value: m }))))
    .addStringOption(o => o.setName('amount').setDescription('e.g. "200 g" or "2 slices"').setMaxLength(40)),
  new SlashCommandBuilder().setName('water').setDescription('Log water you drank.')
    .addIntegerOption(o => o.setName('ml').setDescription('Millilitres').setRequired(true).setMinValue(50).setMaxValue(5000)
      .addChoices({ name: 'a glass (250 ml)', value: 250 }, { name: 'a bottle (500 ml)', value: 500 }, { name: 'a big bottle (750 ml)', value: 750 }, { name: '1 litre', value: 1000 })),
  new SlashCommandBuilder().setName('supplement').setDescription('Mark a supplement as taken (creatine, vitamins…).')
    .addStringOption(o => o.setName('which').setDescription('From your supplement list').setRequired(true).setAutocomplete(true)),
  new SlashCommandBuilder().setName('weight').setDescription('Log your body weight.')
    .addNumberOption(o => o.setName('value').setDescription('Your weight').setRequired(true).setMinValue(20).setMaxValue(700))
    .addStringOption(o => o.setName('unit').setDescription('Default: your profile\'s').addChoices({ name: 'kg', value: 'kg' }, { name: 'lb', value: 'lb' })),
  new SlashCommandBuilder().setName('lift').setDescription('Log sets of one exercise you did today.')
    .addStringOption(o => o.setName('exercise').setDescription('Start typing: bench, squat, curl…').setRequired(true).setAutocomplete(true))
    .addIntegerOption(o => o.setName('sets').setDescription('How many sets').setRequired(true).setMinValue(1).setMaxValue(20))
    .addIntegerOption(o => o.setName('reps').setDescription('Reps per set').setRequired(true).setMinValue(1).setMaxValue(200))
    .addNumberOption(o => o.setName('weight').setDescription('Weight per set (0 or empty for bodyweight)').setMinValue(0).setMaxValue(1000))
    .addStringOption(o => o.setName('unit').setDescription('Default: your profile\'s').addChoices({ name: 'kg', value: 'kg' }, { name: 'lb', value: 'lb' })),
  new SlashCommandBuilder().setName('lastworkout').setDescription('Your last workout, with a button to share it.'),
  new SlashCommandBuilder().setName('friends').setDescription('This week\'s board: you and your Liftboard friends.'),
  new SlashCommandBuilder().setName('compare').setDescription('You vs a friend: your best lifts side by side, as a picture.')
    .addStringOption(o => o.setName('friend').setDescription('One of your Liftboard friends').setAutocomplete(true))
    .addUserOption(o => o.setName('member').setDescription('Or a server member (you must be friends on Liftboard)')),
  new SlashCommandBuilder().setName('board').setDescription('Leaderboard for one lift: you and your Liftboard friends.')
    .addStringOption(o => o.setName('exercise').setDescription('Start typing: bench, squat…').setRequired(true).setAutocomplete(true)),
].map(c => c.toJSON())
export const MEMBER_NAMES = new Set(MEMBER_COMMANDS.map(c => c.name))

const linkButton = url => new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(url).setLabel('Connect Liftboard'))
const notLinked = async i => {
  const url = await startLink(i.user.id, (ok, text) => i.editReply({ content: text, components: [] }).catch(() => {}))
  return { flags: PRIVATE, content: 'First connect your Liftboard account. Tap the button, sign in, and press **Allow**. Then run the command again.', components: [linkButton(url)] }
}

/* ---------- views ---------- */
async function todayCard(uid) {
  const [nut, wk] = await Promise.all([tool(uid, 'get_nutrition', {}), tool(uid, 'list_workouts', { limit: 14 })])
  const day = (nut.days || [])[0] || { totals: {}, due: [], supplements: [] }
  const T = nut.targets || {}, t = day.totals || {}
  const weekStart = (() => { const d = new Date(nut.today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10) })()
  const thisWeek = (wk.workouts || []).filter(w => w.date >= weekStart)
  const e = card(`📅 Your day, ${nut.today}`)
    .addFields(
      { name: 'Calories', value: `${n0(t.kcal)}${T.kcal ? ' / ' + T.kcal : ''} kcal${bar(t.kcal, T.kcal)}` },
      { name: 'Protein', value: `${n0(t.protein)}${T.protein ? ' / ' + T.protein : ''} g${bar(t.protein, T.protein)}`, inline: true },
      { name: 'Carbs · Fat', value: `${n0(t.carbs)} g · ${n0(t.fat)} g`, inline: true },
      { name: 'Water', value: `${n0(t.waterMl)}${T.waterMl ? ' / ' + T.waterMl : ''} ml${bar(t.waterMl, T.waterMl)}` },
      { name: 'Supplements', value: [
        (day.supplements || []).length ? '✅ ' + day.supplements.map(s => s.name).join(', ') : null,
        (day.due || []).length ? '⏳ still to take: ' + day.due.map(s => s.name).join(', ') : null,
      ].filter(Boolean).join('\n') || 'none on your list' },
      { name: 'Training this week', value: thisWeek.length ? thisWeek.map(w => `**${w.date.slice(5)}** ${w.routine_name || 'Workout'}: ${w.sets_done} sets${w.prs ? ` · 🏆 ${w.prs} PR` : ''}`).join('\n') : 'Nothing logged yet this week. `/lift` to add sets.' },
    )
  if ((day.food || []).length) e.setFooter({ text: 'Food today: ' + day.food.map(f => f.name).join(', ').slice(0, 200) })
  return e
}

const after = (r, what) => {
  const day = (r.days || [])[0]
  const t = day?.totals || {}, T = r.targets || {}
  return `✅ ${what}\nToday: **${n0(t.kcal)}**${T.kcal ? '/' + T.kcal : ''} kcal · **${n0(t.protein)}**${T.protein ? '/' + T.protein : ''} g protein · **${n0(t.waterMl)}**${T.waterMl ? '/' + T.waterMl : ''} ml water`
}

async function lastWorkoutCard(uid) {
  const list = await tool(uid, 'list_workouts', { limit: 1 })
  const last = (list.workouts || [])[0]
  if (!last) return null
  const w = await tool(uid, 'get_workout', { workout_id: last.id })
  const unit = w.unit || 'kg'
  const lines = (w.entries || []).map(e => {
    const done = (e.sets || []).filter(s => s.done)
    const sets = done.map(s => s.minutes ? `${s.minutes} min` : s.seconds ? `${s.seconds}s` : `${s.weight ? s.weight + '×' : ''}${s.reps ?? ''}`).join(', ')
    return `**${e.name}** ${sets || '–'}`
  })
  const e = card(`🏋️ ${w.routine_name || 'Workout'} · ${w.date}`)
    .setDescription(lines.join('\n').slice(0, 3500) || 'No sets.')
    .addFields(
      { name: 'Sets', value: String(w.sets_done ?? '–'), inline: true },
      { name: 'Volume', value: w.volume ? `${n0(w.volume)} ${unit}` : '–', inline: true },
      { name: 'Time', value: w.duration || '–', inline: true },
    )
  if ((w.prs || []).length) e.addFields({ name: '🏆 Personal records', value: w.prs.join(', ').slice(0, 1000) })
  return e
}


/* ---------- comparing lifts ---------- */
const LB = 0.45359237
const toUnit = (v, from, to) => (v == null ? null : from === to ? v : to === 'kg' ? v * LB : v / LB)
const since120 = () => new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10)
const defaultAvatar = n => `https://cdn.discordapp.com/embed/avatars/${n % 6}.png`
const rendered = new Map()   // interaction id → { png, name, at }, for the Share button (10 minutes)

async function mine(uid) {
  const [wk, fr] = await Promise.all([tool(uid, 'list_workouts', { from: new Date(Date.now() - 56 * 86400000).toISOString().slice(0, 10), limit: 200 }), tool(uid, 'list_friends', {})])
  return { unit: wk.unit || 'kg', sessions8: wk.matching_count ?? (wk.workouts || []).length, streak: fr.me?.summary?.streak ?? 0, friends: fr.friends || [], meName: fr.me?.user?.name }
}
/** My best e1RM for one exercise in the last 120 days, in my unit. */
async function myBest(uid, exId) {
  const r = await tool(uid, 'estimate_1rm', { exercise_id: String(exId) })
  const cut = since120()
  const v = Math.max(0, ...(r.trend || []).filter(p => p.date >= cut).map(p => Number(p.est) || 0))
  return { value: v || null, name: r.exercise?.name }
}
/** A friend's shared numbers, or a reason they cannot be compared. */
async function theirs(uid, fuid) {
  const v = await tool(uid, 'get_friend', { uid: fuid })
  const m = v.metrics
  if (!m) return { error: 'does not share their numbers with you on Liftboard' }
  const lifts = m.stats?.lifts || []
  return { unit: m.unit || 'kg', streak: m.streak ?? 0, sessions8: (m.stats?.weeks || []).reduce((a, w) => a + (w.sessions || 0), 0), lifts, name: v.user?.name }
}
async function resolveOpponent(i, me) {
  const member = i.options.getUser('member')
  if (member) {
    if (member.id === i.user.id) return { error: 'Pick someone else to compare with.' }
    if (!isLinked(member.id)) return { error: `${member.displayName || member.username} has not linked Liftboard yet. They can run \`/link\`.` }
    const id = await lbIdOf(member.id)
    const f = me.friends.find(x => x.user?.id === id)
    if (!f) return { error: `You and ${member.displayName || member.username} are not friends on Liftboard yet. Add each other in the app (Friends → code), then try again.` }
    return { fuid: id, name: member.displayName || f.user.name, avatarUrl: member.displayAvatarURL({ extension: 'png', size: 128 }), discordId: member.id }
  }
  const fuid = i.options.getString('friend')
  if (!fuid) return { error: 'Pick a `friend` (from your Liftboard friends) or a server `member`.' }
  const f = me.friends.find(x => x.user?.id === fuid)
  if (!f) return { error: 'That is not one of your Liftboard friends.' }
  const did = discordOf(fuid)
  const du = did ? await i.client.users.fetch(did).catch(() => null) : null
  return { fuid, name: f.user.name, avatarUrl: du ? du.displayAvatarURL({ extension: 'png', size: 128 }) : defaultAvatar(fuid.length), discordId: did }
}
const shareRow = id => new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('sharepic:' + id).setLabel('Share in #wins-and-prs').setEmoji('📣').setStyle(ButtonStyle.Primary))

async function compare(i) {
  const uid = i.user.id
  const me = await mine(uid)
  const opp = await resolveOpponent(i, me)
  if (opp.error) return i.editReply(opp.error)
  const them = await theirs(uid, opp.fuid)
  if (them.error) return i.editReply(`${opp.name} ${them.error}. They can change that in Liftboard → Friends.`)
  if (!them.lifts.length) return i.editReply(`${opp.name} has no lifts from the last 120 days to compare yet.`)
  const lifts = await Promise.all(them.lifts.map(async l => {
    const m = await myBest(uid, l.id)
    return { name: l.name || m.name || String(l.id), mine: m.value, theirs: toUnit(l.e1rm, them.unit, me.unit) }
  }))
  lifts.sort((a, b) => (b.mine != null && b.theirs != null) - (a.mine != null && a.theirs != null))
  const png = await compareCard({ unit: me.unit, lifts,
    me: { name: i.member?.displayName || i.user.username, avatarUrl: i.user.displayAvatarURL({ extension: 'png', size: 128 }), sessions8: me.sessions8, streak: me.streak },
    them: { name: opp.name, avatarUrl: opp.avatarUrl, sessions8: them.sessions8, streak: them.streak } })
  const file = new AttachmentBuilder(png, { name: 'liftboard-compare.png' })
  // Sharing shows the friend's numbers to the whole server, so only when they are in it and linked.
  const canShare = !!opp.discordId
  if (canShare) rendered.set(i.id, { png, name: 'liftboard-compare.png', text: `<@${uid}> vs <@${opp.discordId}>`, users: [uid, opp.discordId], at: Date.now() })
  return i.editReply({ files: [file], components: canShare ? [shareRow(i.id)] : [], content: canShare ? '' : `_Only you can see this. ${opp.name} is not a linked member of this server, so it cannot be shared here._` })
}

async function board(i) {
  const uid = i.user.id
  const exId = i.options.getString('exercise')
  const me = await mine(uid)
  const my = await myBest(uid, exId)
  const rows = []
  if (my.value) rows.push({ name: i.member?.displayName || i.user.username, value: my.value, avatarUrl: i.user.displayAvatarURL({ extension: 'png', size: 128 }), me: true })
  const views = await Promise.all(me.friends.slice(0, 20).map(f => theirs(uid, f.user.id).then(t => ({ f, t })).catch(() => null)))
  const linked = []
  for (const x of views.filter(Boolean)) {
    const l = (x.t.lifts || []).find(l => String(l.id) === String(exId))
    if (!l) continue
    const did = discordOf(x.f.user.id)
    const du = did ? await i.client.users.fetch(did).catch(() => null) : null
    if (did) linked.push(did)
    rows.push({ name: du ? (i.guild?.members.cache.get(did)?.displayName || du.username) : x.f.user.name, value: toUnit(l.e1rm, x.t.unit, me.unit), avatarUrl: du ? du.displayAvatarURL({ extension: 'png', size: 128 }) : defaultAvatar(x.f.user.id.length) })
  }
  if (rows.length < 2) return i.editReply(`Not enough data for ${my.name || 'that lift'} yet: it needs you or your friends to have logged it in the last 120 days (a friend shows up when it is one of their most-trained lifts and they share their numbers).`)
  rows.sort((a, b) => b.value - a.value)
  const png = await boardCard({ lift: my.name || 'Lift', unit: me.unit, rows })
  const everyoneHere = rows.filter(r => !r.me).length === linked.length
  if (everyoneHere) rendered.set(i.id, { png, name: 'liftboard-board.png', text: [uid, ...linked].map(d => `<@${d}>`).join(' '), users: [uid, ...linked], at: Date.now() })
  return i.editReply({ files: [new AttachmentBuilder(png, { name: 'liftboard-board.png' })], components: everyoneHere ? [shareRow(i.id)] : [],
    content: everyoneHere ? '' : '_Only you can see this: some of these friends are not linked members of this server, so it cannot be shared here._' })
}

export async function onSharePicture(i, { postWin }) {
  const key = i.customId.slice(9)
  const r = rendered.get(key)
  for (const [k, v] of rendered) if (Date.now() - v.at > 600000) rendered.delete(k)
  if (!r || !r.users.includes(i.user.id)) return i.reply({ flags: PRIVATE, content: 'That picture expired. Run the command again.' })
  await i.deferUpdate()
  const m = await postWin({ content: r.text, files: [new AttachmentBuilder(r.png, { name: r.name })], allowedMentions: { users: [] } })
  rendered.delete(key)
  return i.editReply({ components: [], content: m ? `📣 Shared: ${m.url}` : 'Could not post it.' })
}

/* ---------- handlers ---------- */
export async function onMemberCommand(i, { postWin }) {
  const uid = i.user.id
  const name = i.commandName
  if (name === 'link') {
    if (isLinked(uid)) return i.reply({ flags: PRIVATE, content: 'You are already linked. `/unlink` first to switch accounts.' })
    const url = await startLink(uid, (ok, text) => i.editReply({ content: text, components: [] }).catch(() => {}))
    return i.reply({ flags: PRIVATE, components: [linkButton(url)], content: [
      '**Connect your Liftboard to Discord**',
      '1. Tap **Connect Liftboard** and sign in (passkey).',
      '2. Check what the bot may see and change, then press **Allow**.',
      'This message updates when you are done. The link works for 15 minutes.',
      '_Only you see your data here. You can disconnect any time with `/unlink` or in Liftboard → Settings → Connect your AI._',
    ].join('\n') })
  }
  if (name === 'unlink') return i.reply({ flags: PRIVATE, content: await unlink(uid) ? 'Disconnected. The bot can no longer see or change your Liftboard.' : 'You were not linked.' })
  if (!isLinked(uid)) return i.reply(await notLinked(i))

  await i.deferReply({ flags: PRIVATE })
  const o = k => i.options.get(k)?.value
  if (name === 'today') return i.editReply({ embeds: [await todayCard(uid)] })
  if (name === 'food') {
    const food = { name: o('what'), ...(o('meal') ? { meal: o('meal') } : {}), ...(o('amount') ? { amount: o('amount') } : {}) }
    for (const k of ['kcal', 'protein', 'carbs', 'fat']) if (o(k) != null) food[k] = o(k)
    const r = await tool(uid, 'log_food', { foods: [food] })
    return i.editReply(after(r, `Logged **${food.name}**${food.kcal != null ? ` (${food.kcal} kcal)` : ''}.` + (food.kcal == null ? '\n_No calories given: add them in the app, or ask your AI to estimate._' : '')))
  }
  if (name === 'water') return i.editReply(after(await tool(uid, 'log_water', { ml: o('ml') }), `Logged **${o('ml')} ml** of water.`))
  if (name === 'supplement') return i.editReply(after(await tool(uid, 'log_supplement', { supplements: [{ supplement: o('which') }] }), 'Marked as taken.'))
  if (name === 'weight') {
    const r = await tool(uid, 'log_bodyweight', { weight: o('value'), ...(o('unit') ? { unit: o('unit') } : {}) })
    if (r.saved === false || r.problems) return i.editReply('⚠️ ' + (r.problems || []).map(p => p.problem).join(' ') + (/confirmed: true/.test(JSON.stringify(r)) ? '\nIf it is right, log it in the app.' : ''))
    return i.editReply(`✅ Weigh-in saved: **${r.weigh_in?.weight ?? o('value')} ${r.weigh_in?.unit || o('unit') || ''}** on ${r.weigh_in?.date || 'today'}.`)
  }
  if (name === 'lift') {
    const sets = Array.from({ length: o('sets') }, () => ({ reps: o('reps'), ...(o('weight') ? { weight: o('weight') } : {}) }))
    const r = await tool(uid, 'log_workout', { exercises: [{ exercise: o('exercise'), sets }], ...(o('unit') ? { unit: o('unit') } : {}) })
    if (r.saved === false || r.problems) return i.editReply('⚠️ ' + ((r.problems || []).map(p => p.problem).join(' ') || 'Not saved.'))
    const ex = (r.exercises || r.workout?.exercises || [])[0]
    return i.editReply(`✅ Logged **${ex?.name || o('exercise')}**: ${o('sets')} × ${o('reps')}${o('weight') ? ' @ ' + o('weight') + ' ' + (o('unit') || '') : ''}. It is in your history on every device.`)
  }
  if (name === 'lastworkout') {
    const e = await lastWorkoutCard(uid)
    if (!e) return i.editReply('No workouts yet. Log one in the app or with `/lift`.')
    return i.editReply({ embeds: [e], components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('share:last').setLabel('Share in #wins-and-prs').setEmoji('📣').setStyle(ButtonStyle.Primary))] })
  }
  if (name === 'compare') return compare(i)
  if (name === 'board') return board(i)
  if (name === 'friends') {
    const r = await tool(uid, 'list_friends', {})
    const rows = [{ name: 'You', s: r.me?.summary }, ...(r.friends || []).map(f => ({ name: f.user?.name || 'Friend', s: f.summary }))]
      .filter(x => x.s).sort((a, b) => (b.s.week || 0) - (a.s.week || 0) || (b.s.streak || 0) - (a.s.streak || 0))
    if (rows.length <= 1) return i.editReply('No friends on Liftboard yet. Add one in the app (Friends → your code), then try again.')
    const medal = ['🥇', '🥈', '🥉']
    return i.editReply({ embeds: [card('🏆 This week\'s board').setDescription(rows.map((x, k) =>
      `${medal[k] || `${k + 1}.`} **${x.name}**: ${x.s.week ?? 0} session${x.s.week === 1 ? '' : 's'} · 🔥 ${x.s.streak ?? 0}-week streak`).join('\n'))] })
  }
}

export async function onMemberAutocomplete(i) {
  const uid = i.user.id
  if (!isLinked(uid)) return i.respond([{ name: 'Run /link first to connect Liftboard', value: '_' }])
  const q = String(i.options.getFocused() || '')
  if (i.commandName === 'compare') {
    const r = await tool(uid, 'list_friends', {})
    const list = (r.friends || []).filter(f => (f.user?.name || '').toLowerCase().includes(q.toLowerCase()))
    return i.respond(list.length ? list.slice(0, 25).map(f => ({ name: f.user.name.slice(0, 100), value: f.user.id })) : [{ name: 'No Liftboard friends yet: add one in the app (Friends)', value: '_' }])
  }
  if (i.commandName === 'lift' || i.commandName === 'board') {
    const r = await tool(uid, 'search_exercises', { query: q || undefined, limit: 15 })
    return i.respond((r.exercises || []).slice(0, 25).map(e => ({ name: `${e.name}${e.equipment ? ' · ' + e.equipment : ''}`.slice(0, 100), value: String(e.id) })))
  }
  if (i.commandName === 'supplement') {
    const r = await tool(uid, 'get_nutrition', {})
    const list = (r.supplements || []).filter(s => s.active !== false && s.name.toLowerCase().includes(q.toLowerCase()))
    return i.respond(list.length ? list.slice(0, 25).map(s => ({ name: s.name, value: s.id })) : [{ name: 'No supplements yet: add them in the app (Diet)', value: '_' }])
  }
}

export async function onShareButton(i, { postWin }) {
  if (!isLinked(i.user.id)) return i.reply({ flags: PRIVATE, content: 'Run /link first.' })
  await i.deferUpdate()
  const e = await lastWorkoutCard(i.user.id)
  if (!e) return
  e.setAuthor({ name: i.member?.displayName || i.user.username, iconURL: i.user.displayAvatarURL() })
  const m = await postWin({ embeds: [e] })
  return i.editReply({ components: [], content: m ? `📣 Shared: ${m.url}` : 'Could not post it.' })
}
