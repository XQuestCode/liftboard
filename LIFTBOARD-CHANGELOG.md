# Liftboard changelog

Liftboard has its own version, in `frontend/liftboard.json`, shown in Settings → About.
The openGym release it is built on is shown under it ("Built on openGym v…"). openGym's own
notes are in CHANGELOG.md.

Numbering (semantic versioning):
- **major** (2.0.0): a change people must act on, such as data moved or a feature removed;
- **minor** (1.1.0): something new people can see or use;
- **patch** (1.0.1): fixes and small polish.

Each release is tagged `liftboard-vX.Y.Z` (not `vX.Y.Z`, which are openGym's tags).

## v1.0.0 (2026-12-14), built on openGym 1.4.6

The first numbered Liftboard release: everything added on top of openGym so far.

- **Diet**: food, water and supplements, with calories and protein, logged by hand or by your AI.
- **Friends**: add friends and see each other's lifts.
- **Connect your AI**: Claude, ChatGPT or Gemini as a connector, with step-by-step help, a copyable
  "walk me through it" message and a first message to send. A connector gets full access
  (see and change) by default; you can still turn any part down before allowing it.
- **Landing page** for visitors, install-as-an-app steps, and staying signed in.
- **Onboarding**: a 3-step welcome and a Getting started checklist (home screen first).
- **Admin analytics** for the server owner.
- **Speed**: visitors get only the landing page first, the app loads in the background; Brotli
  and HTTP/2; first paint on a slow phone went from 8 s to under 1 s.
- **Media**: photos, GIFs and sounds upload (50 MB per person); videos stay on the phone that
  recorded them.
- **Bug reports** from Settings now go to the Liftboard repository.
- Nightly encrypted backups (server side).
