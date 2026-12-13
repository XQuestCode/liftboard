// xquest: log_bodyweight against a stand-in api (same shape as write-tools.test.js).
import { test, expect, afterEach, beforeEach } from 'vitest'
import http from 'node:http'
import { logBodyweight } from '../src/body-tools.js'
import { _resetWriteWindow } from '../src/write-tools.js'

const TOKEN = 'tok.secret-value'
let api
function stubApi(doc) {
  const s = { doc: structuredClone(doc), rev: 3, puts: [] }
  const server = http.createServer(async (req, res) => {
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (req.headers.authorization !== 'Bearer ' + TOKEN) return send(401, {})
    if (req.url === '/api/me') return send(200, { user: { id: 'u1' } })
    if (req.url === '/api/data' && req.method === 'GET') return send(200, { state: s.doc, rev: s.rev })
    if (req.url === '/api/data' && req.method === 'PUT') {
      let raw = ''; for await (const c of req) raw += c
      const body = JSON.parse(raw); s.puts.push(body); s.doc = body.state; s.rev++
      return send(200, { ok: true, rev: s.rev })
    }
    send(404, {})
  })
  return new Promise(r => server.listen(0, '127.0.0.1', () => { s.server = server; s.env = { OPENGYM_URL: `http://127.0.0.1:${server.address().port}`, OPENGYM_TOKEN: TOKEN }; r(s) }))
}
beforeEach(() => _resetWriteWindow())
afterEach(() => api?.server.close())

test('a weigh-in lands on its day in the profile unit, a pound reading is converted, a dry run saves nothing', async () => {
  api = await stubApi({ unit: 'kg', bodyweight: [], _wid: 'w1' })
  const dry = await logBodyweight.handler({ weight: 82.4, date: '2026-12-01', dry_run: true }, { env: api.env })
  expect(dry).toMatchObject({ saved: false, dry_run: true })
  expect(api.puts).toHaveLength(0)
  const r = await logBodyweight.handler({ weight: 82.4, date: '2026-12-01', time: '07:30' }, { env: api.env })
  expect(r).toMatchObject({ saved: true, date: '2026-12-01', unit: 'kg', logged: { weight: 82.4, time: '07:30' }, day_value: 82.4 })
  expect(api.puts[0].baseRev).toBe(3)
  const lb = await logBodyweight.handler({ weight: 180, unit: 'lb', date: '2026-12-02' }, { env: api.env })
  expect(lb.logged.weight).toBeCloseTo(81.6, 1)
  expect(api.doc.bodyweight.map(b => b.d)).toEqual(['2026-12-01', '2026-12-02'])
})

test('a future day is refused before anything is read', async () => {
  const r = await logBodyweight.handler({ weight: 80, date: '2999-01-01' }, { env: {} })
  expect(r).toMatchObject({ saved: false })
})
