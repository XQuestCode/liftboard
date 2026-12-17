// xquest: Liftboard's own "What's new" (components/WhatsNew.jsx), keyed by Liftboard's version
// (__LIFTBOARD_VERSION__, frontend/liftboard.json) instead of openGym's. A release that brings in
// a new openGym can list openGym's own rows (lib/whats-new.js NOTES) beside ours.
// Kept apart from whats-new.js so upstream's notes merge in without conflicts.
import { t } from './i18n.js'
import { compareSemver } from './update.js'
import { NOTES as OPENGYM_NOTES } from './whats-new.js'

const SEEN_KEY = 'lb_seen_version'

export const LIFTBOARD_NOTES = {
  '1.9.0': () => [
    { icon: 'globe', text: t('A global leaderboard on the Friends page: this week, streak, and strength for your bodyweight. Only if you join.') },
    { icon: 'repeat', text: t('Your AI can log supersets, and sees them in your past workouts.') },
    { icon: 'layout', text: t('On a computer, try the desktop layout with a sidebar (Beta) in Settings.') },
    { icon: 'phoneScreen', text: t('On iPhone, the tab bar no longer gets stuck mid-screen after typing.') },
  ],
  '1.8.0': () => [
    { icon: 'barcode', text: t('Search foods by name or scan a barcode, and they come with their nutrients.') },
    { icon: 'timer', text: t('A dotted line shows the time between your sets and between exercises.') },
    { icon: 'clock', text: t('A past workout keeps its own clock, and you can change when a set was done.') },
    { icon: 'scale', text: t('Log body fat, muscle mass and more from a smart scale with each weigh-in.') },
    { icon: 'trophy', text: t('An exercise done for the first time no longer counts as a record.') },
  ],
  '1.7.0': () => [
    { icon: 'apple', text: t('Log a whole meal at once: breakfast, lunch, dinner or a snack with several foods, each meal with its own total.') },
    { icon: 'camera', text: t('Add photos of your plate to a meal. Your AI can look at them and log what it sees.') },
    { icon: 'repeat', text: t('Same as yesterday: log yesterday\'s meal again with one tap.') },
  ],
  '1.6.0': () => [
    { icon: 'apple', text: t('Track caffeine beside your calories, and micronutrients in their own section. Add or remove what you track, or ask your AI to.') },
    { icon: 'sparkles', text: t('When your AI logs something, the app shows it straight away.') },
    { icon: 'arrowDown', text: t('Pull down at the top of a page to refresh.') },
  ],
  '1.5.0': () => [
    { icon: 'people', text: t('Friends has its own tab, and the bell on Home shows friend requests and what your friends did.') },
    { icon: 'calendar', text: t('Build my week: pick your training days and what each one is, like Pull, Push, Legs.') },
    { icon: 'chat', text: t('Connect your AI now explains how it works: you talk to your AI in its own app.') },
    { icon: 'key', text: t('Adding a device: the code goes in three boxes, no dashes to type.') },
  ],
  '1.4.0': () => [
    { icon: 'chat', text: t('Send feedback') + ': ' + t('Ideas and problems go straight to the team') },
    { icon: 'brandDiscord', text: t('Join the Liftboard Discord') + ': ' + t('Get help, compare lifts with friends, and tell us what to build next.') },
  ],
  '1.3.0': () => [
    { icon: 'timer', text: t('Workouts your AI logs now keep the time of every set and the rest between them (2 minutes unless you say otherwise).') },
    { icon: 'list', text: t('Your AI can plan different reps, rest and weight for each set of a routine, like 12, 10, 8.') },
    { icon: 'plug', text: t('Connect any AI app that supports MCP, not just Claude, ChatGPT and Gemini.') },
  ],
  '1.2.0': () => [
    { icon: 'chat', text: t('Liftboard has a Discord: chat, get help, and link your account to log from there.') },
    { icon: 'target', text: t('Compete with friends on Discord: /compare puts your lifts side by side, /board ranks one lift.') },
    { icon: 'sparkles', text: t('Fixed: connecting Claude, ChatGPT or Gemini works again.') },
  ],
  '1.1.0': () => [
    { icon: 'chat', text: t('Your AI can now log weigh-ins, make your own exercises and see your favourites and workout notes.') },
    ...(OPENGYM_NOTES['1.4.7'] ? OPENGYM_NOTES['1.4.7']() : []),
    { icon: 'image', text: t('Photos and GIFs sync to your account; videos stay on the phone you filmed them on.') },
  ],
}

const base = v => String(v || '').replace(/^v/, '').split('+')[0].split('-')[0]
export const notesFor = version => (LIFTBOARD_NOTES[base(version)] ? LIFTBOARD_NOTES[base(version)]() : null)
export function latestNoted(version) {
  const all = Object.keys(LIFTBOARD_NOTES).sort((a, b) => compareSemver(b, a))
  const v = base(version)
  if (LIFTBOARD_NOTES[v]) return v
  return all.find(k => /^\d/.test(v) && compareSemver(k, v) <= 0) || all[0]
}
const storage = () => (typeof localStorage !== 'undefined' ? localStorage : null)
/** Whether this start shows What's new for `version` (noted either way); as whats-new.js takeWhatsNew. */
export function takeWhatsNew(S, version, store = storage()) {
  const v = base(version)
  if (!v || v === 'test') return false
  let seen = null
  try { seen = store?.getItem(SEEN_KEY) ?? null } catch { /* none */ }
  if (seen && compareSemver(v, seen) <= 0) return false
  try { store?.setItem(SEEN_KEY, v) } catch { /* shown again next time, at worst */ }
  if (!LIFTBOARD_NOTES[v]) return false
  if (seen) return true
  return (S?.workouts?.length || 0) > 0
}
