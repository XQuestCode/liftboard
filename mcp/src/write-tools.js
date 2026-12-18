/* The write tool. log_workout files a session the user describes ("dumbbell curls, 12 kg,
   12/12/10, last set to failure") into their history, through their own openGym server
   (api-client.js), as if it had been logged on the phone: every device shows it within the
   half minute they poll the revision.

   The language is the LLM's job and the arithmetic is the lib's (frontend/src/lib/log-workout.js):
   the client turns what was said into exercises and sets, and this builds, checks and files them.
   What the lib will not guess at — a name the library spells twice, an exercise the user has not
   made yet — comes back as `problems` with candidates, for the LLM to put to the user. */
import crypto from 'node:crypto'
import { z } from 'zod'
import { isoDate, entryView, withCustomsIndexed } from './tools.js'
import { localUid, invalidate } from './state.js'
import { apiConfig, apiFetch, profilePaths } from './api-client.js'
import { buildLoggedWorkout, appendLoggedWorkout, findDuplicate, sameSupersets, BODY_PARTS, LOG_LIMITS } from '../../frontend/src/lib/log-workout.ts'
import { friendlyDuration } from './labels.js'
import { shiftSetTimes } from '../../frontend/src/lib/set-time.js'   // xquest
import { clockIn, atClockIn, dayIn, startIn, zoneOf } from './zone.js'   // xquest: the workout's own zone
import { insertChronological } from '../../frontend/src/lib/backfill.js'
import { rebuildPrHistory } from '../../frontend/src/lib/workout-date.ts'
import { stampWorkout } from '../../frontend/src/lib/sync-merge.ts'
import { toSpeed, speedUnitOf, KMH_PER_MPH } from '../../frontend/src/lib/speed.js'

const localIso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
const hhmmss = t => { const d = new Date(t); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':') }
const hhmm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }
// Two writers racing the same profile resolve in a round or two; past that something keeps
// writing, and the user is better told than retried at.
const MAX_ATTEMPTS = 3
// Saves per hour, per profile (one process may serve several over HTTP). Logging a week someone
// forgot is a handful; a client looping on the tool is not, and each save is a full profile write
// on the server that every device pulls. The server counts a scoped token's writes too.
export const WRITE_LIMIT = 20
const WINDOW_MS = 60 * 60000
const savesBy = new Map()
export const _resetWriteWindow = () => { savesBy.clear() }
/** This hour's saves for the profile `key` (a token's or the configured one). */
export function savesOf(key, now) {
  const list = (savesBy.get(key) || []).filter(t => now - t < WINDOW_MS)
  if (savesBy.size > 1000 && !savesBy.has(key)) savesBy.clear()
  savesBy.set(key, list)
  return list
}

function fail(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

// The tool's snake_case parameters as the lib's description.
const inputOf = p => ({
  date: p.date,
  start: p.start,
  durationMin: p.duration_min,
  name: p.name,
  note: p.note,
  unit: p.unit,
  speedUnit: p.speed_unit,
  restSec: p.rest_sec,
  exercises: (p.exercises || []).map(ex => ({
    exercise: ex.exercise,
    createCustom: ex.create_custom,
    bodyPart: ex.body_part,
    note: ex.note,
    restSec: ex.rest_sec,
    superset: ex.superset,
    sets: (ex.sets || []).map(s => ({ time: s.time, restSec: s.rest_sec, reps: s.reps, seconds: s.seconds, weight: s.weight, warmup: s.warmup, failure: s.failure, rir: s.rir, rpe: s.rpe, minutes: s.minutes, speed: s.speed, distance: s.distance, incline: s.incline })),
  })),
})

// What was (or would be) saved, read back the way get_workout reads a session, so the user can
// check it in the words the app uses ("12 × 12 kg", "1:00").
function viewOf(w, S, resolved, speedUnit = speedUnitOf(S)) {
  const withCustoms = { ...S, customEx: [...(S.customEx || []), ...resolved.customEx] }
  return {
    workout_id: w.id,
    date: w.d,
    start: hhmm(w.start),
    duration: w.end > w.start ? friendlyDuration(w.end - w.start) : null,
    name: w.name,
    unit: S.unit === 'lb' ? 'lb' : 'kg',
    volume: w.vol,
    ...(w.note ? { note: w.note } : {}),
    prs: (w.prs || []).map(id => resolved.resolved.find(r => r.id === id)?.name || id),
    exercises: w.entries.map(e => {
      const v = entryView(e, withCustoms, speedUnit)
      const r = resolved.resolved.find(x => x.id === e.id)
      return {
        id: e.id,
        name: v.name,
        ...(r?.input !== undefined && r.input !== v.name ? { you_said: r.input } : {}),
        ...(r?.created ? { new_custom_exercise: true } : {}),
        ...(r?.weightMeans ? { weight_means: r.weightMeans === 'each' ? 'per dumbbell' : 'both dumbbells together' } : {}),
        // The numbers spelled out next to the app's own label ("12×10 F": 12 kg, 10 reps, to
        // failure), so reading it back to the user cannot swap the weight and the reps.
        sets: e.sets.map((row, i) => row.min != null ? {
          // A cardio set: its minutes, the speed in the unit the call used (or the profile's), the
          // distance that follows, and the grade.
          label: v.sets[i].label,
          ...(row.at ? { time: hhmmss(row.at) } : {}),
          minutes: row.min,
          speed: Math.round(toSpeed(row.speed || 0, speedUnit) * 100) / 100, speed_unit: speedUnit,
          ...(speedUnit === 'mph' ? { distance_mi: Math.round((row.km ?? row.speed * row.min / 60) / KMH_PER_MPH * 100) / 100 } : { distance_km: Math.round((row.km ?? row.speed * row.min / 60) * 100) / 100 }),
          ...(row.incline ? { incline: row.incline } : {}),
          ...(row.rpe != null ? { rpe: row.rpe } : {}),
        } : ({
          label: v.sets[i].label,
          ...(row.at ? { time: hhmmss(row.at) } : {}),
          weight: Number(row.w) || 0,
          ...(row.sec != null ? { seconds: row.sec } : { reps: row.r }),
          ...(row.phase === 'warmup' ? { warmup: true } : {}),
          ...(row.failure ? { failure: true } : {}),
          ...(row.rir != null ? { rir: row.rir } : {}),
          ...(row.rpe != null ? { rpe: row.rpe } : {}),
        })),
        superset_group: v.superset_group,
        ...(e.note ? { note: e.note } : {}),
      }
    }),
  }
}

const setSchema = z.looseObject({
  reps: z.number().int().min(1).max(LOG_LIMITS.maxReps).optional().describe('Reps done. Give reps for a rep exercise, or seconds for a hold, never both in one exercise.'),
  seconds: z.number().min(1).max(LOG_LIMITS.maxSec).optional().describe('Seconds held, for a timed exercise (plank, hang, wall sit).'),
  weight: z.number().min(0).optional().describe('Load in `unit`. Omit or 0 for bodyweight. On an assistance machine it is the help (less is better). For dumbbells: as the profile logs that exercise (see weight_means in the reply).'),
  warmup: z.boolean().optional().describe('A warm-up set: kept out of volume, PRs and the next suggested weight.'),
  failure: z.boolean().optional().describe('Taken to failure.'),
  rir: z.number().min(0).max(10).optional().describe('Reps in reserve, if the user said it. Not with rpe.'),
  rpe: z.number().min(6).max(10).optional().describe('RPE, if the user said it. Not with rir. The only effort a cardio set takes.'),
  minutes: z.number().int().min(1).max(LOG_LIMITS.maxCardioMin).optional().describe('Cardio only (treadmill, bike, rower…): whole minutes of this interval. A cardio set is minutes plus speed or distance, never reps or weight.'),
  speed: z.number().min(0).optional().describe('Cardio: average speed in speed_unit. Omit when nobody said it.'),
  distance: z.number().positive().optional().describe('Cardio: distance covered, km (or miles with speed_unit mph), instead of the speed. Not with speed.'),
  incline: z.number().min(0).max(LOG_LIMITS.maxIncline).optional().describe('Cardio on foot (treadmill, stairs): grade in percent. Refused on a bike or rower.'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'HH:MM or HH:MM:SS, 24 h').optional().describe('When this set was finished, HH:MM or HH:MM:SS on the session date, if the user said it. Sets without one are placed from the ones around them by their rests.'),
  rest_sec: z.number().int().min(0).max(LOG_LIMITS.maxRestSec).optional().describe('Rest after this set, seconds, when it differs from the exercise\'s or session\'s rest_sec.'),
})

export const logWorkout = {
  name: 'log_workout',
  description: [
    'Log a workout the user describes into their openGym history (it syncs to all their devices). Turn what they said into exercises and one entry per set:',
    '"curls, 12 kg, 12/12/10" is three sets of {reps, weight: 12}; "3 sets of 12, except the last was 10" is 12, 12, 10.',
    'Ask instead of assuming when the weight, the number of sets or the reps are unclear.',
    'Exercises are matched against the user\'s library by name or id. A common name resolves to the library\'s default variant ("shoulder press" is the barbell one): when the reply\'s `name` differs from `you_said` and the variant matters (dumbbell vs barbell, machine vs cable), confirm with the user, or pass an id. If a name matches several exercises, or none, nothing is saved and `problems` lists candidates: ask the user which one, then call again with its id.',
    'Only set create_custom for an exercise the user confirms is not in the library.',
    'Call with dry_run: true first when you had to interpret anything, show the user the preview, and log it once they agree.',
    'Cardio is minutes per set plus speed or distance and an optional incline: "20 min treadmill walk at 3.5 mph, incline 7" is {exercise: "treadmill", sets: [{minutes: 20, speed: 3.5, incline: 7}]} with speed_unit "mph".',
    'Every set gets the time it was finished, shown as `time` in the reply: give a set\'s `time` when the user said it ("last set at 18:42"), and rests as `rest_sec` on the session, an exercise or a single set (the nearest wins). Without any, each set follows the one before after 2 minutes of rest, and a session with no duration_min lasts as long as its sets and rests.',
    'Supersets: give the exercises done as one superset (a pair, a tri-set, a circuit) the same `superset` label, next to each other in the list, e.g. bench and rows alternated are {exercise: "bench press", superset: "A", ...}, {exercise: "barbell row", superset: "A", ...}.',
    'Calling again with the same description does not log it twice.',
  ].join(' '),
  schema: {
    date: isoDate().optional().describe('YYYY-MM-DD the session was done; defaults to today. Not in the future.'),
    start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24 h').optional().describe('Start time HH:MM, if the user said it. Without it a session logged today ends now; one in the past starts at 18:00.'),
    duration_min: z.number().min(1).max(LOG_LIMITS.maxDurationMin).optional().describe('How long the session took, in minutes, if known.'),
    name: z.string().max(80).optional().describe('A name for the session, e.g. "Arms" or "Push day". Defaults to "Workout".'),
    note: z.string().max(500).optional().describe('A note on the whole session.'),
    unit: z.enum(['kg', 'lb']).optional().describe('The unit the user gave weights in; defaults to the profile\'s. Converted when it differs.'),
    speed_unit: z.enum(['kmh', 'mph']).optional().describe('The unit cardio speeds (and distances: km or mi) are given in; defaults to the profile\'s.'),
    rest_sec: z.number().int().min(0).max(LOG_LIMITS.maxRestSec).optional().describe('Rest between sets for the whole session, seconds. Defaults to 120.'),
    exercises: z.array(z.looseObject({
      exercise: z.string().min(1).max(120).describe('Exercise name as the user said it ("dumbbell curl"), or an exercise id from search_exercises or an earlier answer.'),
      create_custom: z.boolean().optional().describe('Create this as the user\'s own exercise when the library has nothing matching. Only after the user confirms.'),
      body_part: z.enum(BODY_PARTS).optional().describe('Body part of a new custom exercise, when its name does not say.'),
      note: z.string().max(280).optional().describe('A note on this exercise today.'),
      rest_sec: z.number().int().min(0).max(LOG_LIMITS.maxRestSec).optional().describe('Rest after each set of this exercise, seconds, over the session\'s rest_sec.'),
      superset: z.string().max(20).optional().describe('A superset label ("A", "B"). Exercises next to each other with the same label were done as one superset (a pair, a tri-set, a circuit). A label on one exercise alone is no superset; the same label on exercises apart comes back as a problem.'),
      sets: z.array(setSchema).min(1).max(LOG_LIMITS.maxSets),
    })).min(1).max(LOG_LIMITS.maxExercises),
    dry_run: z.boolean().optional().describe('Build and return the preview without saving anything.'),
    allow_duplicate: z.boolean().optional().describe('Log it even though the same sets are already logged that day (a genuine second session). Give it a different start or name too.'),
  },
  handler: async (params, { env = process.env, fetchImpl } = {}) => {
    const cfg = apiConfig(env)
    const opts = fetchImpl ? { fetchImpl } : {}
    // One clock for every attempt: a retry after a conflict files the same workout, not a later one.
    const now = Date.now()
    const paths = profilePaths(cfg)
    const saves = savesOf(crypto.createHash('sha256').update(cfg.token).digest('hex'), now)
    if (!params.dry_run && saves.length >= WRITE_LIMIT) {
      throw fail('ERATE', `log_workout already saved ${WRITE_LIMIT} workouts in the last hour, the most it takes in one go; nothing was saved. Wait a bit, or log the rest in the app.`)
    }
    const input = inputOf({ ...params, date: params.date || localIso(new Date(now)) })

    const me = await apiFetch(cfg, paths.me, opts)
    const uid = me.body?.user?.id
    // A guard that cannot read whose token this is refuses rather than steps aside.
    if (typeof uid !== 'string' || !uid) throw fail('EAPI', `the openGym server did not say which profile the token belongs to (GET ${paths.me}); nothing was saved`)
    const local = localUid()
    if (local && local !== uid) {
      // The ids go to the operator on stderr, not into the model's context (state.js ambiguousUid).
      console.error(`[opengym-mcp] OPENGYM_TOKEN is for profile ${uid}, this server reads ${local}`)
      throw fail('EPROFILE', 'OPENGYM_TOKEN belongs to another profile than the one this server reads: pair again from the right profile, or set OPENGYM_UID to match (the ids are on the server\'s stderr)')
    }

    let got = await apiFetch(cfg, paths.data, opts)
    // A description without a unit is in the profile's, as the profile was when first read: a
    // retry after another device switched kg ↔ lb reads the same numbers the same way.
    let unit = null, meanings = null
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const doc = got.body?.state
      if (!doc || typeof doc !== 'object') {
        throw fail('ENOSTATE', 'this profile has no synced data on the server yet: open openGym and sign in on a device once, then try again')
      }
      // The document exactly as the server sent it, plus the workout: anything else in the PUT —
      // a default filled in here — would be stamped as an edit made now and land on every device.
      const S = structuredClone(doc)
      unit = unit || (S.unit === 'lb' ? 'lb' : 'kg')
      // The profile's own exercises indexed for the build, as the app has them: a custom one-arm
      // dumbbell press counts one bell, a custom assisted machine folds towards less help.
      const built = withCustomsIndexed(S, () => buildLoggedWorkout(S, input, { now, unit, meanings }))
      if (built.problems) {
        return { logged: false, problems: built.problems, next: 'Nothing was saved. Settle these with the user (pick a candidate id, fix a set) and call again.' }
      }
      // What each dumbbell weight meant on the first read stays what it means on a retry.
      meanings = meanings || Object.fromEntries(built.workout.entries.map(e => [e.id, e.target?.dbLoad || 'as']))
      const su = params.speed_unit || speedUnitOf(S)
      if (params.dry_run) {
        // Filed into a throw-away copy, so the preview carries the PR badges the save will give
        // (they are decided against the history around it); a duplicate previews the description.
        const dup = findDuplicate(S, built.workout)
        const refused = dup && (dup.sameRequest || !params.allow_duplicate)
        let shown = built.workout, against = S
        if (!refused) {
          const copy = structuredClone(S)
          const tried = withCustomsIndexed({ customEx: [...(copy.customEx || []), ...built.customEx] }, () =>
            appendLoggedWorkout(copy, built, { now, allowDuplicate: params.allow_duplicate === true }))
          if (tried.added) { shown = tried.workout; against = copy }
        }
        return { logged: false, dry_run: true, would_log: viewOf(shown, against, built, su), ...(refused ? { duplicate_of: dup.workout.id } : {}) }
      }
      const added = withCustomsIndexed({ customEx: [...(S.customEx || []), ...built.customEx] }, () =>
        appendLoggedWorkout(S, built, { now, allowDuplicate: params.allow_duplicate === true }))
      if (!added.added) {
        // Grouped another way than the one on file: log_workout cannot edit, the app's History can.
        // The same request (its id: labels are not in it) is that session, so logging it again
        // would count it twice. Another request with the same sets on the same day may be a second
        // session, so it keeps both ways out. Nothing is said about the sets: the session on file
        // may have been edited since.
        const DUP = 'This session is already in the history; nothing was added.'
        const message = sameSupersets(added.workout.entries, built.workout.entries)
          ? `${DUP} If it really was a second session, call again with allow_duplicate: true and a different start or name.`
          : added.workout.id === built.workout.id
            ? `${DUP} Its supersets there differ from this call's: change them in the app's History rather than logging it again.`
            : 'A session with the same sets is already in the history that day, grouped into other supersets; nothing was added. If this is that session, change its supersets in the app\'s History; if it really was a second session, call again with allow_duplicate: true and a different start or name.'
        return { logged: false, duplicate: true, workout_id: added.workout.id, date: added.workout.d, message }
      }
      const put = await apiFetch(cfg, paths.data, { ...opts, method: 'PUT', body: { state: S, baseRev: got.body.rev ?? 0, ...(typeof doc._wid === 'string' ? { baseWid: doc._wid } : {}) } })
      if (put.status !== 409) {
        invalidate()
        saves.push(now)
        // The operator's trail (stderr, as the profile guard's): which workout went in, for what
        // day and at which revision. Never the token, and nothing the model sees.
        const sets = added.workout.entries.reduce((n, e) => n + e.sets.length, 0)
        console.error(`[opengym-mcp] log_workout saved ${added.workout.id} for ${added.workout.d} (${added.workout.entries.length} exercises, ${sets} sets), rev ${put.body?.rev ?? '?'}`)
        return { logged: true, ...viewOf(added.workout, S, built, su), revision: put.body?.rev ?? null }
      }
      // Another device wrote in between: the server sent its current document back with the 409,
      // so the workout is built again on top of that one. A 409 without one (a proxy's page) is
      // not something to build on.
      if (!put.body?.state || typeof put.body.state !== 'object' || typeof put.body.rev !== 'number') {
        throw fail('EAPI', 'the openGym server answered 409 without the current profile; nothing was saved')
      }
      got = { status: 200, body: { state: put.body.state, rev: put.body.rev } }
    }
    throw fail('ECONFLICT', `the profile kept changing on the server (${MAX_ATTEMPTS} attempts); nothing was saved, try again in a moment`)
  },
}

// xquest: correcting when sets were done in a saved workout (Discord: a late session logged after
// midnight, or a past one whose sets carried the time they were typed in). The app's set menu has
// the same "Time done" row (sheets.jsx SetTime); both read a clock time on the day nearest the
// set's own time, so 00:20 in a session begun at 23:00 is the next morning (lib/set-time.js).
const editSetTimes = {
  name: 'edit_set_times',
  description: [
    'Change when sets of a saved workout were done, e.g. "my sets yesterday were from 18:00, not midnight" or "the last bench set was at 19:05".',
    'Get the workout first (get_workout or list_workouts): give its id, and per set the exercise (its id from get_workout, or its 1-based position in the workout) and the set\'s 1-based number in that exercise\'s sets list, with the new time as HH:MM (24 h).',
    'A time after midnight in a late session counts as the next day automatically.',
    'To move every set by the same amount, pass shift_min instead of sets (e.g. -390 to move them 6.5 hours earlier); with start_too the session\'s start and end move with them.',
    'To file the whole workout on another day or start time (a Monday session finished after midnight that shows as Tuesday, or one logged on the wrong day), pass move_to { date, time }: the day it is listed on, its start and end and every set time move together, like Change date & time in the app, and PR badges are worked out again.',
    'Times are clock times in the workout\'s own timezone (get_workout gives it, with start_time and each set\'s time).',
    'Use dry_run: true to preview. Only done sets can be given a time.',
  ].join(' '),
  schema: {
    workout_id: z.string().min(1).max(80),
    sets: z.array(z.object({
      exercise: z.union([z.string().min(1).max(120), z.number().int().min(1)]).describe('exercise id from get_workout, or its 1-based position'),
      set: z.number().int().min(1).describe('1-based number in that exercise\'s sets list (warm-ups included, as get_workout lists them)'),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24 h'),
    })).min(1).max(100).optional(),
    shift_min: z.number().int().min(-2880).max(2880).optional().describe('move every timed set by this many minutes instead'),
    start_too: z.boolean().optional().describe('with shift_min: move the session\'s start and end as well'),
    move_to: z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD').describe('the day the workout belongs to'),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24 h').optional().describe('its new start; left out, the start time stays'),
    }).optional().describe('move the whole workout (day, start, end, every set) instead'),
    dry_run: z.boolean().optional(),
  },
  handler: async (params, { env = process.env, fetchImpl } = {}) => {
    if ([params.sets, params.shift_min, params.move_to].filter(v => v != null).length !== 1) throw fail('EINVALID', 'give one of sets, shift_min or move_to')
    const cfg = apiConfig(env)
    const opts = fetchImpl ? { fetchImpl } : {}
    const paths = profilePaths(cfg)
    const now = Date.now()
    let got = await apiFetch(cfg, paths.data, opts)
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const doc = got.body?.state
      if (!doc || typeof doc !== 'object') throw fail('ENOSTATE', 'this profile has no synced data on the server yet')
      const S = structuredClone(doc)
      const w = (S.workouts || []).find(x => x && x.id === params.workout_id)
      if (!w) return { saved: false, problem: `no workout with id ${params.workout_id}: list_workouts gives the ids` }
      const changed = []
      const problems = []
      const tz = zoneOf(w.tz, S.tz)
      let warning = null
      if (params.move_to) {
        const time = params.move_to.time || clockIn(w.start, tz) || '18:00'
        const start = startIn(params.move_to.date, time, tz)
        const length = Math.max(0, (Number(w.end) || Number(w.start) || start) - (Number(w.start) || start))
        if (!(start > 0)) return { saved: false, problems: ['that date and time could not be read'] }
        if (start + length > now + 60000) return { saved: false, problems: [`${params.move_to.date} ${time} (${tz}) would end in the future`] }
        const delta = Number(w.start) > 0 ? start - Number(w.start) : 0
        const was = { date: w.d, start_time: clockIn(w.start, tz) }
        w.entries = shiftSetTimes(w.entries, delta)
        w.d = params.move_to.date
        w.start = start
        w.end = start + length
        // Set times that were typed in long after the session (or before it) stay outside it after
        // the move: say so, so they can be brought in with shift_min.
        const out = (w.entries || []).flatMap(e => (e?.sets || []).map(x => Number(x?.at) || 0)).filter(at => at > 0 && (at < w.start - 3600000 || at > w.end + 3600000)).length
        if (out) warning = `${out} set time(s) lie more than an hour outside the session (they were ticked at another time); move them with shift_min (without start_too) if they should sit inside it`
        changed.push({ moved: { from: was, to: { date: w.d, start_time: clockIn(w.start, tz), end_time: clockIn(w.end, tz), timezone: tz } } })
      } else if (params.shift_min != null) {
        const delta = params.shift_min * 60000
        w.entries = shiftSetTimes(w.entries, delta)
        if (params.start_too) {
          w.start += delta; if (w.end) w.end += delta
          // The day it is listed on follows its start, as the app files a session.
          w.d = dayIn(w.start, tz)
        }
        changed.push(`every timed set moved ${params.shift_min} min${params.start_too ? `, with the start and end (now ${w.d} ${clockIn(w.start, tz)} ${tz})` : ''}`)
      } else {
        for (const c of params.sets) {
          const e = typeof c.exercise === 'number' ? w.entries?.[c.exercise - 1] : (w.entries || []).find(x => x && x.id === c.exercise)
          const row = e?.sets?.[c.set - 1]
          if (!e) { problems.push(`exercise ${c.exercise} is not in this workout`); continue }
          if (!row) { problems.push(`${e.id} has no set ${c.set}`); continue }
          if (!row.done) { problems.push(`${e.id} set ${c.set} is not done`); continue }
          const at = atClockIn(c.time, Number(row.at) > 0 ? Number(row.at) : w.start, tz)
          if (at > now + 60000) { problems.push(`${e.id} set ${c.set}: ${c.time} would be in the future`); continue }
          row.at = at
          changed.push({ exercise: e.id, set: c.set, time: clockIn(at, tz), at })
        }
      }
      if (problems.length) return { saved: false, problems, next: 'Nothing was saved. Fix these (get_workout shows the exercises and sets) and call again.' }
      if (params.dry_run) return { saved: false, dry_run: true, would_change: changed, ...(warning ? { warning } : {}) }
      stampWorkout(w, now)
      // A workout on another day takes its place in history, and the PR badges follow the new order
      // (lib/workout-date.ts moveWorkout, what the app's Change date & time does).
      if (params.move_to || params.start_too) {
        const filed = insertChronological((S.workouts || []).filter(x => x !== w), w)
        S.workouts = rebuildPrHistory(filed, (w.entries || []).map(e => e.id), w) || filed
      }
      const put = await apiFetch(cfg, paths.data, { ...opts, method: 'PUT', body: { state: S, baseRev: got.body.rev ?? 0, ...(typeof doc._wid === 'string' ? { baseWid: doc._wid } : {}) } })
      if (put.status !== 409) { invalidate(); return { saved: true, workout_id: w.id, changed, ...(warning ? { warning } : {}), revision: put.body?.rev ?? null } }
      if (!put.body?.state || typeof put.body.rev !== 'number') throw fail('EAPI', 'the openGym server answered 409 without the current profile; nothing was saved')
      got = { status: 200, body: { state: put.body.state, rev: put.body.rev } }
    }
    throw fail('ECONFLICT', 'the profile kept changing on the server; nothing was saved, try again in a moment')
  },
}

export { editSetTimes }
export const WRITE_TOOLS = [logWorkout, editSetTimes]
