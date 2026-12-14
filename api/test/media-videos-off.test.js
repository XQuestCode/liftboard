// xquest: MEDIA_VIDEOS=off keeps videos on the phone; the server says so and takes none.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mediaLimits, mediaConfig } from '../media.js'

test('videos are on unless MEDIA_VIDEOS is off', () => {
  assert.equal(mediaLimits({}).videos, true)
  assert.equal(mediaConfig(mediaLimits({})).sets, true)
  const off = mediaLimits({ MEDIA_VIDEOS: 'off', MEDIA_QUOTA_MB: '50' })
  assert.equal(off.videos, false)
  assert.equal(off.quotaMB, 50)
  const cfg = mediaConfig(off)
  assert.equal(cfg.videos, false)
  assert.equal(cfg.sets, false)   // a set's video stays on the phone that filmed it
  assert.equal(cfg.avatar, true)  // photos still go
})
