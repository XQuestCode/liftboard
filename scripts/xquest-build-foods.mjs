#!/usr/bin/env node
// ported from openNutrition (AGPL-3.0)
// Dev-only: builds the built-in food catalogue (api/nutrition/foods-usda.json.gz) from the USDA
// FoodData Central bulk JSON downloads (public domain / CC0):
//   node scripts/xquest-build-foods.mjs <dir>
// <dir> holds FoodData_Central_foundation_food_json_*.json, FoodData_Central_sr_legacy_food_json_*.json
// and the FNDDS survey file (surveyDownload.json or FoodData_Central_survey_food_json_*.json).
//
// Output (gzip, one JSON value per line so the API can parse it food by food without a big peak):
//   line 1: { v: 1, source, keys: [nutrient keys], datasets: [...], cats: [category names], count }
//   then one line per food: [fdcId, name, catIndex, datasetIndex, [values per 100 g in key order, null = unknown], [[label, g], ...]]

import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

/** Our nutrient keys, in storage order, with the unit every value is stored in (per 100 g). */
export const NUTRIENTS = [
  ['kcal', 'kcal'], ['protein', 'g'], ['carbs', 'g'], ['fat', 'g'], ['fiber', 'g'], ['sugar', 'g'], ['saturated-fat', 'g'],
  ['cholesterol', 'mg'], ['sodium', 'mg'], ['potassium', 'mg'], ['calcium', 'mg'], ['iron', 'mg'], ['magnesium', 'mg'], ['zinc', 'mg'],
  ['phosphorus', 'mg'], ['copper', 'mg'], ['manganese', 'mg'], ['selenium', 'µg'], ['iodine', 'µg'], ['vitamin-a', 'µg'],
  ['vitamin-b1', 'mg'], ['vitamin-b2', 'mg'], ['vitamin-b3', 'mg'], ['vitamin-b5', 'mg'], ['vitamin-b6', 'mg'], ['vitamin-b7', 'µg'],
  ['folate', 'µg'], ['vitamin-b12', 'µg'], ['vitamin-c', 'mg'], ['vitamin-d', 'µg'], ['vitamin-e', 'mg'], ['vitamin-k', 'µg'],
  ['omega-3', 'g'], ['alcohol', 'g'], ['caffeine', 'mg'], ['water', 'g'],
]
const UNIT = Object.fromEntries(NUTRIENTS)

/** FDC nutrient id -> our key. Several ids for one key: lower PREFERENCE wins. */
const FDC_MAP = {
  1008: 'kcal', 2048: 'kcal', 2047: 'kcal',
  1003: 'protein', 1005: 'carbs', 1050: 'carbs', 1004: 'fat', 1085: 'fat', 1079: 'fiber', 2000: 'sugar', 1063: 'sugar',
  1258: 'saturated-fat', 1253: 'cholesterol',
  1093: 'sodium', 1092: 'potassium', 1087: 'calcium', 1090: 'magnesium', 1091: 'phosphorus', 1089: 'iron', 1095: 'zinc',
  1098: 'copper', 1101: 'manganese', 1103: 'selenium', 1100: 'iodine',
  1106: 'vitamin-a', 1165: 'vitamin-b1', 1166: 'vitamin-b2', 1167: 'vitamin-b3', 1170: 'vitamin-b5', 1175: 'vitamin-b6', 1176: 'vitamin-b7',
  1190: 'folate', 1177: 'folate', 1178: 'vitamin-b12', 1162: 'vitamin-c', 1114: 'vitamin-d', 1109: 'vitamin-e', 1185: 'vitamin-k',
  1051: 'water', 1018: 'alcohol', 1057: 'caffeine',
}
const PREFERENCE = { 1008: 0, 2048: 1, 2047: 2, 1005: 0, 1050: 1, 1004: 0, 1085: 1, 2000: 0, 1063: 1, 1190: 0, 1177: 1 }
const OMEGA3 = new Set([1404, 1278, 1272]) // ALA, EPA, DHA

function parseUnit(raw) {
  const u = String(raw ?? '').trim().toLowerCase().replace(/\(s\)$/, '')
  if (u === 'g' || u === 'gram' || u === 'grams') return 'g'
  if (u === 'mg' || u === 'milligram') return 'mg'
  if (u === 'µg' || u === 'μg' || u === 'mcg' || u === 'ug' || u === 'microgram') return 'µg'
  if (u === 'kcal' || u === 'calories' || u === 'calorie' || u === 'cal') return 'kcal'
  if (u === 'kj') return 'kj'
  return null
}
function convertMass(value, from, to) {
  const exp = { g: 0, mg: -3, 'µg': -6 }
  const d = exp[from] - exp[to]
  return d >= 0 ? value * 10 ** d : value / 10 ** -d
}
/** 4 significant digits: plenty for nutrition data, and it keeps the file small. */
const round = (v) => (v === 0 ? 0 : Number(v.toPrecision(4)))

// USDA leaves carbohydrate out of plain meat and fish because there is none to measure
const ZERO_CARB_CATEGORY = /^(Poultry|Beef|Pork|Lamb, Veal, and Game|Finfish and Shellfish) Products$/

export function mapNutrients(food, category) {
  const out = {}
  const chosen = {}
  let kj = null
  let omega3 = null
  for (const n of food.foodNutrients ?? []) {
    if (!n?.nutrient || typeof n.amount !== 'number' || !(n.amount >= 0)) continue
    const id = n.nutrient.id
    const unit = parseUnit(n.nutrient.unitName)
    if (id === 1062 && unit === 'kj') kj = n.amount
    if (OMEGA3.has(id) && (unit === 'g' || unit === 'mg' || unit === 'µg')) omega3 = (omega3 ?? 0) + convertMass(n.amount, unit, 'g')
    const key = FDC_MAP[id]
    if (!key) continue
    const pref = PREFERENCE[id] ?? 0
    if (chosen[key] !== undefined && chosen[key] <= pref) continue
    let v = null
    if (UNIT[key] === 'kcal') v = unit === 'kcal' ? n.amount : null
    else if (unit === 'g' || unit === 'mg' || unit === 'µg') v = convertMass(n.amount, unit, UNIT[key])
    if (v === null) continue
    out[key] = v
    chosen[key] = pref
  }
  if (out.kcal === undefined && kj !== null) out.kcal = kj / 4.184
  if (omega3 !== null) out['omega-3'] = omega3
  if (category && ZERO_CARB_CATEGORY.test(category) && out.carbs === undefined && out.protein !== undefined) out.carbs = 0
  return out
}

export function portions(food) {
  const list = [...(food.foodPortions ?? [])].sort((a, b) => (a?.sequenceNumber ?? 0) - (b?.sequenceNumber ?? 0))
  const out = []
  const seen = new Set()
  for (const p of list) {
    if (!p || !(p.gramWeight > 0)) continue
    const raw = p.measureUnit?.name && p.measureUnit.name !== 'undetermined' ? p.measureUnit.name : ''
    const unitName = raw === 'RACC' ? 'reference serving' : raw
    // survey foods (FNDDS) put a code in modifier ("60710") and the words in portionDescription ("1 large")
    const modifier = p.modifier && !/^\d+$/.test(String(p.modifier).trim()) ? String(p.modifier) : ''
    const desc = String(p.portionDescription ?? '').trim()
    if (/^quantity not specified$/i.test(desc) || /^quantity not specified$/i.test(modifier)) continue
    const amount = p.amount ?? p.value ?? ''
    const parts = modifier || !desc ? [amount, unitName, modifier] : /^\d/.test(desc) ? [desc] : [amount, unitName, desc]
    const label = (parts.join(' ').replace(/\s+/g, ' ').trim() || `${p.gramWeight} g`).slice(0, 80)
    if (seen.has(label.toLowerCase())) continue
    seen.add(label.toLowerCase())
    out.push([label, Math.round(p.gramWeight * 10) / 10])
    if (out.length === 6) break
  }
  return out
}

function findFile(dir, re) {
  const f = readdirSync(dir).find((n) => re.test(n))
  if (!f) throw new Error(`no file matching ${re} in ${dir}`)
  return join(dir, f)
}

function main() {
  const dir = process.argv[2]
  if (!dir) {
    console.error('usage: node scripts/xquest-build-foods.mjs <dir with the USDA FoodData Central JSON files>')
    process.exit(2)
  }
  const here = dirname(fileURLToPath(import.meta.url))
  const outFile = process.argv[3] ?? join(here, '..', 'api', 'nutrition', 'foods-usda.json.gz')
  const sets = [
    ['foundation', findFile(dir, /^FoodData_Central_foundation_food_json.*\.json$/), 'FoundationFoods'],
    ['sr', findFile(dir, /^FoodData_Central_sr_legacy_food_json.*\.json$/), 'SRLegacyFoods'],
    ['fndds', findFile(dir, /^(surveyDownload|FoodData_Central_survey_food_json.*)\.json$/), 'SurveyFoods'],
  ]
  const keys = NUTRIENTS.map(([k]) => k)
  const datasets = sets.map(([ds]) => ds)
  const cats = []
  const catIndex = new Map()
  const foods = []
  let skipped = 0
  for (const [ds, file, rootKey] of sets) {
    const list = JSON.parse(readFileSync(file, 'utf8'))[rootKey]
    if (!Array.isArray(list)) throw new Error(`${file}: no ${rootKey} array`)
    for (const f of list) {
      if (typeof f?.fdcId !== 'number' || !f.description) { skipped++; continue }
      const category = f.foodCategory?.description ?? f.wweiaFoodCategory?.wweiaFoodCategoryDescription ?? (typeof f.foodCategory === 'string' ? f.foodCategory : '') ?? ''
      const n = mapNutrients(f, category)
      if (!(n.kcal >= 0) || n.kcal === undefined) { skipped++; continue }
      if (!catIndex.has(category)) { catIndex.set(category, cats.length); cats.push(category) }
      foods.push([f.fdcId, String(f.description).trim().slice(0, 200), catIndex.get(category), datasets.indexOf(ds), keys.map((k) => (n[k] === undefined ? null : round(n[k]))), portions(f)])
    }
    console.log(`${ds}: ${list.length} records`)
  }
  const header = { v: 1, source: 'USDA FoodData Central (public domain)', keys, datasets, cats, count: foods.length }
  const lines = [JSON.stringify(header), ...foods.map((f) => JSON.stringify(f))]
  const out = gzipSync(Buffer.from(lines.join('\n') + '\n'), { level: 9 })
  writeFileSync(outFile, out)
  console.log(`${foods.length} foods (${skipped} skipped) -> ${outFile} (${(out.length / 1024 / 1024).toFixed(2)} MB)`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
