// xquest addition: the day's meals on the Diet tab. Breakfast, lunch, dinner and snacks, each with
// the foods logged for it, its own total, photos of the plate (up to six) and a note.
//
//   - "Log" (the card's button) and each meal's + open MealSheet: several foods at once, with
//     photos and a note, saved as one logMeal op. One food on its own is still a tap away
//     (FoodSheet, from a food's row), and so is everything Claude logs.
//   - Each meal's camera button adds a photo straight to it: snap the plate now, fill it in later
//     or ask Claude to (get_meal_photos lets it look at the photo and log what it sees).
//   - An empty meal offers "Same as yesterday" when yesterday had one (copyMeal).
//
// Photos go through the app's own picker (re-encoded on the device, metadata gone) and up to the
// server before the meal names them (lib/meal-photos.js).
import { useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import { todayISO, fmtDate } from '../lib/format.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { MEALS, changeNutrition, readNutrition, round } from '../lib/nutrition.js'
import { MEAL_PHOTOS_MAX, isMealPhoto, photoRef, uploadMealPhoto, mealForTime } from '../lib/meal-photos.js'
import { searchFoods, lookupBarcode, foodFields, defaultGrams, sourceLabel } from '../lib/foods.js'
import { scanBarcode } from '../lib/food-scan.jsx'
import { useMediaPicker } from './CustomMediaField.jsx'
import { MediaView, openPhotoZoom, useMediaUrl } from './CustomMedia.jsx'
import { Button, NumberField, Segmented, TextField } from './ui.jsx'
import Icon from './Icon.jsx'
import './meals.css'

const toast = m => useUI.getState().toast(m)
const openSheet = render => useUI.getState().openSheet(render)
export const MEAL_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' }

async function save(ops, { reload, done } = {}) {
  try {
    await changeNutrition(ops)
    await Promise.all([reload?.(), readNutrition().catch(() => {})])
    if (done) toast(done)
    return true
  } catch (e) { toast(e?.message || t('That did not save')); return false }
}

/** Picking photos for a meal: each one is ingested, checked to be a photo, and sent up. */
function usePhotoPicker() {
  const user = useStore(s => s.user)
  const { pick, busy, busyLabel } = useMediaPicker()
  const input = useRef(null)
  const add = async (files, room) => {
    const out = []
    for (const file of [...files].slice(0, Math.max(0, room))) {
      const m = await pick(file)
      if (!m) continue
      if (!isMealPhoto(m)) { toast(t('Only photos can go on a meal.')); continue }
      out.push(m)
    }
    if (files.length > room) toast(t('Up to {0} photos a meal.', MEAL_PHOTOS_MAX))
    return out
  }
  const upload = m => uploadMealPhoto(m, { account: user?.id })
  return { add, upload, busy, busyLabel, input, open: () => input.current?.click() }
}

/** A meal photo's square: the photo itself (a meal's photos have no separate poster), from this
 *  device's media store or fetched from the server into it. */
function MealThumb({ m }) {
  const { url, status, load } = useMediaUrl(m)
  const [broken, setBroken] = useState(null)
  if (url && broken !== url) return <img className="thumb" loading="lazy" decoding="async" draggable={false} src={url} alt="" onError={() => setBroken(url)} />
  return <span className={'thumb thumb-x' + (status === 'loading' ? ' ml-loading' : '')} onClick={status === 'missing' || status === 'offline' ? e => { e.stopPropagation(); load() } : undefined}><Icon name="image" /></span>
}

const sumOf = (items, k) => round(items.reduce((n, f) => n + (Number(f[k]) || 0), 0)) || 0

/* ------------------------------------------------------------ the meal sheet -- */

let rowKey = 0
const blankItem = () => ({ key: ++rowKey, name: '', amount: '', kcal: null, protein: null, carbs: null, fat: null, n: {}, food: null, g: null })

function Mini({ label, unit, value, onChange, decimal = true }) {
  return <label className="measure-field">
    <span>{label}</span>
    <span className="measure-input"><NumberField nullable decimal={decimal} value={value} onChange={onChange} />{unit && <i>{unit}</i>}</span>
  </label>
}

/** Foods from the catalogue whose name matches what is typed (after a pause; the newest answer wins). */
function useFoodSearch(q, on) {
  const [found, setFound] = useState([])
  const seq = useRef(0)
  useEffect(() => {
    const n = ++seq.current
    if (!on || q.trim().length < 2) { setFound([]); return }
    const timer = setTimeout(() => {
      searchFoods(q, { limit: 6 }).then(list => { if (n === seq.current) setFound(list) }).catch(() => { if (n === seq.current) setFound([]) })
    }, 250)
    return () => clearTimeout(timer)
  }, [q, on])
  return found
}

const per = food => (food.per === '100ml' ? '100 ml' : '100 g')

function FoodSuggestions({ q, on, onPick }) {
  const found = useFoodSearch(q, on)
  if (!on || !found.length) return null
  return <ul className="ml-found" role="listbox" aria-label={t('Foods')}>
    {found.map(f => <li key={f.id}><button type="button" role="option" aria-selected="false" onMouseDown={e => e.preventDefault()} onClick={() => onPick(f)}>
      <span className="ml-found-name">{f.name}{f.brand ? <i> · {f.brand}</i> : null}</span>
      <span className="ml-found-meta">{f.kcal != null ? t('{0} kcal per {1}', Math.round(f.kcal), per(f)) : per(f)} · {sourceLabel(f)}</span>
    </button></li>)}
  </ul>
}

/** A food picked from the catalogue: how much was eaten; the numbers below follow it. */
function PickedFood({ x, onGrams, onUnlink }) {
  const unit = x.food.per === '100ml' ? 'ml' : 'g'
  return <div className="ml-picked">
    <div className="ml-picked-h muted small">
      <span>{x.food.kcal != null ? t('{0} kcal per {1}', Math.round(x.food.kcal), per(x.food)) : per(x.food)} · {sourceLabel(x.food)}</span>
      <button type="button" className="ml-unlink" onClick={onUnlink}>{t('Type my own numbers')}</button>
    </div>
    <div className="ml-picked-g">
      <label className="measure-field"><span>{t('Amount')}</span>
        <span className="measure-input"><NumberField decimal value={x.g} onChange={v => onGrams(v)} />{<i>{unit}</i>}</span></label>
      <div className="ml-portions">
        {(x.food.portions || []).slice(0, 4).map(p => <button key={p.label + p.g} type="button" className={'chip' + (x.g === p.g ? ' on' : '')} onClick={() => onGrams(p.g)}>{p.label}</button>)}
        {!(x.food.portions || []).some(p => p.g === 100) && <button type="button" className={'chip' + (x.g === 100 ? ' on' : '')} onClick={() => onGrams(100)}>{'100 ' + unit}</button>}
      </div>
    </div>
  </div>
}

/** Log a meal: which one, its photos, its foods (as many as were eaten), a note. */
export function MealSheet({ close, date, meal: start, reload, nutrients = [] }) {
  const [meal, setMeal] = useState(start || (date === todayISO() ? mealForTime() : 'lunch'))
  const [items, setItems] = useState(() => [blankItem()])
  const [photos, setPhotos] = useState([])   // { m, photo (once uploaded) | null, failed }
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const picker = usePhotoPicker()
  const main = nutrients.filter(n => n.active && n.group === 'main')

  const setItem = (key, k) => v => setItems(list => list.map(x => (x.key === key ? { ...x, [k]: v } : x)))
  const setN = (key, nk) => v => setItems(list => list.map(x => (x.key === key ? { ...x, n: { ...x.n, [nk]: v } } : x)))
  const removeItem = key => setItems(list => (list.length > 1 ? list.filter(x => x.key !== key) : [blankItem()]))
  // A catalogue food fills the item: its name, the grams eaten and every tracked number scaled to them.
  const keys = nutrients.filter(n => n.active).map(n => n.key)
  const pick = (key, food, g = defaultGrams(food)) => setItems(list => list.map(x => (x.key === key ? { ...x, ...foodFields(food, g, keys), food, g } : x)))
  const setGrams = key => g => setItems(list => list.map(x => (x.key === key && x.food ? { ...x, ...foodFields(x.food, g || 0, keys), food: x.food, g } : x)))
  const unlink = key => setItems(list => list.map(x => (x.key === key ? { ...x, food: null, g: null, ref: undefined } : x)))
  const [typing, setTyping] = useState(null)   // the item whose name is being typed: it gets suggestions
  const [scanning, setScanning] = useState(false)
  const scan = async key => {
    const code = await scanBarcode()
    if (!code) return
    setScanning(true)
    try {
      const food = await lookupBarcode(code)
      if (!food) { toast(t('That product is not in Open Food Facts yet: type it in instead.')); return }
      if (food.kcal == null && food.protein == null) toast(t('Open Food Facts has no numbers for this one yet.'))
      pick(key, food)
    } catch (e) { toast(e?.message || t('Could not look that up')) }
    finally { setScanning(false) }
  }

  const onFiles = async ev => {
    const files = [...(ev.target.files || [])]
    ev.target.value = ''
    const got = await picker.add(files, MEAL_PHOTOS_MAX - photos.length)
    for (const m of got) {
      if (photos.some(p => p.m.hash === m.hash)) continue
      setPhotos(list => [...list, { m, photo: null, failed: false }])
      picker.upload(m)
        .then(photo => setPhotos(list => list.map(p => (p.m.hash === m.hash ? { ...p, photo } : p))))
        .catch(e => { toast(e?.message || t('That did not save')); setPhotos(list => list.map(p => (p.m.hash === m.hash ? { ...p, failed: true } : p))) })
    }
  }

  const foods = items.filter(x => x.name.trim())
  const uploading = photos.some(p => !p.photo && !p.failed)
  const ready = photos.filter(p => p.photo)
  const ok = (foods.length > 0 || ready.length > 0) && !uploading && !saving
  const submit = async () => {
    if (!ok) return
    setSaving(true)
    const op = {
      op: 'logMeal', date, meal,
      foods: foods.map(x => {
        const n = Object.fromEntries(Object.entries(x.n).filter(([, v]) => v != null))
        return { name: x.name.trim(), amount: x.amount.trim(), kcal: x.kcal, protein: x.protein, carbs: x.carbs, fat: x.fat, ...(Object.keys(n).length ? { nutrients: n } : {}), ...(x.food && x.ref ? { ref: x.ref } : {}) }
      }),
      photos: ready.map(p => p.photo),
      ...(note.trim() ? { note: note.trim() } : {}),
    }
    const done = await save(op, { reload, done: t('{0} logged', t(MEAL_LABEL[meal])) })
    setSaving(false)
    if (done) close()
  }

  return <>
    <h3>{t('Log a meal')}</h3>
    <div className="muted small nu-sheet-sub">{date === todayISO() ? t('Today') : fmtDate(date, true)}</div>
    <Segmented value={meal} onChange={setMeal} options={MEALS.map(m => ({ value: m, label: t(MEAL_LABEL[m]) }))} />

    <div className="ml-photos">
      {photos.map(p => <div key={p.m.hash} className={'ml-photo' + (p.photo ? '' : p.failed ? ' failed' : ' up')}>
        <MealThumb m={p.m} />
        {!p.photo && !p.failed && <span className="ml-photo-state" aria-label={t('Uploading')}><Icon name="arrowUp" /></span>}
        <button type="button" className="ml-photo-x" aria-label={t('Remove photo')} onClick={() => setPhotos(list => list.filter(x => x.m.hash !== p.m.hash))}>×</button>
      </div>)}
      {photos.length < MEAL_PHOTOS_MAX && <button type="button" className="ml-photo-add" disabled={picker.busy} onClick={picker.open}>
        <Icon name="camera" /><span>{picker.busy ? picker.busyLabel : photos.length ? t('Add') : t('Add photo')}</span>
      </button>}
      <input ref={picker.input} type="file" accept="image/*" multiple hidden onChange={onFiles} />
    </div>

    <div className="ml-items">
      {items.map((x, i) => <div key={x.key} className="ml-item">
        <div className="ml-item-h">
          <TextField placeholder={i ? t('Another food') : t('What did you eat?')} aria-label={t('Food')} value={x.name}
            onChange={e => { setTyping(x.key); setItems(list => list.map(y => (y.key === x.key ? { ...y, name: e.target.value, food: null, g: null } : y))) }}
            onBlur={() => setTyping(k => (k === x.key ? null : k))} maxLength={120} />
          <button type="button" className="iconbtn ml-item-scan" aria-label={t('Scan a barcode')} disabled={scanning} onClick={() => scan(x.key)}><Icon name="barcode" /></button>
          {(items.length > 1 || x.name) && <button type="button" className="iconbtn ml-item-x" aria-label={t('Remove {0}', x.name || t('Food'))} onClick={() => removeItem(x.key)}><Icon name="trash" /></button>}
        </div>
        <FoodSuggestions q={x.name} on={typing === x.key && !x.food} onPick={f => { setTyping(null); pick(x.key, f) }} />
        {x.food
          ? <PickedFood x={x} onGrams={setGrams(x.key)} onUnlink={() => unlink(x.key)} />
          : <TextField placeholder={t('Amount, e.g. 200 g or 2 slices')} aria-label={t('Amount')} value={x.amount} onChange={e => setItem(x.key, 'amount')(e.target.value)} maxLength={40} />}
        <div className="measure-form ml-nums">
          <Mini label={t('Energy')} unit="kcal" value={x.kcal} onChange={setItem(x.key, 'kcal')} decimal={false} />
          <Mini label={t('Protein')} unit="g" value={x.protein} onChange={setItem(x.key, 'protein')} />
          <Mini label={t('Carbs')} unit="g" value={x.carbs} onChange={setItem(x.key, 'carbs')} />
          <Mini label={t('Fat')} unit="g" value={x.fat} onChange={setItem(x.key, 'fat')} />
          {main.map(n => <Mini key={n.key} label={t(n.name)} unit={n.unit} value={x.n[n.key] ?? null} onChange={setN(x.key, n.key)} />)}
        </div>
      </div>)}
      <Button variant="tinted" icon="plus" onClick={() => setItems(list => [...list, blankItem()])}>{t('Add another food')}</Button>
    </div>

    <TextField placeholder={t('Note on the meal (optional)')} aria-label={t('Note')} value={note} onChange={e => setNote(e.target.value)} maxLength={500} />
    <div className="ml-total muted small">
      {foods.length ? t('{0} foods · {1} kcal', foods.length, sumOf(foods, 'kcal')) : ready.length ? t('Just the photo for now: add the foods later, or ask Claude to.') : t('Add a food or a photo.')}
    </div>
    <Button variant="primary" onClick={submit} disabled={!ok}>{uploading ? t('Uploading…') : t('Log {0}', t(MEAL_LABEL[meal]))}</Button>
  </>
}

/* ------------------------------------------------------------ one photo -- */

function MealPhotoSheet({ close, date, meal, photo, reload }) {
  const m = photoRef(photo)
  const [asking, setAsking] = useState(false)
  const remove = async () => { if (await save({ op: 'removeMealPhoto', date, meal, hash: photo.hash }, { reload, done: t('Photo removed') })) close() }
  return <>
    <h3>{t(MEAL_LABEL[meal])}</h3>
    <div className="muted small nu-sheet-sub">{date === todayISO() ? t('Today') : fmtDate(date, true)}</div>
    <div className="ml-big" onClick={() => openPhotoZoom(m, t(MEAL_LABEL[meal]))}><MediaView m={m} cls="exmedia ml-big-img" name={t(MEAL_LABEL[meal])} /></div>
    <p className="muted small">{t('Ask Claude to log what is on the plate: it can look at this photo.')}</p>
    {!asking
      ? <Button variant="ghost" className="nu-danger-btn" icon="trash" onClick={() => setAsking(true)}>{t('Remove photo')}</Button>
      : <Button variant="ghost" className="nu-danger-btn" icon="trash" onClick={remove}>{t('Remove it for good')}</Button>}
  </>
}

function MealNoteSheet({ close, date, meal, note: start, reload }) {
  const [note, setNote] = useState(start || '')
  const submit = async () => { if (await save({ op: 'setMealNote', date, meal, note: note.trim() }, { reload, done: t('Saved') })) close() }
  return <>
    <h3>{t('Note on {0}', t(MEAL_LABEL[meal]))}</h3>
    <TextField placeholder={t('Where, with whom, how it felt')} aria-label={t('Note')} value={note} onChange={e => setNote(e.target.value)} maxLength={500} autoFocus />
    <div style={{ height: 16 }} />
    <Button variant="primary" onClick={submit}>{t('Save')}</Button>
  </>
}

/* ------------------------------------------------------------ the day's meals -- */

/** The four meals of `day`, each with what was logged, its photos and note, and ways to add. */
export function MealsList({ date, day, prevDay, reload, nutrients = [], onFood }) {
  const [busy, setBusy] = useState(null)
  const picker = usePhotoPicker()
  const target = useRef(null)
  const mainN = nutrients.filter(n => n.active && n.group === 'main')
  const meals = Object.fromEntries((day?.meals || []).map(m => [m.meal, m]))
  // Older answers (a server before meals) only have the flat list.
  for (const m of MEALS) if (!meals[m]) {
    const foods = (day?.food || []).filter(f => f.meal === m)
    if (foods.length) meals[m] = { meal: m, foods, photos: [], note: '', totals: { kcal: sumOf(foods, 'kcal') } }
  }
  const before = Object.fromEntries(MEALS.map(m => [m, (prevDay?.food || []).filter(f => f.meal === m)]))
  const sheet = (C, props) => openSheet(close => <C close={close} reload={reload} date={date} {...props} />)

  const addPhoto = meal => { target.current = meal; picker.open() }
  const onFiles = async ev => {
    const files = [...(ev.target.files || [])]
    ev.target.value = ''
    const meal = target.current
    if (!meal) return
    setBusy(meal)
    try {
      const got = await picker.add(files, MEAL_PHOTOS_MAX - (meals[meal]?.photos.length || 0))
      const up = []
      for (const m of got) up.push(await picker.upload(m))
      if (up.length) await save(up.map(photo => ({ op: 'addMealPhoto', date, meal, photo })), { reload, done: t('Photo added to {0}', t(MEAL_LABEL[meal])) })
    } catch (e) { toast(e?.message || t('That did not save')) }
    setBusy(null)
  }
  const repeat = async meal => {
    setBusy(meal)
    await save({ op: 'copyMeal', from: prevDay.date, meal, date }, { reload, done: t('{0} logged', t(MEAL_LABEL[meal])) })
    setBusy(null)
  }

  return <div className="ml-meals">
    {MEALS.map(meal => {
      const g = meals[meal]
      const label = t(MEAL_LABEL[meal])
      const working = busy === meal
      return <section key={meal} className={'nu-meal ml-meal' + (g ? '' : ' empty')} aria-label={label}>
        <div className="ml-meal-h">
          <span className="ml-meal-n">{label}</span>
          {g?.foods.length > 0 && <span className="nu-num ml-meal-k">{round(g.totals.kcal) || 0} kcal</span>}
          <span className="ml-meal-acts">
            <button type="button" className="iconbtn" disabled={working || (g?.photos.length || 0) >= MEAL_PHOTOS_MAX} onClick={() => addPhoto(meal)} aria-label={t('Add a photo to {0}', label)}><Icon name={working ? 'image' : 'camera'} /></button>
            <button type="button" className="iconbtn" onClick={() => sheet(MealSheet, { meal, nutrients })} aria-label={t('Log {0}', label)}><Icon name="plus" /></button>
          </span>
        </div>
        {g?.photos.length > 0 && <div className="ml-strip">
          {g.photos.map((p, i) => <button key={p.hash} type="button" className="ml-photo" onClick={() => sheet(MealPhotoSheet, { meal, photo: p })}
            aria-label={t('Photo {0} of {1}', i + 1, g.photos.length)}>
            <MealThumb m={photoRef(p)} />
          </button>)}
        </div>}
        {g?.note && <button type="button" className="ml-note" onClick={() => sheet(MealNoteSheet, { meal, note: g.note })}>{g.note}</button>}
        {g?.foods.length > 0 && <div className="nu-list">
          {g.foods.map(f => <button key={f.id} className="nu-li nu-food" onClick={() => onFood(f)}>
            <span className="nu-li-t">
              <span className="nu-li-n">{f.name}</span>
              <span className="nu-li-s">{[f.amount, f.protein != null && 'P ' + round(f.protein), f.carbs != null && 'C ' + round(f.carbs), f.fat != null && 'F ' + round(f.fat),
                ...mainN.filter(n => f.n?.[n.key] != null).map(n => `${t(n.name)} ${round(f.n[n.key])} ${n.unit}`)].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="nu-li-v nu-num">{f.kcal != null ? round(f.kcal) : '–'}</span>
          </button>)}
        </div>}
        {g && !g.foods.length && g.photos.length > 0 && <div className="muted small ml-hint">{t('Just a photo so far. Tap + to add the foods, or ask Claude to log it from the photo.')}</div>}
        {!g?.foods.length && !g?.photos.length && before[meal].length > 0 && prevDay && <button type="button" className="nu-chip ml-repeat" disabled={working} onClick={() => repeat(meal)}>
          <Icon name="repeat" /> {t('Same as yesterday')} <span className="muted">· {before[meal].map(f => f.name).join(', ')}</span>
        </button>}
      </section>
    })}
    <input ref={picker.input} type="file" accept="image/*" multiple hidden onChange={onFiles} />
  </div>
}
