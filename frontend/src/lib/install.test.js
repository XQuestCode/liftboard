// @vitest-environment happy-dom
// xquest: which install route a browser gets (lib/install.js).
import { test, expect } from 'vitest'
import { platform, promptInstall, hidden, hide } from './install.js'

test('iPhone and iPad (which says Macintosh but has touch) get the Safari steps', () => {
  expect(platform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).toBe('ios')
  expect(platform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 })).toBe('ios')
  expect(platform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 })).toBe('desktop')
  expect(platform({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)' })).toBe('android')
})

test('the browser prompt is used once and only when the browser offered it', async () => {
  expect(await promptInstall()).toBe('unavailable')
  const e = new Event('beforeinstallprompt')
  let shown = 0
  e.prompt = async () => { shown++ }
  e.userChoice = Promise.resolve({ outcome: 'accepted' })
  window.dispatchEvent(e)
  expect(await promptInstall()).toBe('accepted')
  expect(shown).toBe(1)
  expect(await promptInstall()).toBe('unavailable')
})

test('a card put away stays away', () => {
  expect(hidden('t')).toBe(false)
  hide('t')
  expect(hidden('t')).toBe(true)
})
