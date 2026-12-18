// log_workout against a stand-in for the api: a node:http server that answers /api/me and
// /api/data the way api/server.js does, and records what it is sent. What the real server does
// with the write is log-workout.e2e.test.js; the arithmetic is frontend/src/lib/log-workout.test.js.
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest'
import http from 'node:http'
import { logWorkout, editSetTimes, WRITE_LIMIT, _resetWriteWindow } from '../src/write-tools.js'
import { apiBase, apiConfig } from '../src/api-client.js'
import { _seedStateForTests } from '../src/state.js'
import { ignoredFields } from '../src/ignored-fields.js'

const TOKEN = 'tok.secret-value'
const UID = 'u1'
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

let api
// `script.put` answers each PUT in turn; past the end it accepts.
function stubApi(doc, script = {}) {
  const s = { doc: structuredClone(doc), rev: 7, puts: [], gets: 0, auth: [], script }
  const server = http.createServer(async (req, res) => {
    s.auth.push(req.headers.authorization)
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (req.headers.authorization !== 'Bearer ' + TOKEN) return send(401, { error: 'not signed in' })
    if (req.url === '/api/me') return send(200, { user: { id: script.uid || UID, name: 'Matt' }, token: 'renewed.secret' })
    if (req.url === '/api/data' && req.method === 'GET') { s.gets++; return send(200, { state: s.doc, rev: s.rev }) }
    if (req.url === '/api/data' && req.method === 'PUT') {
      let raw = ''
      for await (const c of req) raw += c
      const body = JSON.parse(raw)
      s.puts.push(body)
      const next = (script.put || [])[s.puts.length - 1]
      if (next) return next(send, s)
      if (body.baseRev !== s.rev) return send(409, { error: 'conflict', rev: s.rev, state: s.doc })
      s.doc = body.state
      s.rev++
      return send(200, { ok: true, rev: s.rev })
    }
    send(404, { error: 'not found' })
  })
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
    s.server = server
    s.env = { OPENGYM_URL: `http://127.0.0.1:${server.address().port}`, OPENGYM_TOKEN: TOKEN }
    resolve(s)
  }))
}
afterEach(() => api?.server.close())
beforeEach(() => _resetWriteWindow())

const DOC = () => ({ unit: 'kg', workouts: [], routines: [{ id: 'r1', name: 'Push', ex: [] }], customEx: [], exWeights: {}, edited: { restSec: 5 }, restSec: 120, _wid: 'w-abc', _ts: 1 })
const CURLS = { exercises: [{ exercise: 'dumbbell curl', sets: [{ reps: 12, weight: 12 }, { reps: 12, weight: 12 }, { reps: 10, weight: 12, failure: true }] }] }
const call = (params, env = api.env) => logWorkout.handler(params, { env })

describe('log_workout writes through the server', () => {
  beforeEach(async () => { api = await stubApi(DOC()) })

  test('the document the server sent, plus the workout, with the revision and write id it was read at', async () => {
    const r = await call(CURLS)
    expect(r.logged).toBe(true)
    expect(r.date).toBe(today())
    expect(r.exercises[0]).toMatchObject({ id: '0294', you_said: 'dumbbell curl' })
    expect(r.exercises[0].sets).toHaveLength(3)
    expect(r.exercises[0].sets.map(x => x.label)).toEqual(['12×12', '12×12', '12×10 F'])
    expect(r.exercises[0].sets[2]).toMatchObject({ weight: 12, reps: 10, failure: true })
    expect(api.puts).toHaveLength(1)
    const put = api.puts[0]
    expect(put).toMatchObject({ baseRev: 7, baseWid: 'w-abc' })
    expect(put.stamped).toBeUndefined()
    // nothing the server did not send: no defaults (lang, theme…) for it to stamp as edits
    const { workouts, _ts, ...rest } = put.state
    const { workouts: w0, _ts: t0, ...rest0 } = DOC()
    expect(rest).toEqual({ ...rest0, exWeights: { '0294': { w: 12, d: today() } } })
    expect(workouts).toHaveLength(1)
    expect(_ts).toBeGreaterThan(t0)
    expect(r.revision).toBe(8)
  })

  test('dry_run shows the PR badge the save gives, and the save gives it (#942)', async () => {
    // A first time is no record (xquest): curls done before, lighter, give this one something to beat.
    const doc = DOC()
    doc.workouts = [...(doc.workouts || []), { id: 'w-old', d: '2026-01-02', start: new Date('2026-01-02T18:00:00').getTime(), end: new Date('2026-01-02T19:00:00').getTime(), prs: [], entries: [{ id: '0294', sets: [{ w: 10, r: 12, done: true }] }] }]
    api = await stubApi(doc)
    const dry = await call({ ...CURLS, dry_run: true })
    expect(dry.would_log.prs).toEqual(['dumbbell biceps curl'])
    const real = await call(CURLS)
    expect(real.prs).toEqual(dry.would_log.prs)
    expect(api.puts).toHaveLength(1)
  })

  test('cardio: minutes at a speed in the unit given, read back with its distance (#942)', async () => {
    const r = await call({ speed_unit: 'mph', exercises: [{ exercise: 'treadmill', sets: [{ minutes: 20, speed: 3.5, incline: 7 }] }] })
    expect(r.logged).toBe(true)
    expect(r.exercises[0].sets[0]).toMatchObject({ minutes: 20, speed: 3.5, speed_unit: 'mph', distance_mi: 1.17, incline: 7 })
    expect(r.exercises[0].sets[0].label).toMatch(/3\.5 mph/)
    const saved = api.puts[0].state.workouts.at(-1)
    expect(saved.entries[0].sets[0]).toEqual({ min: 20, speed: 5.63, incline: 7, done: true, at: expect.any(Number) })
    expect(r.exercises[0].sets[0].time).toMatch(/^\d\d:\d\d:\d\d$/)
    expect(saved.prs).toEqual([])
  })

  test('xquest: set times and rests come through as each set\'s time', async () => {
    const r = await call({ date: '2026-01-05', start: '18:00', rest_sec: 90, exercises: [{ exercise: 'dumbbell curl', rest_sec: 60, sets: [{ reps: 10, weight: 12, rest_sec: 30 }, { reps: 10, weight: 12 }, { reps: 10, weight: 12, time: '18:10' }] }] })
    expect(r.logged).toBe(true)
    expect(r.exercises[0].sets.map(x => x.time)).toEqual(['18:00:30', '18:01:30', '18:10:00'])
    expect(r.duration).toBeTruthy()
  })

  test('supersets: a label groups the exercises in the dry run, the save and the answer (#2082)', async () => {
    const params = { exercises: [
      { exercise: '0025', superset: 'A', sets: [{ reps: 8, weight: 60 }] },
      { exercise: '0027', superset: 'A', sets: [{ reps: 10, weight: 50 }] },
      { exercise: 'dumbbell curl', sets: [{ reps: 12, weight: 12 }] },
    ] }
    expect(ignoredFields(logWorkout.schema, params)).toEqual([])
    const dry = await call({ ...params, dry_run: true })
    expect(dry.would_log.exercises.map(e => e.superset_group)).toEqual(['sg-0', 'sg-0', null])
    const r = await call(params)
    expect(r.exercises.map(e => e.superset_group)).toEqual(['sg-0', 'sg-0', null])
    expect(api.puts[0].state.workouts.at(-1).entries.map(e => e.sg)).toEqual(['sg-0', 'sg-0', undefined])
  })

  test('dry_run builds the preview and writes nothing', async () => {
    const r = await call({ ...CURLS, dry_run: true })
    expect(r).toMatchObject({ logged: false, dry_run: true })
    expect(r.would_log.exercises[0].name).toBeTruthy()
    expect(api.puts).toHaveLength(0)
  })

  test('a name with several matches comes back as problems with candidates, and nothing is written', async () => {
    const r = await call({ exercises: [{ exercise: 'ez barbell spider curl', sets: [{ reps: 10, weight: 40 }] }] })
    expect(r.logged).toBe(false)
    expect(r.problems[0].candidates.length).toBeGreaterThan(1)
    expect(api.puts).toHaveLength(0)
  })

  test('the same call again is the same workout: no second write', async () => {
    expect((await call(CURLS)).logged).toBe(true)
    const again = await call(CURLS)
    expect(again).toMatchObject({ logged: false, duplicate: true })
    expect(api.puts).toHaveLength(1)
    expect(api.doc.workouts).toHaveLength(1)
  })

  describe('a session on file grouped another way (#2082)', () => {
    const lifts = (label, over = {}) => ({ ...over, exercises: [
      { exercise: '0025', superset: label, sets: [{ reps: 8, weight: 60 }] },
      { exercise: '0027', superset: label, sets: [{ reps: 10, weight: 50 }] },
    ] })

    test('the same call regrouped is that session: change it in History, no hint to log it twice', async () => {
      expect((await call(lifts(undefined))).logged).toBe(true)
      const again = await call(lifts('A'))
      expect(again).toMatchObject({ logged: false, duplicate: true })
      expect(again.message).toMatch(/supersets/)
      expect(again.message).toMatch(/History/)
      expect(again.message).not.toMatch(/allow_duplicate/)
      // The one on file may have been edited in History since: nothing is claimed about its sets.
      expect(again.message).not.toMatch(/same sets/)
      expect(api.puts).toHaveLength(1)
    })

    test('another call with the same sets may be another session: both ways out are offered', async () => {
      expect((await call(lifts(undefined))).logged).toBe(true)
      const other = await call(lifts('A', { name: 'Push' }))
      expect(other).toMatchObject({ logged: false, duplicate: true })
      expect(other.message).toMatch(/History/)
      expect(other.message).toMatch(/allow_duplicate: true/)
      expect(api.puts).toHaveLength(1)
    })
  })

  test('a 409 is merged on the document it carries and written again, once', async () => {
    // a phone pushes between the MCP's read and its write
    api.script.put = [(send, s) => {
      s.doc = { ...s.doc, restSec: 90, routines: [...s.doc.routines, { id: 'r2', name: 'Pull', ex: [] }], _wid: 'w-phone' }
      s.rev = 8
      send(409, { error: 'conflict', rev: s.rev, state: s.doc })
    }]
    const r = await call(CURLS)
    expect(r.logged).toBe(true)
    expect(api.puts).toHaveLength(2)
    expect(api.puts[1]).toMatchObject({ baseRev: 8, baseWid: 'w-phone' })
    expect(api.doc.restSec).toBe(90)
    expect(api.doc.routines.map(x => x.id)).toEqual(['r1', 'r2'])
    expect(api.doc.workouts).toHaveLength(1)
    // the retry files the same workout, not one stamped a moment later
    expect(api.puts[1].state.workouts[0].id).toBe(api.puts[0].state.workouts[0].id)
  })

  test('a profile that never stops changing gives up after three tries, saying so', async () => {
    const conflict = (send, s) => { s.rev++; send(409, { error: 'conflict', rev: s.rev, state: s.doc }) }
    api.script.put = [conflict, conflict, conflict]
    await expect(call(CURLS)).rejects.toMatchObject({ code: 'ECONFLICT' })
  })

  test('a rejected token says what to do, and never repeats the token or the renewed one', async () => {
    const err = await call(CURLS, { ...api.env, OPENGYM_TOKEN: 'wrong' }).catch(e => e)
    expect(err.code).toBe('EAUTH')
    expect(err.message).toMatch(/pair again/i)
    expect(err.message).not.toContain('wrong')
    const ok = JSON.stringify(await call(CURLS))
    expect(ok).not.toContain('secret')
  })

  test('a server error and an unreachable server are errors with the status, not a silent no-op', async () => {
    api.script.put = [send => send(500, { error: 'disk full' })]
    await expect(call(CURLS)).rejects.toMatchObject({ code: 'EAPI', message: expect.stringContaining('500: disk full') })
    await expect(call(CURLS, { ...api.env, OPENGYM_URL: 'http://127.0.0.1:1' })).rejects.toMatchObject({ code: 'EAPI' })
  })

  test('a profile with nothing synced yet is told to sign in once, not given a document of one workout', async () => {
    api.doc = null
    await expect(call(CURLS)).rejects.toMatchObject({ code: 'ENOSTATE' })
    expect(api.puts).toHaveLength(0)
  })
})

describe('found in review', () => {
  beforeEach(async () => { api = await stubApi(DOC()) })

  test('a 409 from a profile just switched to lb reads the same numbers in the unit first read, as the same workout', async () => {
    api.script.put = [(send, s) => {
      s.doc = { ...s.doc, unit: 'lb', _wid: 'w-lb' }
      s.rev = 8
      send(409, { error: 'conflict', rev: s.rev, state: s.doc })
    }]
    const r = await call({ exercises: [{ exercise: '0025', sets: [{ reps: 5, weight: 100 }] }] })
    expect(r.logged).toBe(true)
    const [first, second] = api.puts.map(p => p.state.workouts[0])
    expect(first.entries[0].sets[0].w).toBe(100)
    expect(second.entries[0].sets[0].w).toBe(220.5)
    expect(second.id).toBe(first.id)
  })

  test("the profile's own exercises count as the app counts them: a one-arm dumbbell press logged 'each' is one bell", async () => {
    const own = { id: 'c-oa', n: 'single arm dumbbell press', custom: true, eq: 'dumbbell', bp: 'shoulders', tg: '', desc: '' }
    api.doc = { ...DOC(), customEx: [own], dbLoad: { 'c-oa': { mode: 'each', _ts: 1 } } }
    const r = await call({ exercises: [{ exercise: 'c-oa', sets: [{ reps: 10, weight: 20 }] }] })
    expect(r.logged).toBe(true)
    expect(api.doc.workouts[0].vol).toBe(200)
  })

  test('a custom assisted machine folds towards less help: more help is not a new confirmed weight', async () => {
    const own = { id: 'c-dip', n: 'Assisted Dip (mine)', custom: true, eq: 'custom', bp: 'chest', assisted: true, tg: '', desc: '' }
    api.doc = { ...DOC(), customEx: [own], exWeights: { 'c-dip': { w: 20, d: '2026-10-01' } } }
    const r = await call({ exercises: [{ exercise: 'c-dip', sets: [{ reps: 8, weight: 30 }] }] })
    expect(r.logged).toBe(true)
    expect(api.doc.exWeights['c-dip']).toEqual({ w: 20, d: '2026-10-01' })
  })

  test("a 409 after another device switched a dumbbell default keeps the meaning first read", async () => {
    api.doc = { ...DOC(), dbLoad: { '0289': { mode: 'each', _ts: 1 } } }
    api.script.put = [(send, s) => {
      s.doc = { ...s.doc, dbLoad: { '0289': { mode: 'total', _ts: 2 } }, _wid: 'w-total' }
      s.rev = 8
      send(409, { error: 'conflict', rev: s.rev, state: s.doc })
    }]
    const r = await call({ exercises: [{ exercise: '0289', sets: [{ reps: 10, weight: 20 }] }] })
    expect(r.logged).toBe(true)
    const [first, second] = api.puts.map(p => p.state.workouts[0])
    expect(second.entries[0].target.dbLoad).toBe('each')
    expect(second.vol).toBe(first.vol)
    expect(api.doc.dbLoad['0289'].mode).toBe('total')   // the device's new default itself is kept
  })

  test('an /api/me that does not say whose token it is stops the write', async () => {
    const odd = http.createServer((req, res) => {
      if (req.url === '/api/me') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html>') }
      res.writeHead(500); res.end()
    })
    await new Promise(r => odd.listen(0, '127.0.0.1', r))
    const err = await call(CURLS, { OPENGYM_URL: `http://127.0.0.1:${odd.address().port}`, OPENGYM_TOKEN: TOKEN }).catch(e => e)
    odd.close()
    expect(err).toMatchObject({ code: 'EAPI', message: expect.stringContaining('/api/me') })
  })

  test('a 409 without the current profile in it is an error, not "sign in once"', async () => {
    api.script.put = [send => send(409, { error: 'conflict' })]
    await expect(call(CURLS)).rejects.toMatchObject({ code: 'EAPI', message: expect.stringContaining('409') })
  })

  test('a token pasted with a line break is refused without being repeated, before any request', async () => {
    const err = await call(CURLS, { ...api.env, OPENGYM_TOKEN: 'abc.def\nsecret-tail' }).catch(e => e)
    expect(err.code).toBe('ENOCONFIG')
    expect(err.message).not.toContain('secret-tail')
    expect(api.auth).toHaveLength(0)
  })

  test('a redirect is not followed: the profile is never replayed to where it points', async () => {
    let followed = 0
    const elsewhere = http.createServer((req, res) => { followed++; res.end('{}') })
    await new Promise(r => elsewhere.listen(0, '127.0.0.1', r))
    const to = `http://127.0.0.1:${elsewhere.address().port}`
    const redirecting = http.createServer((req, res) => { res.writeHead(307, { location: to + req.url }); res.end() })
    await new Promise(r => redirecting.listen(0, '127.0.0.1', r))
    const err = await call(CURLS, { OPENGYM_URL: `http://127.0.0.1:${redirecting.address().port}`, OPENGYM_TOKEN: TOKEN }).catch(e => e)
    redirecting.close(); elsewhere.close()
    expect(err).toMatchObject({ code: 'EAPI', message: expect.stringContaining('redirects (307)') })
    expect(followed).toBe(0)
  })

  test('an OPENGYM_UID that names another profile than the token is refused even when its data is not readable here', async () => {
    api = await stubApi(DOC(), { uid: 'someone-else' })
    process.env.OPENGYM_UID = 'expected-profile'
    try {
      await expect(call(CURLS)).rejects.toMatchObject({ code: 'EPROFILE' })
    } finally { delete process.env.OPENGYM_UID }
    expect(api.puts).toHaveLength(0)
  })
})

describe('limits and the trail a write leaves', () => {
  beforeEach(async () => { api = await stubApi(DOC()) })
  // Calendar days back, at noon: n × 24 h lands on the same date twice across a DST change.
  const day = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return { ...CURLS, start: '07:00', date: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') } }

  test('a client looping on log_workout is stopped after WRITE_LIMIT saves, before it even reads the profile', async () => {
    for (let i = 1; i <= WRITE_LIMIT; i++) expect((await call(day(i))).logged).toBe(true)
    const gets = api.gets
    const err = await call(day(WRITE_LIMIT + 1)).catch(e => e)
    expect(err.code).toBe('ERATE')
    expect(err.message).not.toContain('—')
    expect(api.gets).toBe(gets)
    expect(api.puts).toHaveLength(WRITE_LIMIT)
  })

  test('dry runs and duplicates are not saves and do not use the budget up', async () => {
    for (let i = 0; i < WRITE_LIMIT + 2; i++) await call({ ...CURLS, dry_run: true })
    expect((await call(CURLS)).logged).toBe(true)
    for (let i = 0; i < WRITE_LIMIT + 2; i++) expect((await call(CURLS)).duplicate).toBe(true)
    expect((await call(day(3))).logged).toBe(true)
  })

  test('every saved workout leaves one line on stderr for the operator: what, when, which revision, never the token', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const r = await call(CURLS)
      await call({ ...CURLS, dry_run: true })
      const lines = spy.mock.calls.map(c => c.join(' ')).filter(l => l.includes('log_workout'))
      expect(lines).toHaveLength(1)
      expect(lines[0]).toContain(r.workout_id)
      expect(lines[0]).toContain(r.date)
      expect(lines[0]).toContain('rev 8')
      expect(lines[0]).not.toContain(TOKEN)
    } finally { spy.mockRestore() }
  })

  test('what the model reads has no em dashes', () => {
    const texts = [logWorkout.description, ...Object.values(logWorkout.schema).map(z => z.description || '')]
    for (const t of texts) expect(t).not.toContain('—')
  })
})

describe('configuration', () => {
  test('missing config is ENOCONFIG naming both variables', async () => {
    await expect(logWorkout.handler(CURLS, { env: {} })).rejects.toMatchObject({ code: 'ENOCONFIG', message: expect.stringContaining('OPENGYM_TOKEN') })
  })

  test('https, or http only to this machine: the token is a full sign-in', () => {
    expect(apiBase('https://gym.example.com/')).toBe('https://gym.example.com')
    expect(apiBase('https://example.com/gym/')).toBe('https://example.com/gym')
    expect(apiBase('http://localhost:8080')).toBe('http://localhost:8080')
    expect(apiBase('http://127.0.0.1:8080')).toBe('http://127.0.0.1:8080')
    expect(apiBase('http://[::1]:8080')).toBe('http://[::1]:8080')
    expect(() => apiBase('http://gym.lan:8080')).toThrow(/https/)
    expect(() => apiBase('http://192.168.1.5')).toThrow(/https/)
    expect(() => apiBase('not a url')).toThrow(/not a URL/)
    expect(() => apiConfig({ OPENGYM_URL: 'http://gym.lan', OPENGYM_TOKEN: 'x' })).toThrow(/https/)
  })
})

// Last: seeding gives state.js a profile of its own for the rest of this file.
describe('the token has to belong to the profile being read', () => {
  test('a token for another profile is refused before anything is read or written', async () => {
    api = await stubApi(DOC(), { uid: 'someone-else' })
    _seedStateForTests(DOC())
    const err = await call(CURLS).catch(e => e)
    expect(err.code).toBe('EPROFILE')
    // the account ids are the operator's (stderr), not the model's
    expect(err.message).not.toContain('someone-else')
    expect(err.message).not.toContain('test-uid')
    expect(api.gets).toBe(0)
    expect(api.puts).toHaveLength(0)
  })
})

// xquest: edit_set_times, correcting when the sets of a saved workout were done.
describe('edit_set_times', () => {
  // A workout with no zone is read in UTC (zone.js), whatever the machine's own zone.
  const at = (iso, hh, mm) => Date.parse(iso + 'T00:00:00Z') + (hh * 60 + mm) * 60000
  const START = at('2026-12-09', 23, 0)
  const WDOC = () => ({ ...DOC(), workouts: [{ id: 'w1', d: '2026-12-09', start: START, end: START + 5400000, _ts: 1,
    entries: [{ id: 'bench', sets: [{ done: true, w: 60, r: 8, at: START + 600000 }, { done: true, w: 60, r: 8, at: START + 900000 }, { done: false, w: 60, r: 8 }] }] }] })
  const edit = params => editSetTimes.handler(params, { env: api.env })
  beforeEach(async () => { api = await stubApi(WDOC()) })

  test('a time after midnight in a late session lands on the next day, and the workout is stamped', async () => {
    const r = await edit({ workout_id: 'w1', sets: [{ exercise: 'bench', set: 2, time: '00:20' }, { exercise: 1, set: 1, time: '23:10' }] })
    expect(r.saved).toBe(true)
    const w = api.doc.workouts[0]
    expect(w.entries[0].sets[1].at).toBe(at('2026-12-10', 0, 20))
    expect(w.entries[0].sets[0].at).toBe(at('2026-12-09', 23, 10))
    expect(w._ts).toBeGreaterThan(1)
    expect(r.changed.map(c => c.time)).toEqual(['00:20', '23:10'])
  })
  test('shift_min moves every timed set, and the start and end with start_too', async () => {
    await edit({ workout_id: 'w1', shift_min: -300, start_too: true })
    const w = api.doc.workouts[0]
    expect(w.start).toBe(START - 300 * 60000)
    expect(w.entries[0].sets[0].at).toBe(START + 600000 - 300 * 60000)
    expect(w.entries[0].sets[2].at).toBeUndefined()
  })
  test('nothing is saved when a set is missing or not done, and a dry run saves nothing', async () => {
    const r = await edit({ workout_id: 'w1', sets: [{ exercise: 'bench', set: 3, time: '23:30' }, { exercise: 'bench', set: 9, time: '23:30' }] })
    expect(r.saved).toBe(false)
    expect(r.problems).toHaveLength(2)
    const d = await edit({ workout_id: 'w1', sets: [{ exercise: 'bench', set: 1, time: '23:05' }], dry_run: true })
    expect(d.dry_run).toBe(true)
    expect(api.puts).toHaveLength(0)
    expect((await edit({ workout_id: 'nope', shift_min: 5 })).saved).toBe(false)
  })

  // xquest: a Monday session in Melbourne, ticked after midnight, listed as Tuesday (Discord, Yohjit).
  describe('in the workout\'s own zone', () => {
    const MEL = 'Australia/Melbourne'
    // 2026-12-15 00:25 in Melbourne (UTC+11) is 2026-12-14 13:25 UTC.
    const T0 = Date.UTC(2026, 11, 14, 13, 25)
    const MDOC = () => ({ ...DOC(), workouts: [
      { id: 'old', d: '2026-12-10', start: Date.UTC(2026, 11, 10, 8), end: Date.UTC(2026, 11, 10, 9), tz: MEL, prs: [], entries: [{ id: 'calf', sets: [{ done: true, w: 30, r: 10, at: Date.UTC(2026, 11, 10, 8, 10) }] }] },
      { id: 'w2', d: '2026-12-15', start: T0, end: T0 + 3600000, tz: MEL, _ts: 1, prs: ['calf'],
        entries: [{ id: 'calf', sets: [{ done: true, w: 20, r: 20, at: T0 + 60000 }, { done: true, w: 20, r: 20, at: T0 + 120000 }] }] }] })
    beforeEach(async () => { api = await stubApi(MDOC()) })

    test('move_to files it on Monday at 23:00 Melbourne time: day, start, end and sets together', async () => {
      const r = await edit({ workout_id: 'w2', move_to: { date: '2026-12-14', time: '23:00' } })
      expect(r.saved).toBe(true)
      const w = api.doc.workouts.find(x => x.id === 'w2')
      expect(w.d).toBe('2026-12-14')
      expect(w.start).toBe(Date.UTC(2026, 11, 14, 12, 0))   // 23:00 at UTC+11
      expect(w.end - w.start).toBe(3600000)
      expect(w.entries[0].sets[0].at).toBe(Date.UTC(2026, 11, 14, 12, 1))
      expect(r.changed[0].moved.to).toMatchObject({ date: '2026-12-14', start_time: '23:00', end_time: '00:00', timezone: MEL })
      expect(r.warning).toBeUndefined()
      // still lighter than nothing before it, heavier than nothing: the badge is worked out again
      expect(w.prs).toEqual([])
    })
    test('set times are read in that zone, and shift_min with start_too moves the day too', async () => {
      const r = await edit({ workout_id: 'w2', sets: [{ exercise: 'calf', set: 1, time: '00:40' }] })
      expect(r.changed[0].time).toBe('00:40')
      expect(api.doc.workouts.find(x => x.id === 'w2').entries[0].sets[0].at).toBe(Date.UTC(2026, 11, 14, 13, 40))
      await edit({ workout_id: 'w2', shift_min: -120, start_too: true })
      expect(api.doc.workouts.find(x => x.id === 'w2').d).toBe('2026-12-14')
    })
    test('sets ticked long after the session are pointed out, and the future is refused', async () => {
      const r = await edit({ workout_id: 'w2', move_to: { date: '2026-12-14', time: '13:00' }, dry_run: true })
      expect(r.warning).toBeUndefined()
      api.doc.workouts[1].start = T0 - 15 * 3600000; api.doc.workouts[1].end = T0 - 14 * 3600000
      const far = await edit({ workout_id: 'w2', move_to: { date: '2026-12-14' }, dry_run: true })
      expect(far.warning).toMatch(/outside the session/)
      const fut = await edit({ workout_id: 'w2', move_to: { date: '2099-01-01', time: '10:00' } })
      expect(fut.saved).toBe(false)
      expect((await edit({ workout_id: 'w2', shift_min: 5, move_to: { date: '2026-12-14' } }).catch(e => e)).code).toBe('EINVALID')
    })
  })
})

