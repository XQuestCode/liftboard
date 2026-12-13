// @vitest-environment happy-dom
// xquest: the landing page is never in the way of the unit tests' sign-in screen.
import { test, expect } from 'vitest'
import { wantsLanding } from './Landing.jsx'
test('off under test, so the app starts at sign-in', () => { expect(wantsLanding()).toBe(false) })
