// How this mod shows a wait: three small dots with a wave of brightness, and no words.
// The mod that waits keeps the frame in an atom of its own (the engine reads an atom only where
// it is declared), reads it while drawing, and hands `next` here to move it; the timer stops itself once nothing
// waits any more.

import type { EngineInterface } from 'claude-code'

const DOTS = 3
// A timer that outlives its wait (a lost subagent, a hook that threw) stops here: ten minutes of the slow tick.
const MAX_TICKS = 2500

/** How bright dot `i` is on frame `tick`, 0 to 1: a wave that runs from the first dot to the last, a third of a turn apart, so one is always bright and one dim. */
export const dotLevel = (tick: number, i: number) => (Math.sin(tick * 0.6 - i * 2.1) + 1) / 2

const grey = (level: number) => {
  const v = Math.round(70 + 185 * level)
  return `rgb(${v},${v},${v})`
}

type Elements = Pick<ReturnType<EngineInterface['ui']['resolve']>, 'Box' | 'Text'>
type Busy = () => boolean | Promise<boolean>

// The row moves at about 8 frames a second; a pane, whose drawing is larger, at about 4, two steps of the wave each.
const PERIOD_MS = { row: 120, pane: 240 } as const
const running: { row?: { cancel: () => void }; pane?: { cancel: () => void } } = {}

/** Starts a wait's dots moving: `next` moves the caller's frame on, until `isBusy` says the wait is over. A second start while they move adds nothing. */
export function startDots($: EngineInterface, where: 'row' | 'pane', isBusy: Busy, next: () => unknown) {
  if (running[where]) return
  let ticks = 0
  const timer = $.clock.every(PERIOD_MS[where], async () => {
    ticks += 1
    if (ticks > MAX_TICKS || !(await isBusy())) {
      timer.cancel()
      if (running[where] === timer) delete running[where]
      return
    }
    await next()
  })
  running[where] = timer
}

/** The dots at frame `tick`. `step` is how far the wave moves per frame. Bold makes them bigger in the terminal, `size` in the app. */
export function dots(elements: Elements, tick: number, key: string, step = 1) {
  const { Box, Text } = elements
  return (
    <Box key={key} flexDirection="row">
      {Array.from({ length: DOTS }, (_, i) => <Text key={`dot:${i}`} size="heading" weight="bold" color={grey(dotLevel(tick * step, i))}>{i < DOTS - 1 ? '• ' : '•'}</Text>)}
    </Box>
  )
}
