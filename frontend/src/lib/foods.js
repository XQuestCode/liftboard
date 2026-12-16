// xquest addition: the food catalogue (api/nutrition/foods-routes.js, ported from openNutrition).
// USDA foods by name and packaged foods by barcode (Open Food Facts), each per 100 g or 100 ml;
// foodFields scales one to the grams eaten, in the shape the meal sheet logs.
import { api } from './api.js'
import { round } from './nutrition.js'
import { getLang } from './i18n.js'

const MACROS = ['kcal', 'protein', 'carbs', 'fat']

export async function searchFoods(q, { limit = 8 } = {}) {
  // The app's language lets German, French, Italian, Spanish and Portuguese words find USDA's English names.
  const s = new URLSearchParams({ q: q.trim(), limit: String(limit), locale: getLang() || 'en' })
  const out = await api('/api/foods/search?' + s)
  return Array.isArray(out?.foods) ? out.foods : []
}

/** → the food, or null when Open Food Facts does not know the product. */
export async function lookupBarcode(code) {
  try { return (await api('/api/foods/barcode?code=' + encodeURIComponent(code)))?.food || null }
  catch (e) { if (e?.status === 404) return null; throw e }
}

/** The grams a food is picked at: its first portion, else 100. */
export const defaultGrams = food => food?.portions?.[0]?.g || 100

/** A catalogue food at `g` grams → { name, amount, kcal, protein, carbs, fat, n, ref }, with n
 *  holding only the nutrients the profile tracks (keys). */
export function foodFields(food, g, keys = []) {
  const f = (Number(g) || 0) / 100
  const at = (v, k) => (v == null ? null : k === 'kcal' ? Math.round(v * f) : round(v * f))
  const out = { name: foodName(food), amount: `${round(g)} ${food.per === '100ml' ? 'ml' : 'g'}`, ref: { id: food.id, g: round(g) }, n: {} }
  for (const k of MACROS) out[k] = at(food[k], k)
  const all = { ...(food.n || {}), fiber: food.fiber, sugar: food.sugar }
  // A zero (no caffeine in yogurt) is left out: the meal row would list it as "Caffeine 0 mg".
  for (const k of keys) if (all[k] != null && at(all[k], k) > 0) out.n[k] = at(all[k], k)
  return out
}
export const foodName = food => (food.brand && !food.name.toLowerCase().includes(food.brand.toLowerCase()) ? `${food.name} (${food.brand})` : food.name).slice(0, 120)
export const sourceLabel = food => (food.source === 'off' ? 'Open Food Facts' : 'USDA')
