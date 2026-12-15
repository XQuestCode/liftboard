// @vitest-environment happy-dom
// xquest: the app's side of GET /api/events: what each kind of change reads again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ friends: vi.fn(async () => ({})), nutrition: vi.fn(async () => ({})), remote: null }))
vi.mock('./friends.js', () => ({ readFriends: m.friends }))
vi.mock('./nutrition.js', () => ({ nutritionChanged: m.nutrition }))
vi.mock('./api.js', () => ({ remoteAuth: () => m.remote }))

import { refreshKinds, startLiveEvents, stopLiveEvents } from './live-events.js'

class FakeES {
  static last = null
  constructor(url, opts) { this.url = url; this.opts = opts; this.handlers = {}; this.closed = false; FakeES.last = this }
  addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn) }
  fire(type, data) { for (const fn of this.handlers[type] || []) fn({ data: data && JSON.stringify(data) }) }
  close() { this.closed = true }
}

beforeEach(() => { vi.useFakeTimers(); m.friends.mockClear(); m.nutrition.mockClear(); m.remote = null; globalThis.EventSource = FakeES })
afterEach(() => { stopLiveEvents(); vi.useRealTimers() })

describe('live events', () => {
  it('reads again only what changed', async () => {
    const check = vi.fn()
    await refreshKinds(new Set(['nutrition']), { checkServer: check })
    expect(m.nutrition).toHaveBeenCalledTimes(1)
    expect(check).not.toHaveBeenCalled()
    expect(m.friends).not.toHaveBeenCalled()
    await refreshKinds(new Set(['data', 'friends']), { checkServer: check })
    expect(check).toHaveBeenCalledTimes(1)
    expect(m.friends).toHaveBeenCalledTimes(1)
  })

  it('listens with the session cookie, and a burst of changes reads each part once', async () => {
    const check = vi.fn()
    startLiveEvents({ checkServer: check })
    const es = FakeES.last
    expect(es.url).toMatch(/\/api\/events$/)
    expect(es.opts).toEqual({ withCredentials: true })
    es.fire('open')
    es.fire('change', { kind: 'nutrition' }); es.fire('change', { kind: 'nutrition' }); es.fire('change', { kind: 'data' })
    expect(m.nutrition).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(300)
    expect(m.nutrition).toHaveBeenCalledTimes(1)
    expect(check).toHaveBeenCalledTimes(1)
  })

  it('back after a gap, everything is read once', async () => {
    const check = vi.fn()
    startLiveEvents({ checkServer: check })
    FakeES.last.fire('open'); FakeES.last.fire('open')
    await vi.advanceTimersByTimeAsync(300)
    expect(check).toHaveBeenCalledTimes(1)
    expect(m.nutrition).toHaveBeenCalledTimes(1)
    expect(m.friends).toHaveBeenCalledTimes(1)
  })

  it('a paired phone on a remote server keeps its half-minute check instead; stopping closes the stream', () => {
    m.remote = { base: 'https://x', headers: {} }
    expect(startLiveEvents({})).toBeNull()
    m.remote = null
    const es = startLiveEvents({})
    stopLiveEvents()
    expect(es.closed).toBe(true)
  })
})
