// The parts of a session the tests stand in for: a clock, the file system, the log and sent messages.
import { mock } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'

export type World = { submits: string[]; clock: ReturnType<typeof mock.clock> }

export function world(on: On): World {
  const submits: string[] = []
  const clock = mock.clock(on, { now: Date.parse('2026-01-01T10:00:00.000Z') })
  mock.env(on, {})
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('fs.read', async ($, e) => ({ deny: `ENOENT: ${e.path}` }))
  on('ui.log', async () => ({ value: undefined }))
  on('prompt.submit', async ($, e) => {
    submits.push(e.text)
    return { text: e.text }
  })
  return { submits, clock }
}

export const start = ($: Engine) =>
  $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
