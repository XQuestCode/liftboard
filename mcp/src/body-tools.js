/* xquest: log_bodyweight. A weigh-in the user tells their assistant ("82.4 this morning") goes
   into the body-weight log through the same read-change-write path as the routine tools
   (routine-tools.js writePlan: rate limit, profile guard, retry on a conflict), using the app's
   own weigh-in code so the day's value follows the profile's daily-value setting. */
import { z } from 'zod'
import { writePlan } from './routine-tools.js'
import { addWeighIn, dayOf, readingsOf } from '../../frontend/src/lib/weigh-ins.js'

const LB = 0.45359237

export const logBodyweight = {
  name: 'log_bodyweight',
  description: 'Log a body-weight reading the user gives you into their body-weight log (syncs to all their devices). Weight in the profile\'s unit unless `unit` says otherwise. A second reading at the same time on the same day corrects the first. Use get_bodyweight to read the log.',
  schema: {
    weight: z.number().min(20).max(400).describe('The weight, in `unit` (the profile\'s unit when omitted).'),
    unit: z.enum(['kg', 'lb']).optional().describe('Unit the user gave the weight in; converted when it differs from the profile\'s.'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD').optional().describe('Day of the weigh-in, YYYY-MM-DD; defaults to today.'),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24 h').optional().describe('Time of day HH:MM, if the user said it.'),
    dry_run: z.boolean().optional(),
  },
  handler: async (p, { env = process.env, fetchImpl } = {}) => {
    const today = dayOf(Date.now())
    const d = p.date || today
    if (d > today) return { saved: false, problems: [{ field: 'date', problem: 'a weigh-in cannot be in the future' }] }
    return writePlan({
      env, fetchImpl, dryRun: p.dry_run === true,
      change: S => {
        const profileUnit = S.unit === 'lb' ? 'lb' : 'kg'
        const given = p.unit || profileUnit
        // Body weight is stored in the profile's unit, as the app keeps it.
        const w = given === profileUnit ? p.weight : given === 'lb' ? p.weight * LB : p.weight / LB
        const r = addWeighIn(S, { d, at: p.time || null, w })
        if (!r) return { problems: [{ field: 'weight', problem: 'not a weight that can be logged' }] }
        return { reading: r, unit: profileUnit, what: `weigh-in ${d}` }
      },
      view: (S, out) => {
        const day = (S.bodyweight || []).find(b => b.d === d)
        return { date: d, unit: out.unit, logged: { weight: out.reading.w, time: out.reading.at || null }, day_value: day?.w ?? null, readings_that_day: day ? readingsOf(day).length : 0 }
      },
    })
  },
}

export const BODY_TOOLS = [logBodyweight]
