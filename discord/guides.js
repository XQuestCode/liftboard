// The #guides channel: one standing message with "How do I…" menus (posted by setup.js). Picking a
// question answers it with an embed only the person who asked sees. Labels match the English app.
import { ActionRowBuilder, StringSelectMenuBuilder, EmbedBuilder, MessageFlags } from 'discord.js'
import { CFG } from './lib.js'

const S = CFG.site
// { key, emoji, q (menu label ≤100), hint (menu description ≤100), steps[] , note? }
export const GUIDE_GROUPS = [
  { key: 'start', placeholder: '🏁 Getting started & workouts', guides: [
    { key: 'account', emoji: '👤', q: 'How do I create an account and sign in?', hint: 'Passkey or password, and adding a second device', steps: [
      `Open ${S} and tap **Create your profile** (or **Sign in** if you already have one).`,
      'Choose **Passkey** (Face ID / fingerprint, no password) or **Password** at the top, type your name and create it.',
      'A short welcome asks how you want to start: a starter plan, your own plan, or just logging as you go.',
      '**New phone or computer?** On the device you are signed in on: Settings (gear on Home) → your account card → **Add another device**. On the new one pick **Use a code from your other device** and enter the code.',
    ], note: 'You stay signed in for a year on each device.' },
    { key: 'install', emoji: '📲', q: 'How do I install Liftboard on my phone?', hint: 'Add it to the home screen on iPhone or Android', steps: [
      `**iPhone:** open ${S} in **Safari** → tap **Share** → **Add to Home Screen** → **Add**. From now on open Liftboard from the new icon.`,
      `**Android:** open ${S} in **Chrome** → tap the **⋮** menu → **Install app** (or **Add to Home screen**).`,
      '**Computer:** in Chrome or Edge, click the install icon in the address bar.',
    ], note: 'Installed, it opens full screen, works offline, and on iPhone it is the only way to get notifications.' },
    { key: 'notify', emoji: '🔔', q: 'How do I turn on notifications?', hint: 'Rest-timer alerts and workout reminders', steps: [
      '**iPhone first:** install Liftboard to the Home Screen (see *install*) and open it from that icon.',
      'Settings → **Reminders** → switch on **Push notifications** and allow it when your phone asks.',
      'Tap **Send test notification** to check. Workout-day reminders and their time are on the same page.',
      'Sound, vibration and the flash for the rest timer are in Settings → **Timer alerts**.',
    ] },
    { key: 'workout', emoji: '🏋️', q: 'How do I start and log a workout?', hint: 'The Start button, sets, and finishing', steps: [
      "Tap **Start** in the middle of the tab bar. It starts today's planned routine; long-press it to pick another routine or a **Freestyle workout**.",
      'Type the weight and reps, then tick the circle on the set row. Use **Add set** / **Add exercise** as you go.',
      'The chevron (**Minimize**) keeps the workout running while you look around; tap the tab again to resume.',
      'Done? Tap **Finish** → **Finish and save**.',
    ], note: 'Want Start to always ask? Settings → Workout → Start button → Let me pick.' },
    { key: 'routine', emoji: '🗓️', q: 'How do I make a routine or weekly plan?', hint: 'The Plan tab: routines, schedule, starter plans', steps: [
      'Open the **Plan** tab → **Routines** → **New routine**. Name it and use **Add exercise** (supersets and progression are there too).',
      'Switch to **Schedule**, tap a day and pick one or more routines. Under **How you train** choose **Fixed Week** or **Rotation**.',
      'Want a ready-made one? The share icon at the top right (**Plan options**) → **Load starter plan** or **Programmes**.',
      'Or ask your AI: *"Make me a 3-day push/pull/legs routine in Liftboard on Monday, Wednesday and Friday."*',
    ] },
    { key: 'rest', emoji: '⏱️', q: 'How do I change the rest timer?', hint: 'Default rest, per exercise, during a workout', steps: [
      'Default: Settings → **Workout** → **Rest** → **Rest timer** (you can also turn it off).',
      'One exercise only: Plan → Routines → open the routine → tap the exercise → **Rest for this exercise**.',
      'During a workout: the exercise **⋯** menu → **Exercise settings**. While it runs, use **−/+** or **Skip**.',
    ] },
    { key: 'exercise', emoji: '➕', q: 'How do I add my own exercise?', hint: 'With a photo, GIF or video', steps: [
      'Open the **Exercises** tab → **Create your own exercise** (first row).',
      'Give it a name and its muscle groups, add a **Photo, GIF or video** if you like, then **Create exercise**.',
    ], note: 'Photos and GIFs sync to your account; videos stay on the phone you filmed them on.' },
    { key: 'history', emoji: '✏️', q: 'How do I edit or delete a past workout?', hint: 'History, edit, change date, delete', steps: [
      'Open **Stats** → the **History** icon at the top (or **Recent workouts** → **All**).',
      'Tap the workout → **Edit workout** to fix sets, then **Save changes**.',
      'The **⋯** menu there has **Change date & time**, **Change duration**, **Save as routine** and **Delete workout**.',
      'Forgot to log one? History → **Log a past workout**.',
    ] },
    { key: 'stats', emoji: '📈', q: 'Where do I see my progress and PRs?', hint: 'Stats, records, muscles', steps: [
      'The **Stats** tab: **Overview**, **Body**, **Lifts** and **Effort**.',
      '**Exercise progress** shows your best sets and estimated max for any lift (top set, est. 1RM, max reps).',
      'The **Muscles** card shows sets, fatigue and strength per muscle; the heatmap shows the last 12 months.',
    ] },
  ] },
  { key: 'life', placeholder: '🥗 Diet, body & friends', guides: [
    { key: 'food', emoji: '🍽️', q: 'How do I log food?', hint: 'Meals, calories and macros', steps: [
      'Open the **Diet** tab → **Log** on the food card.',
      'Fill in what you ate, the amount, the meal and the kcal / protein / carbs / fat → **Save**. Tap an entry later to edit or delete it.',
      'Set your goals with the **kcal ring** → **Daily targets**.',
      'Easier: tell your AI *"I had 2 eggs and toast for breakfast"* and it logs the numbers for you (see *AI* below).',
    ] },
    { key: 'water', emoji: '💧', q: 'How do I log water and supplements?', hint: 'Quick water chips and a daily supplement list', steps: [
      '**Water:** Diet tab → tap **250 / 500 / 750 ml**, or **+** for another amount. Tap a logged amount to remove it.',
      '**Supplements:** Diet tab → **+** on the supplements card → **Add supplement** (name, dose, when, **Daily**). Tick its circle when you take it.',
      'From Discord: `/water 500` and `/supplement creatine` after `/link`.',
    ] },
    { key: 'weight', emoji: '⚖️', q: 'How do I log my body weight or measurements?', hint: 'Weigh-ins, goal weight, tape measurements', steps: [
      '**Weight:** the **Body weight** card on Home → **Log** (also under Stats → Body). Set a **Goal** there too.',
      '**Measurements:** Stats → **More** → **Body measurements** → **Log**. **Choose measurements** adds or hides fields.',
      'From Discord: `/weight 80`.',
    ], note: 'Settings → Workout → Weigh in before workouts makes the app ask you each time.' },
    { key: 'friends', emoji: '🤝', q: 'How do I add friends?', hint: 'Friend codes and the weekly board', steps: [
      'On Home, tap **The board** card to open Friends.',
      'Send your code: **Your friend code** → **Copy code** or **Share link**.',
      'Add theirs: **+** (**Add a friend**) → paste their code (FR-XXXX-XXXX) or link → **Send request**. They tap **Accept**.',
    ] },
    { key: 'privacy', emoji: '🔒', q: 'What do my friends see, and how do I change it?', hint: 'Per-friend sharing switches', steps: [
      'Friends → tap the friend → **What they see of you**.',
      'On by default: **Key numbers** and **Workouts**. Off by default: **Plans & routines**, **Body weight**, **Body measurements**.',
      'Your notes, photos and diet are never shared. **Remove friend** is on the same page.',
    ] },
  ] },
  { key: 'more', placeholder: '🤖 AI, Discord & your data', guides: [
    { key: 'ai', emoji: '🤖', q: 'How do I connect Claude, ChatGPT or Gemini?', hint: 'Or any other app that supports MCP', steps: [
      'In Liftboard: Settings → **Use your subscription** (page **Connect your AI**). Copy **Your server address**: `' + S + '/mcp`.',
      '**Claude:** open claude.ai/customize/connectors → **Add custom connector**, name it Liftboard, paste the address, leave the OAuth fields empty → **Connect**.',
      '**ChatGPT** (paid plan, on the web): open chatgpt.com/plugins → **+** → **Add custom MCP server**, paste the address, choose OAuth.',
      '**Gemini** (some plans and countries) or **Other apps** (Le Chat, Perplexity, Cursor, VS Code…): add a remote MCP server with that address.',
      'Liftboard then asks what the app may see or change → **Allow**. Back on the page, **Copy first message** gives you a good opener.',
    ], note: 'Stuck? The page has a "Let your AI walk you through it" message you can paste into the assistant.' },
    { key: 'ask', emoji: '💬', q: 'What can I ask my AI to do?', hint: 'Log workouts, plan routines, track food', steps: [
      '*"Log today: bench 60 kg 8/8/6, then rows 50 kg 3×10."* (it keeps the time of each set; rest is 2 min unless you say)',
      '*"Look at my last month in Liftboard and plan my next week."*',
      '*"Make me a routine with 12, 10, 8 reps and 90 s rest, on Tuesdays and Fridays."*',
      '*"I had chicken, rice and a protein shake for lunch."* / *"Log 500 ml of water and my creatine."*',
      '*"How did my bench press go this month?"* · *"Which muscles am I neglecting?"* · *"I weigh 79.4 kg today."*',
    ] },
    { key: 'link', emoji: '🔗', q: 'How do I use Liftboard from Discord?', hint: '/link, then log from any channel', steps: [
      'Type `/link`, tap **Connect Liftboard**, sign in and press **Allow**. Only you see the reply.',
      'Then: `/today`, `/food`, `/water`, `/supplement`, `/weight`, `/lift`, `/lastworkout`, `/friends`.',
      'Replies are private; nothing is posted unless you press **Share**. `/unlink` disconnects.',
    ] },
    { key: 'compete', emoji: '🏆', q: 'How do /compare and /board work?', hint: 'Compete with friends on your lifts', steps: [
      '`/compare friend:` (a Liftboard friend) or `member:@someone` (who has also run `/link`) shows your best lifts side by side (est. 1RM, last 120 days).',
      '`/board exercise:` ranks you and your friends on one lift (needs at least 2 people with data).',
      'You must be Liftboard friends, and they must share **Key numbers** or **Workouts** with you.',
      'Happy with it? **Share in #wins-and-prs** appears when everyone on the picture is linked here.',
    ] },
    { key: 'export', emoji: '💾', q: 'How do I export or import my data?', hint: 'Backups, CSV, PDF, imports from Strong or Hevy', steps: [
      'Settings → **Data & backup**.',
      'Export: **Export backup (JSON)**, **Export with photos & videos (.zip)**, **Export as spreadsheet (CSV)** or **Performance report (PDF)**.',
      'Import: **Import backup**, or **Import from another app** (Strong, Hevy, FitNotes…).',
    ] },
    { key: 'settings', emoji: '⚙️', q: 'How do I change language, units or theme?', hint: 'kg/lb, language, dark/light', steps: [
      'Settings → **Units & language** → **Language** and **Weight unit** (kg / lb).',
      'Settings → **Look & Home** → **Theme** (Dark / Light / System) and **Accent color**.',
    ] },
    { key: 'delete', emoji: '🗑️', q: 'How do I delete my account?', hint: 'Everything, for good', steps: [
      'Settings → your account card → **Delete my account** (at the bottom).',
      'It offers a last export first. Type your name to confirm → **Continue** → confirm it is you → **Delete forever**.',
    ], note: `There is no undo. Details: ${S}/legal/privacy.html` },
    { key: 'bug', emoji: '🐞', q: 'How do I report a bug or suggest a feature?', hint: 'Bug forum, ideas channel, GitHub', steps: [
      'Bugs: a new post in **#bug-reports** with what you did, what happened, what you expected, and your phone and browser.',
      'Ideas: **#ideas-and-feedback**. Questions: **#help**.',
      'Or in the app: Settings → **About & updates** → **Report a problem** (opens a GitHub issue).',
    ] },
  ] },
]

const ALL = new Map(GUIDE_GROUPS.flatMap(g => g.guides.map(x => [x.key, x])))

export function guidesMessage(channelLink = k => '#' + k) {
  const count = ALL.size
  return {
    embeds: [new EmbedBuilder().setColor(CFG.lime).setTitle('📖 How do I…?')
      .setDescription([
        `Pick a question from the menus below and the answer pops up, just for you. ${count} guides so far.`,
        '',
        '🏁 **Getting started & workouts**: account, installing, notifications, logging, routines, rest, PRs',
        '🥗 **Diet, body & friends**: food, water, supplements, weight, friends and sharing',
        '🤖 **AI, Discord & your data**: connecting your AI, what to ask it, `/link`, `/compare`, export, delete',
        '',
        `Not in the list? Ask in ${channelLink('help')} and we will answer (and add it here).`,
      ].join('\n'))
      .setURL(S)],
    components: GUIDE_GROUPS.map(g => new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId('guide:' + g.key).setPlaceholder(g.placeholder)
        .addOptions(g.guides.map(x => ({ label: x.q, value: x.key, description: x.hint, emoji: x.emoji }))))),
  }
}

export function guideEmbed(key) {
  const x = ALL.get(key)
  if (!x) return null
  const e = new EmbedBuilder().setColor(CFG.lime).setTitle(`${x.emoji} ${x.q}`)
    .setDescription(x.steps.map((s, i) => `**${i + 1}.** ${s}`).join('\n'))
  if (x.note) e.addFields({ name: 'Good to know', value: x.note })
  return e.setFooter({ text: 'Still stuck? Ask in #help.' })
}

export async function onGuideSelect(i) {
  const e = guideEmbed(i.values[0])
  return i.reply({ flags: MessageFlags.Ephemeral, ...(e ? { embeds: [e] } : { content: 'That guide is gone. Pick another one.' }) })
}
