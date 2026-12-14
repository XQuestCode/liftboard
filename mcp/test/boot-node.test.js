// xquest: the server must load under plain node, not only under vitest. Vitest maps a `.js`
// import onto a `.ts` file, node does not: after openGym 1.4.7 renamed lib/exercises.js to .ts,
// friends-tools.js still imported the .js name, every test passed, and the live container crashed.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'

describe('plain node', () => {
  it('loads the server module and lists every tool', () => {
    const dir = fileURLToPath(new URL('..', import.meta.url))
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', "const m = await import('./src/server.js'); console.log(m.ALL_TOOLS.length)"], { cwd: dir, encoding: 'utf8' })
    expect(Number(out.trim())).toBeGreaterThan(20)
  }, 30000)
})
