// ported from openNutrition (AGPL-3.0)
// The built-in food catalogue: ~13,500 USDA FoodData Central foods (Foundation, SR Legacy and
// FNDDS; public domain), loaded from foods-usda.json.gz (built by scripts/xquest-build-foods.mjs)
// and searched in memory with openNutrition's ranking (which runs there in Postgres SQL).
//
// Memory: names and search keys are plain strings, everything else lives in typed arrays
// (nutrients in one Float32Array, NaN = unknown; trigrams in one Int32Array pool).

import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { englishFor } from './catalog-terms.js'

export { englishFor }

const DEFAULT_FILE = fileURLToPath(new URL('./foods-usda.json.gz', import.meta.url))
const MAIN = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar']

// ------------------------------------------------------------------- text --

const DROP = /[^\p{Script=Han}a-z0-9%.,+ ]+/gu

/** Lowercase, strip accents and punctuation, collapse whitespace: the form names are searched in. */
export function searchKey(...parts) {
  return parts
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/đ/g, 'd')
    .replace(DROP, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// pg_trgm's trigrams: every alphanumeric word, padded with two spaces in front and one behind
const WORD = /[\p{L}\p{N}]+/gu
function trigramSeq(text) {
  const out = []
  for (const [w] of text.matchAll(WORD)) {
    const p = `  ${w} `
    for (let i = 0; i + 3 <= p.length; i++) out.push(p.slice(i, i + 3))
  }
  return out
}
const trigrams = (text) => new Set(trigramSeq(text))

// ---------------------------------------------------------------- ranking --

// connecting words never have to match ("petto di pollo", "flocons d'avoine", "milk of ...")
const STOPWORDS = new Set(['of', 'the', 'and', 'with', 'a', 'an', 'de', 'di', 'da', 'do', 'du', 'des', 'del', 'della', 'dei', 'd', 'la', 'le', 'les', 'el', 'il', 'lo', 'et', 'e', 'y', 'con', 'avec', 'com', 'mit', 'und', 'der', 'die', 'das', 'von'])
// Forms nobody means unless they type them: sorted after the plain food. Whole words (plural and -d forms too).
const UNUSUAL = ['dried', 'dehydrated', 'powder', 'freeze', 'frozen', 'canned', 'babyfood', 'infant', 'imitation', 'juice', 'nectar', 'sauce', 'chip', 'overripe', 'unripe', 'sweetened', 'concentrate', 'strained', 'fried', 'coated', 'breaded', 'cake', 'patty', 'patties', 'sandwich', 'salad', 'stick', 'scalloped', 'flavored', 'pie', 'soup', 'casserole', 'dip', 'melon', 'nugget', 'alaska', 'getrocknet', 'gedorrt', 'paniert', 'frittiert']
// Words that mark the everyday version of a food; more of them ranks higher.
const STAPLE = ['raw', 'whole', 'plain', 'fresh', 'breast', 'rolled', 'ripe', 'skinless', 'boneless', 'brewed', 'roh', 'nature', 'naturell']
// a few foods have an everyday kind that is not a general word: rice is usually white, an egg a whole one
const STAPLE_FOR = { rice: ['white'], reis: ['poliert'], egg: ['whole'], eggs: ['whole'], ei: ['whole'] }
const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Postgres \m and \M (start and end of a word)
const B = '(?<![\\p{L}\\p{N}_])'
const E = '(?![\\p{L}\\p{N}_])'
const SIMILARITY = 0.45

/**
 * Load the catalogue (synchronously). `file`: the .json.gz to read, default foods-usda.json.gz next to this module.
 */
export function createFoodCatalog({ file = DEFAULT_FILE } = {}) {
  // one JSON value per line (header, then one food per line), parsed line by line to keep the peak low
  const raw = gunzipSync(readFileSync(file)).toString('utf8')
  let pos = raw.indexOf('\n')
  const header = JSON.parse(raw.slice(0, pos))
  if (header?.v !== 1 || !Array.isArray(header.keys)) throw new Error(`${file}: not a v1 food catalogue`)
  const keys = header.keys
  const K = keys.length
  const mainIdx = MAIN.map((k) => keys.indexOf(k))
  const extra = keys.map((k, i) => [k, i]).filter(([k]) => !MAIN.includes(k))
  const { cats, datasets } = header
  const cap = header.count

  const fdc = new Int32Array(cap)
  const cat = new Uint16Array(cap)
  const ds = new Uint8Array(cap)
  const values = new Float32Array(cap * K)
  const complete = new Float32Array(cap)
  const names = new Array(cap)
  const text = new Array(cap) // search keys
  const portions = new Array(cap) // "label\tg\nlabel\tg" or ''
  const byFdc = new Map()
  // trigram pool: food i's trigram ids, in name order, are pool[start[i] .. start[i+1])
  const triId = new Map()
  const start = new Int32Array(cap + 1)
  let pool = new Int32Array(cap * 64)
  let used = 0
  let count = 0

  while (pos < raw.length - 1) {
    const next = raw.indexOf('\n', pos + 1)
    const line = raw.slice(pos + 1, next < 0 ? raw.length : next)
    pos = next < 0 ? raw.length : next
    if (!line.trim()) continue
    if (count === cap) throw new Error(`${file}: more foods than the header says`)
    const [id, name, c, d, vals, ps] = JSON.parse(line)
    const i = count++
    fdc[i] = id
    cat[i] = c
    ds[i] = d
    names[i] = name
    let known = 0
    for (let k = 0; k < K; k++) {
      const v = vals[k]
      if (v === null || v === undefined) values[i * K + k] = NaN
      else { values[i * K + k] = v; known++ }
    }
    complete[i] = known / K
    portions[i] = ps.length ? ps.map(([l, g]) => `${l}\t${g}`).join('\n') : ''
    byFdc.set(id, i)
    const key = searchKey(name)
    text[i] = key
    start[i] = used
    for (const t of trigramSeq(key)) {
      let n = triId.get(t)
      if (n === undefined) { n = triId.size; triId.set(t, n) }
      if (used === pool.length) { const p = new Int32Array(pool.length * 2); p.set(pool); pool = p }
      pool[used++] = n
    }
  }
  start[count] = used
  pool = pool.slice(0, used)
  const mark = new Uint8Array(triId.size) // 1 = trigram of the query
  const stamp = new Int32Array(triId.size) // scratch for "seen in this food/extent"
  let stampNo = 0

  const num = (v) => (Number.isNaN(v) ? null : Number(v.toPrecision(6)))
  function dto(i) {
    const base = i * K
    const out = { id: `usda:${fdc[i]}`, name: names[i], category: cats[cat[i]] || null, source: 'usda', dataset: datasets[ds[i]], per: '100g' }
    MAIN.forEach((k, j) => { out[k] = mainIdx[j] < 0 ? null : num(values[base + mainIdx[j]]) })
    const n = {}
    for (const [k, j] of extra) {
      const v = values[base + j]
      if (!Number.isNaN(v)) n[k] = num(v)
    }
    out.n = n
    out.portions = portions[i] ? portions[i].split('\n').map((s) => { const [label, g] = s.split('\t'); return { label, g: Number(g) } }) : []
    return out
  }

  /** Query trigrams marked in `mark`; returns [ids, size] for unmarking and the denominator. */
  function markQuery(q) {
    const qt = trigrams(q)
    const ids = []
    for (const t of qt) { const n = triId.get(t); if (n !== undefined) { mark[n] = 1; ids.push(n) } }
    return { ids, size: qt.size, clear: () => { for (const n of ids) mark[n] = 0 } }
  }

  /** Upper bound of word_similarity: distinct shared trigrams / trigrams of the query. */
  function bound(i, size) {
    stampNo++
    let hit = 0
    for (let p = start[i], e = start[i + 1]; p < e; p++) {
      const t = pool[p]
      if (mark[t] && stamp[t] !== stampNo) { stamp[t] = stampNo; hit++ }
    }
    return size ? hit / size : 0
  }

  /**
   * pg_trgm word_similarity(q, name): the best Jaccard similarity between the query's trigrams and
   * any continuous extent of the name's trigrams that starts and ends on a shared one.
   */
  function wordSimilarity(i, size) {
    if (!size) return 0
    const s = start[i]
    const e = start[i + 1]
    let best = 0
    for (let l = s; l < e; l++) {
      if (!mark[pool[l]]) continue
      stampNo++
      let ulen2 = 0
      let shared = 0
      for (let u = l; u < e; u++) {
        const t = pool[u]
        if (stamp[t] !== stampNo) {
          stamp[t] = stampNo
          ulen2++
          if (mark[t]) shared++
        }
        if (mark[t]) {
          const v = shared / (size + ulen2 - shared)
          if (v > best) best = v
        }
      }
    }
    return best
  }

  function get(id) {
    const m = /^usda:(\d+)$/.exec(String(id ?? ''))
    const i = m ? byFdc.get(Number(m[1])) : undefined
    return i === undefined ? null : dto(i)
  }

  /**
   * Foods matching `q`, best first. `locale`: the person's language (de, fr, it, es, pt words are
   * translated to the English names). `usage`: Map of catalogue id -> how often this person logged it lately.
   */
  function search(q, { limit = 20, locale = 'en', usage = null } = {}) {
    const key = searchKey(String(q ?? '').slice(0, 120))
    if (!key) return []
    limit = Math.max(1, Math.min(100, Math.floor(Number(limit)) || 20))
    const words = key.split(' ').filter((t) => t.length > 0)
    const content = words.filter((t) => !STOPWORDS.has(t))
    const tokens = (content.length ? content : words).slice(0, 8)
    // each word, or one of its English equivalents ("haferflocken" -> "oats"), must appear
    const groups = tokens.map((t) => [[t], ...englishFor(t, locale).map((a) => a.split(' '))])
    const allTokens = (s) => groups.every((alts) => alts.some((parts) => parts.every((w) => s.includes(w))))
    // the same query in English, for ranking
    const en = tokens.map((t) => englishFor(t, locale)[0] ?? t).join(' ')
    const first = englishFor(tokens[0], locale)[0] ?? tokens[0]
    const unusual = UNUSUAL.filter((w) => !key.includes(w.slice(0, 5)))
    const staple = [...STAPLE, ...(STAPLE_FOR[tokens[0]] ?? [])].filter((w) => !key.includes(w))
    const unusualRe = unusual.length ? new RegExp(`${B}(${unusual.join('|')})(s|es|d|ed)?${E}`, 'u') : null
    const stapleRe = staple.length ? new RegExp(`${B}(${staple.join('|')})${E}`, 'gu') : null
    // names compared without commas, word by word: "chicken breast" is the start of "Chicken, breast, raw",
    // and "salmon" is not the start of "Salmonberries"
    const startsRe = (w) => new RegExp(`^${reEscape(w)}(s|es)?${E}`, 'u')
    const startsKey = startsRe(key)
    const startsEn = startsRe(en)
    const startsTok = startsRe(tokens[0])
    const startsFirst = startsRe(first)

    // token match OR trigram word similarity >= 0.45, so "protien" still finds "protein"
    const qk = markQuery(key)
    const keep = new Uint8Array(count)
    const simKey = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const all = allTokens(text[i])
      if (!all && bound(i, qk.size) < SIMILARITY) continue
      const v = wordSimilarity(i, qk.size)
      if (!all && v < SIMILARITY) continue
      keep[i] = all ? 2 : 1
      simKey[i] = v
    }
    qk.clear()
    let simEn = simKey
    if (en !== key) {
      simEn = new Float32Array(count)
      const qe = markQuery(en)
      for (let i = 0; i < count; i++) if (keep[i]) simEn[i] = wordSimilarity(i, qe.size)
      qe.clear()
    }
    const rows = []
    for (let i = 0; i < count; i++) {
      if (!keep[i]) continue
      const s = text[i]
      const plain = s.replace(/,/g, '')
      rows.push({
        i,
        all: keep[i] === 2 ? 1 : 0,
        used: usage ? Number(usage.get(`usda:${fdc[i]}`)) || 0 : 0,
        unusual: unusualRe && unusualRe.test(s) ? 1 : 0,
        starts: startsKey.test(plain) ? 2 : startsEn.test(plain) ? 1 : 0,
        startsFirst: startsTok.test(plain) || startsFirst.test(plain) ? 1 : 0,
        staple: stapleRe ? (s.match(stapleRe)?.length ?? 0) : 0,
        sim: Math.max(simKey[i], simEn[i]),
      })
    }
    rows.sort((a, b) =>
      b.all - a.all ||
      b.used - a.used ||
      a.unusual - b.unusual ||
      b.starts - a.starts ||
      b.startsFirst - a.startsFirst ||
      b.staple - a.staple ||
      b.sim - a.sim ||
      text[a.i].length - text[b.i].length ||
      complete[b.i] - complete[a.i] ||
      a.i - b.i,
    )
    // the same food from several USDA datasets ("Broccoli, raw" x3) shows once, the best-ranked copy
    const seen = new Set()
    const out = []
    for (const r of rows) {
      if (seen.has(text[r.i])) continue
      seen.add(text[r.i])
      out.push(dto(r.i))
      if (out.length === limit) break
    }
    return out
  }

  return { size: count, get, search }
}
