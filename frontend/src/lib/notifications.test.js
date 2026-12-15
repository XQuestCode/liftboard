// @vitest-environment happy-dom
// xquest: what the bell lists and counts (lib/notifications.js).
import { beforeEach, describe, expect, it } from 'vitest'
import { feed, markSeen, unseenCount } from './notifications.js'

const NOW = Date.parse('2026-12-17T18:00:00Z')
const DAY = 86400000
const person = (id, name) => ({ id, name })
const friend = (id, name, summary, extra = {}) => ({ id: 'fr_' + id, user: person(id, name), since: NOW - 60 * DAY, theirs: ['metrics', 'workouts'], summary, ...extra })
const data = (over = {}) => ({
  today: '2026-12-17',
  me: { user: person('me', 'Me'), summary: { week: { done: 2 } } },
  incoming: [], outgoing: [], friends: [], ...over,
})

beforeEach(() => localStorage.clear())

describe('feed', () => {
  it('is empty without friends or requests', () => {
    expect(feed(null)).toEqual([])
    expect(feed(data(), NOW)).toEqual([])
  })
  it('puts requests first, then the newest', () => {
    const d = data({
      incoming: [{ id: 'r1', user: person('a', 'Alex'), at: NOW - 3 * DAY }],
      friends: [
        friend('m', 'Maya', { lastWorkout: '2026-12-17', week: { done: 1 }, flags: [] }),
        friend('s', 'Sam', { lastWorkout: '2026-12-15', week: { done: 1 }, flags: [{ kind: 'pr', n: 2, ex: ['Bench press', 'Squat'] }] }),
      ],
    })
    const items = feed(d, NOW)
    expect(items.map(i => i.kind)).toEqual(['request', 'trained', 'pr'])
    expect(items[2]).toMatchObject({ n: 2, ex: ['Bench press', 'Squat'], user: { name: 'Sam' } })
  })
  it('names a friend made in the last two weeks, not an old one', () => {
    const d = data({ friends: [friend('n', 'New', null, { since: NOW - 2 * DAY }), friend('o', 'Old', null)] })
    expect(feed(d, NOW).map(i => [i.kind, i.user.name])).toEqual([['friend', 'New']])
  })
  it('says who is ahead this week, only the one furthest ahead', () => {
    const d = data({ friends: [
      friend('a', 'Ana', { lastWorkout: '2026-12-16', week: { done: 3 }, flags: [] }),
      friend('b', 'Ben', { lastWorkout: '2026-12-16', week: { done: 5 }, flags: [] }),
      friend('c', 'Cy', { lastWorkout: '2026-12-16', week: { done: 1 }, flags: [] }),
    ] })
    const ahead = feed(d, NOW).filter(i => i.kind === 'ahead')
    expect(ahead).toHaveLength(1)
    expect(ahead[0]).toMatchObject({ user: { name: 'Ben' }, theirs: 5, mine: 2 })
  })
  it('leaves out what a friend does not share', () => {
    const d = data({ friends: [friend('p', 'Private', { lastWorkout: '2026-12-17', week: { done: 9 }, flags: [{ kind: 'pr', n: 1 }] }, { theirs: [] })] })
    expect(feed(d, NOW)).toEqual([])
  })
})

describe('the badge', () => {
  const d = data({
    incoming: [{ id: 'r1', user: person('a', 'Alex'), at: NOW }],
    friends: [friend('m', 'Maya', { lastWorkout: '2026-12-17', week: { done: 1 }, flags: [] })],
  })
  it('counts everything new, then only the requests once the bell was opened', () => {
    const items = feed(d, NOW)
    expect(unseenCount('me', items)).toBe(2)
    markSeen('me', items)
    expect(unseenCount('me', items)).toBe(1)   // the request, until it is answered
    expect(unseenCount('someone-else', items)).toBe(2)   // per profile
  })
  it('counts it again when something changes (a new record)', () => {
    markSeen('me', feed(d, NOW))
    const more = data({ friends: [friend('m', 'Maya', { lastWorkout: '2026-12-17', week: { done: 1 }, flags: [{ kind: 'pr', n: 1 }] })] })
    expect(unseenCount('me', feed(more, NOW))).toBe(1)
  })
})
