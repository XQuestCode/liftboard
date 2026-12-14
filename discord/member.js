// Commands a member runs on their own Liftboard, once linked (link.js). Answers about their data
// are private to them (ephemeral); /share is the one thing that posts in public, and only when
// they press it.
import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } from 'discord.js'
import { CFG } from './lib.js'
import { startLink, unlink, isLinked, tool } from './link.js'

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
  if (i.commandName === 'lift') {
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
