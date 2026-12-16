/* xquest addition: the nutrition tools (food, water, supplements), over api/nutrition/routes.js.
   They read and write through the api with the request's token like the plan's write tools: a
   scoped token on /api/token/nutrition (Nutrition at See to read, Change directly to write), a
   paired session on the app's own /api/nutrition. */
import { z } from 'zod'
import { apiConfig, apiFetch, isScoped, TIMEOUT_MS } from './api-client.js'

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack']
const WHEN = ['any', 'morning', 'midday', 'evening', 'bedtime', 'pre-workout', 'post-workout', 'with-meal']
const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')
const amount = (max, what) => z.number().min(0).max(max).describe(what)
const fail = (code, message) => Object.assign(new Error(message), { code })
const nutrientAmounts = () => z.record(z.string().min(1).max(60), z.number().min(0).max(100000).nullable())
  .describe('amounts for the user\'s tracked nutrients (the `nutrients` list in get_nutrition), by key or name, in each one\'s unit: e.g. { "caffeine": 95, "vitamin-c": 40 }. null clears one.')

const pathOf = cfg => (isScoped(cfg.token) ? '/api/token/nutrition' : '/api/nutrition')

async function read(range = {}) {
  const cfg = apiConfig()
  const q = new URLSearchParams(Object.entries(range).filter(([, v]) => v))
  const r = await apiFetch(cfg, pathOf(cfg) + (q.size ? '?' + q : ''))
  return r.body
}
async function write(ops) {
  const cfg = apiConfig()
  const r = await apiFetch(cfg, pathOf(cfg), { method: 'POST', body: { ops: Array.isArray(ops) ? ops : [ops] } })
  if (r.status === 409) throw fail('ECONFLICT', r.body?.error || 'conflict')
  return r.body
}
// What a write answers: what changed, and the day as it is now (totals, what is still due).
const answer = out => ({ saved: true, results: out.results, days: out.view?.days || [], targets: out.view?.targets })

// A meal's photo as an image the model can look at. A scoped token reads it from the nutrition
// route (only photos a meal names); a paired session from the app's own media route.
const PHOTO_MAX = 5 * 1024 * 1024
async function photoBytes(cfg, hash) {
  const url = cfg.base + (isScoped(cfg.token) ? '/api/token/nutrition/photo?hash=' + hash : '/api/media/' + hash)
  let res
  try { res = await fetch(url, { headers: { authorization: 'Bearer ' + cfg.token }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) }) }
  catch { throw fail('EAPI', 'could not reach the server for the photo') }
  if (!res.ok) return null
  const buf = Buffer.from(await res.arrayBuffer())
  return buf.length && buf.length <= PHOTO_MAX ? { data: buf.toString('base64'), mimeType: (res.headers.get('content-type') || 'image/jpeg').split(';')[0] } : null
}

export const NUTRITION_TOOLS = [
  {
    name: 'get_nutrition',
    description: 'The user\'s diet log (each day also lists its `meals`: breakfast, lunch, dinner, snack, each with its foods, its photos of the plate, a note and its own totals): daily targets (kcal, protein, carbs, fat, water ml), their supplement list (with ids), the nutrients they track beyond macros (`nutrients`: key, name, unit, group "main" = shown beside the calories like caffeine, "micro" = the micronutrients section, and a daily target that is a goal or a limit), and each day from `from` to `to` (default the last 7 days, newest first) with every food (its tracked nutrient amounts in `n`), water entry and supplement taken, the day\'s totals (tracked nutrients in totals.nutrients), and the daily supplements still due. Dates are in the user\'s own time zone; `today` in the answer is their today. Read this before logging, to get entry and supplement ids.',
    schema: {
      from: date().optional().describe('first day, YYYY-MM-DD'),
      to: date().optional().describe('last day, YYYY-MM-DD (default today)'),
    },
    handler: ({ from, to }) => read({ from, to }),
  },
  {
    name: 'log_food',
    description: 'Log one or more foods the user ate (for several foods eaten together as one breakfast, lunch, dinner or snack, log_meal is the better fit). Estimate kcal and macros (grams) from what they describe when they do not give them, and say that you estimated. Add amounts for the nutrients they track (`nutrients`, see get_nutrition) when the food has them: always caffeine for coffee, tea, energy drinks, cola and pre-workout if caffeine is tracked. `date` defaults to the user\'s today.',
    schema: {
      date: date().optional(),
      foods: z.array(z.object({
        name: z.string().min(1).max(120),
        meal: z.enum(MEALS).optional().describe('default snack'),
        amount: z.string().max(40).optional().describe('free text, e.g. "200 g" or "2 slices"'),
        kcal: amount(20000, 'kilocalories').optional(),
        protein: amount(2000, 'grams').optional(),
        carbs: amount(2000, 'grams').optional(),
        fat: amount(2000, 'grams').optional(),
        nutrients: nutrientAmounts().optional(),
        ref: z.object({ id: z.string().regex(/^(usda|off):[0-9A-Za-z_-]{1,40}$/), g: z.number().min(0).max(10000) }).optional().describe('the search_foods food this came from and the grams eaten'),
        note: z.string().max(500).optional(),
      })).min(1).max(30),
    },
    handler: async ({ date, foods }) => answer(await write(foods.map(f => ({ op: 'addFood', ...(date ? { date } : {}), ...f })))),
  },
  {
    name: 'update_food',
    description: 'Change a logged food (its id and date from get_nutrition). Only the fields given change.',
    schema: {
      date: date(), id: z.string().min(1),
      name: z.string().min(1).max(120).optional(), meal: z.enum(MEALS).optional(), amount: z.string().max(40).optional(),
      kcal: amount(20000, 'kilocalories').nullable().optional(), protein: amount(2000, 'grams').nullable().optional(),
      carbs: amount(2000, 'grams').nullable().optional(), fat: amount(2000, 'grams').nullable().optional(), note: z.string().max(500).optional(),
      nutrients: nutrientAmounts().optional().describe('only the ones given change; null clears one'),
    },
    handler: async params => answer(await write({ op: 'updateFood', ...params })),
  },
  {
    name: 'log_water',
    description: 'Log water the user drank, in millilitres (a glass is about 250 ml, a bottle 500 to 750 ml). `date` defaults to today.',
    schema: { ml: z.number().positive().max(5000), date: date().optional() },
    handler: async ({ ml, date }) => answer(await write({ op: 'addWater', ml, ...(date ? { date } : {}) })),
  },
  {
    name: 'log_supplement',
    description: 'Mark supplements as taken (creatine and the rest of their list). `supplement` is an id or a name from the list; `dose` defaults to the supplement\'s usual dose. Use undo: true to take back the last one marked that day.',
    schema: {
      supplements: z.array(z.object({ supplement: z.string().min(1), dose: z.number().min(0).max(100000).optional() })).min(1).max(20),
      date: date().optional(),
      undo: z.boolean().optional(),
    },
    handler: async ({ supplements, date, undo }) => answer(await write(supplements.map(s => ({ op: undo ? 'untakeSupplement' : 'takeSupplement', ...(date ? { date } : {}), ...s })))),
  },
  {
    name: 'delete_nutrition_entry',
    description: 'Delete one logged food, water entry or taken supplement by its id and date (from get_nutrition). Ask the user first unless they asked for exactly this.',
    schema: { date: date(), id: z.string().min(1) },
    handler: async ({ date, id }) => answer(await write({ op: 'removeEntry', date, id })),
  },
  {
    name: 'set_nutrition_targets',
    description: 'Set the user\'s daily targets. Only the ones given change; null clears one.',
    schema: {
      kcal: amount(20000, 'kilocalories a day').nullable().optional(), protein: amount(2000, 'grams a day').nullable().optional(),
      carbs: amount(2000, 'grams a day').nullable().optional(), fat: amount(2000, 'grams a day').nullable().optional(),
      waterMl: amount(20000, 'millilitres a day').nullable().optional(),
    },
    handler: async params => answer(await write({ op: 'setTargets', ...params })),
  },
  {
    name: 'save_supplement',
    description: 'Add a supplement to the user\'s list, or change one (give its id). `daily: true` puts it on the daily checklist; `active: false` pauses it without deleting its history.',
    schema: {
      id: z.string().optional().describe('to change an existing one'),
      name: z.string().min(1).max(60).optional(),
      dose: z.number().min(0).max(100000).nullable().optional(),
      unit: z.string().max(12).optional().describe('g, mg, mcg, ml, IU, capsule, tablet, scoop, serving'),
      when: z.enum(WHEN).optional(),
      daily: z.boolean().optional(), active: z.boolean().optional(),
      note: z.string().max(500).optional(),
    },
    handler: async params => {
      if (!params.id && !params.name) throw fail('EINPUT', 'a new supplement needs a name')
      return answer(await write({ op: 'saveSupplement', ...params }))
    },
  },
  {
    name: 'remove_supplement',
    description: 'Remove a supplement from the user\'s list (what was already taken stays in the log). Needs confirm: true, after the user said yes.',
    schema: { id: z.string().min(1), confirm: z.literal(true) },
    handler: async ({ id }) => answer(await write({ op: 'removeSupplement', id })),
  },
]

NUTRITION_TOOLS.push(
  {
    name: 'save_nutrient',
    description: 'Track a nutrient, or change one the user tracks (give its key). The user decides what they track: add one when they ask to follow it (e.g. fiber, sugar, omega-3, vitamin K), and change its target or unit when they say so. group "main" shows it beside the calories (like caffeine), "micro" in the micronutrients section. target is a daily amount; kind "goal" is one to reach, "limit" one to stay under (caffeine, sodium, sugar). active: false hides it without deleting.',
    schema: {
      key: z.string().max(60).optional().describe('to change an existing one (from get_nutrition)'),
      name: z.string().min(1).max(40).optional(),
      unit: z.string().max(12).optional().describe('mg, mcg, g, IU, ...'),
      group: z.enum(['main', 'micro']).optional(),
      target: z.number().min(0).max(100000).nullable().optional(),
      kind: z.enum(['goal', 'limit']).optional(),
      active: z.boolean().optional(),
    },
    handler: async params => {
      if (!params.key && !params.name) throw fail('EINPUT', 'a new nutrient needs a name')
      return answer(await write({ op: 'saveNutrient', ...params }))
    },
  },
  {
    name: 'remove_nutrient',
    description: 'Stop tracking a nutrient (amounts already logged stay on their foods). Needs confirm: true, after the user said yes.',
    schema: { key: z.string().min(1), confirm: z.literal(true) },
    handler: async ({ key }) => answer(await write({ op: 'removeNutrient', key })),
  },
)

NUTRITION_TOOLS.push(
  {
    name: 'log_meal',
    description: 'Log a whole meal: several foods eaten together as one breakfast, lunch, dinner or snack, each with its own kcal, macros and tracked nutrients (estimate from what the user describes or from the meal\'s photo, and say that you estimated). `note` is a note on the meal as a whole (where, how it felt). `date` defaults to the user\'s today. Foods already logged for that meal stay; this adds to them.',
    schema: {
      date: date().optional(),
      meal: z.enum(MEALS),
      foods: z.array(z.object({
        name: z.string().min(1).max(120),
        amount: z.string().max(40).optional().describe('free text, e.g. "200 g" or "2 slices"'),
        kcal: amount(20000, 'kilocalories').optional(),
        protein: amount(2000, 'grams').optional(),
        carbs: amount(2000, 'grams').optional(),
        fat: amount(2000, 'grams').optional(),
        nutrients: nutrientAmounts().optional(),
        ref: z.object({ id: z.string().regex(/^(usda|off):[0-9A-Za-z_-]{1,40}$/), g: z.number().min(0).max(10000) }).optional().describe('the search_foods food this came from and the grams eaten'),
        note: z.string().max(500).optional(),
      })).min(1).max(30),
      note: z.string().max(500).optional(),
    },
    handler: async ({ date, meal, foods, note }) => answer(await write({ op: 'logMeal', meal, foods, ...(date ? { date } : {}), ...(note !== undefined ? { note } : {}) })),
  },
  {
    name: 'get_meal_photos',
    description: 'Look at the photos the user took of a meal in the app (at most 6 a meal), to see what they ate and estimate it: then log what is on the plate with log_meal (or correct what is logged with update_food). Give the date and, to narrow it, the meal; without a meal, every meal of that day that has photos.',
    schema: { date: date().optional().describe('default today'), meal: z.enum(MEALS).optional() },
    handler: async ({ date: day, meal }) => {
      const cfg = apiConfig()
      const v = await read(day ? { from: day, to: day } : {})
      const d = day ? v.days?.find(x => x.date === day) : v.days?.[0]
      const meals = (d?.meals || []).filter(m => m.photos?.length && (!meal || m.meal === meal))
      const content = []
      const summary = []
      for (const m of meals) {
        summary.push(`${m.meal}: ${m.photos.length} photo(s); logged: ${m.foods.map(f => f.name).join(', ') || 'nothing yet'}${m.note ? '; note: ' + m.note : ''}`)
        for (const p of m.photos) {
          const img = await photoBytes(cfg, p.hash)
          if (img) content.push({ type: 'image', ...img })
          else summary.push(`  (one ${m.meal} photo could not be loaded)`)
        }
      }
      if (!meals.length) summary.push(`No meal photos on ${d?.date || day || 'that day'}${meal ? ' for ' + meal : ''}.`)
      return { mcpContent: [{ type: 'text', text: `${d?.date || day}\n` + summary.join('\n') }, ...content] }
    },
  },
  {
    name: 'search_foods',
    description: 'Look foods up in the food database instead of estimating: `query` searches about 13,600 USDA foods by name (any language works best in English, e.g. "oats rolled dry"), `barcode` finds a packaged product in Open Food Facts (the digits under the bars). Each food comes per 100 g (or 100 ml for drinks) with kcal, protein, carbs, fat, fiber, sugar, other nutrients in `n` (mg or mcg as usual for each) and typical portions in grams. Scale to what was eaten, then log it with log_food or log_meal, passing ref { id, g } so the app knows the source.',
    schema: {
      query: z.string().min(2).max(100).optional(),
      barcode: z.string().regex(/^[\d\s-]{8,20}$/).optional(),
      limit: z.number().int().min(1).max(20).optional().describe('default 8, for query'),
    },
    handler: async ({ query, barcode, limit }) => {
      if (!query === !barcode) throw fail('EINVALID', 'give either query or barcode')
      const cfg = apiConfig()
      const base = isScoped(cfg.token) ? '/api/token/foods/' : '/api/foods/'
      const r = await apiFetch(cfg, base + (barcode
        ? 'barcode?code=' + encodeURIComponent(barcode.replace(/[\s-]/g, ''))
        : 'search?' + new URLSearchParams({ q: query, limit: String(limit || 8) })))
      if (r.status === 404) return { found: false, note: 'Open Food Facts does not know this product: estimate it, or ask the user for the label.' }
      if (r.status >= 400) throw fail('EAPI', r.body?.error || 'the food lookup failed')
      return barcode ? { found: true, food: r.body.food, source: r.body.source } : { foods: r.body.foods, source: r.body.source }
    },
  },
  {
    name: 'copy_meal',
    description: 'Log a meal again: copies the foods of `meal` on `from` to `date` (default today), as `toMeal` (default the same meal). For "same breakfast as yesterday". Photos are not copied.',
    schema: { from: date(), meal: z.enum(MEALS), date: date().optional(), toMeal: z.enum(MEALS).optional() },
    handler: async params => answer(await write({ op: 'copyMeal', ...params })),
  },
)

const NUTRITION_READS = ['get_nutrition', 'get_meal_photos', 'search_foods']
export const NUTRITION_NEEDS = Object.fromEntries(NUTRITION_TOOLS.map(t => [t.name, ['nutrition', NUTRITION_READS.includes(t.name) ? 'view' : 'apply']]))
export const NUTRITION_WRITES = NUTRITION_TOOLS.filter(t => !NUTRITION_READS.includes(t.name)).map(t => t.name)
export const NUTRITION_INSTRUCTIONS = 'It also keeps their diet: food with kcal and macros plus the nutrients they track (caffeine, micronutrients, whatever they added), water, and supplements such as creatine (get_nutrition first; log_meal for a breakfast, lunch, dinner or snack of several foods, log_food for single foods, log_water, log_supplement; get_meal_photos to look at the photos they took of a meal and log what is on the plate; copy_meal to repeat one; search_foods to look up real numbers by name or barcode rather than estimate; save_supplement and remove_supplement to manage their supplement list; save_nutrient and remove_nutrient for what they track; set_nutrition_targets for daily goals).'
