/* xquest addition: the friends tools (read only), over api/friends/routes.js. A friend is
   someone the user added in the app with a friend code; each friend decides what the user may
   see of them (key numbers, workouts, plans, body weight, measurements). A scoped token reads
   /api/token/friends (Friends at See), a paired session the app's own /api/friends. */
import { z } from 'zod'
import { apiConfig, apiFetch, isScoped } from './api-client.js'
import { exOr } from '../../frontend/src/lib/exercises.ts'

const base = cfg => (isScoped(cfg.token) ? '/api/token/friends' : '/api/friends')
const today = () => new Date().toISOString().slice(0, 10)
async function get(path, params = {}) {
  const cfg = apiConfig()
  const q = new URLSearchParams(Object.entries({ today: today(), ...params }).filter(([, v]) => v))
  const r = await apiFetch(cfg, base(cfg) + path + '?' + q)
  if (r.status === 404) throw Object.assign(new Error('not a friend of the user (or they share nothing)'), { code: 'ENOTFOUND' })
  return r.body
}
// Exercise ids -> names, so the assistant reads "Bench Press", not an id.
function named(view) {
  const custom = new Map((view.customEx || []).map(c => [String(c.id), c.name]))
  const name = id => custom.get(String(id)) || exOr(id)?.n || String(id)
  for (const w of view.workouts?.list || []) for (const e of w.entries || []) e.name = name(e.id)
  for (const l of view.metrics?.stats?.lifts || []) l.name = name(l.id)
  for (const r of view.plans?.routines || []) for (const e of r.ex || []) e.name = name(e.id)
  return view
}

export const FRIENDS_TOOLS = [
  {
    name: 'list_friends',
    description: 'The user\'s friends in openGym (people they added with a friend code) with what each shares with the user (`theirs`: metrics, workouts, plans, bodyweight, measurements) and a summary: last workout date, sessions this week, streak in weeks, recent personal records. Also open friend requests. Use the friend\'s `user.id` with get_friend.',
    schema: {},
    handler: () => get(''),
  },
  {
    name: 'get_friend',
    description: 'One friend\'s training as they share it with the user: key numbers and weekly stats (with their best lifts), their recent workouts (exercises with every set: w = weight in their unit, r = reps), and their plans, body weight or measurements if shared. Only what that friend chose to share is there. Use it to compare lifts or to cheer them on; never claim to see what is not in the answer.',
    schema: {
      uid: z.string().min(1).max(64).describe('the friend\'s user.id from list_friends'),
      before: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('older workouts: only those before this date'),
    },
    handler: async ({ uid, before }) => named(await get('/view', { uid, before })),
  },
]
export const FRIENDS_NEEDS = Object.fromEntries(FRIENDS_TOOLS.map(t => [t.name, ['friends', 'view']]))
export const FRIENDS_INSTRUCTIONS = 'The user can add friends in the app; list_friends and get_friend show friends\' lifts as each friend shares them (read only).'
