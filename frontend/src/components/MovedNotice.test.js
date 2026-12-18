import { describe, it, expect } from 'vitest'
import { movedTarget } from './MovedNotice.jsx'

describe('movedTarget (xquest)', () => {
  const cfg = { moved: { to: 'https://liftboard.fit', from: ['https://liftboard.xquest.dev'] } }
  it('points an old address to the new one', () => expect(movedTarget(cfg, 'https://liftboard.xquest.dev')).toBe('https://liftboard.fit'))
  it('says nothing at the new address or elsewhere', () => {
    expect(movedTarget(cfg, 'https://liftboard.fit')).toBe(null)
    expect(movedTarget(cfg, 'http://localhost:5173')).toBe(null)
    expect(movedTarget({}, 'https://liftboard.xquest.dev')).toBe(null)
    expect(movedTarget({ moved: { to: 'javascript:alert(1)', from: ['https://liftboard.xquest.dev'] } }, 'https://liftboard.xquest.dev')).toBe(null)
  })
})
