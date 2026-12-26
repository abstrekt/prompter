// Prompter: a button under the message box that improves the draft before it is sent. A press opens a card with the
// better version, what changed and at most two questions. Nothing runs before a press, and nothing is sent from here.
// The rules are in skills/prompter/rules.md; everything that needs no engine is in core.ts.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren } from 'claude-code'

import type { PromptCard, PromptPhase } from '../types'
import { RULES_FILE, SHAPE, SHAPE_DEEP, SHAPE_REFRAME, SHAPE_SHARPEN, askText, askedAfter, asksShown, changeCount, changesIn, holdsBoth, lostParts, nearWords, messageOf, parseReading, rulesFrom, splitCommand, talkOf, whyNot, withRisks } from './core'
import type { Depth, More, Piece, Reading } from './core'
import { dots, startDots } from './dots'
import { callFor, followsSession, levelOf, modelsFrom, savedEffort } from './models'

const SHAPES = { quick: SHAPE, deep: SHAPE_DEEP, sharpen: SHAPE_SHARPEN, reframe: SHAPE_REFRAME } as const
// What the button says while each kind of press is read.
const READING = { quick: 'reading', deep: 'deeper', sharpen: 'sharpening', reframe: 'reframing' } as const
const isBusy = (phase: PromptPhase) => phase === 'reading' || phase === 'deeper' || phase === 'sharpening' || phase === 'reframing'
// The project's own rules, which every look but the quick one reads.
const PROJECT_RULES = 'CLAUDE.md'
// How long the button says why there is no card.
const NOTE_MS = 5000
// Presses the button from the keyboard, in the terminal. The card's buttons: ctrl+x tab, then tab and enter.
const CHORD = 'ctrl+x i'
// When the box is looked at a second time after Use this.
const REPAIR_MS = 500

const phaseAtom = atom({ plugin: 'prompter', key: 'promptPhase' } as const, 'idle')
// The frame of the dots drawn while a draft is read.
const tickAtom = atom({ plugin: 'prompter', key: 'waitTick' } as const, 0)
// The effort of the session's last request, kept across a reload.
const effortAtom = atom({ plugin: 'prompter', key: 'promptEffort' } as const, null)
const cardAtom = atom({ plugin: 'prompter', key: 'promptCard' } as const, null)

// Which model each look uses, from the plugin's settings.
let models = modelsFrom(undefined, undefined)

// What Prompter remembers about the message being written, until it is sent or the box is emptied: the questions
// its cards have shown (never asked a second time), and the text Use this put in the box (not checked again
// until the person changes it).
const memory = { asked: [] as string[], checked: '' }
function forget() {
  memory.asked = []
  memory.checked = ''
}

// What the button says.
const LABELS: Record<PromptPhase, string> = {
  idle: 'Prompter',
  reading: 'Reading…',
  deeper: 'Reading deeper…',
  sharpening: 'Sharpening…',
  reframing: 'Finding the words…',
  empty: 'Type a message first',
  command: 'Only a command',
  long: 'Too long to check',
  clear: 'Already clear',
  failed: 'Could not check it',
  lost: 'It lost a detail, press again',
  changed: 'You changed it, press again',
  checked: 'Checked · press again to double-check',
}

// Quiet on purpose: one colour for what is new, and what was dropped fades. A moved word is still there, so it is
// never struck through.
const LOOKS: Record<Piece['kind'], object> = {
  same: {},
  new: { color: 'success' },
  gone: { dimColor: true, strikethrough: true },
  moved: { underline: true },
}
// A change that can alter the meaning: a dropped wish, a name nobody typed, a "don't" at another place. It is marked
// in the text itself, because a line of its own said again what the text already shows.
const RISK = { color: 'warning', dimColor: false } as const
// The width of the card's label column, one more than its longest label ("You want").
const LABEL_WIDTH = 10

function debug($: EngineInterface, text: string) {
  $.ui.log(`prompter: ${text}`, { to: 'debug' })
}

/** The button says why there is no card, then goes back to its name. */
async function note($: EngineInterface, phase: Exclude<PromptPhase, 'idle' | 'reading' | 'deeper' | 'sharpening' | 'reframing'>) {
  await update($, phaseAtom, () => phase)
  $.clock.after(NOTE_MS, () => update($, phaseAtom, now => (now === phase ? 'idle' : now)))
}

/** The session's model and effort, for a setting that follows them. */
async function sessionNow($: EngineInterface) {
  const model = await $.session.model()
  const effort = (await read($, effortAtom)) ?? savedEffort(await $.settings.read().catch(() => ({})), model)
  return { model, ...levelOf(effort) }
}

// Enough to reach the summary a compacted conversation starts with; the model still gets only the last few.
const ROWS_READ = 1000

/** The model's reading of the draft, or why there is none. */
async function readingOf($: EngineInterface, draft: string, depth: Depth, more: More = {}): Promise<Reading | 'failed' | 'lost'> {
  const startedAt = await $.clock.now()
  const { command, message } = splitCommand(draft)
  const rules = rulesFrom(await $.fs.read(`${$.plugin.root}/${RULES_FILE}`), depth)
  const rows = await $.session.messages({ last: ROWS_READ })
  const talk = 'deny' in rows ? [] : talkOf(rows, depth)
  const near = 'deny' in rows ? [] : nearWords(rows, message)
  // A project without the file, or a folder that may not be read, gets every look but the quick one without it.
  const project = depth !== 'quick' ? await $.session.root().then(root => $.fs.read(`${root}/${PROJECT_RULES}`)).then(String, () => '') : ''
  const call = await callFor(models, depth, () => sessionNow($))
  const r = await $.model.complete({ ...call, system: rules, schema: SHAPES[depth], prompt: askText(talk, message, command, depth, project, { ...more, near }) })
  const reading = r.isAnswered ? parseReading(r.text, message, command) : undefined
  const lost = reading ? lostParts(draft, reading.better).length : 0
  debug($, `${depth}, ${call.model} at ${call.effort ?? 'its own'} effort, ${talk.length} rows, ${(await $.clock.now()) - startedAt} ms, ${!r.isAnswered ? r.reason : !reading ? 'unreadable answer' : lost > 0 ? `lost ${lost} parts` : 'ok'}`)
  return !reading ? 'failed' : lost > 0 ? 'lost' : reading
}

/** The button: the draft checked, and a card with the better version, or the button says why there is none. A press while the card of the same draft is open double-checks. */
async function improveDraft($: EngineInterface, asked?: Depth) {
  const phase = await read($, phaseAtom)
  if (isBusy(phase)) return
  const open = await read($, cardAtom)
  const draft = (await $.prompt.read()).text
  // A text Use this put in the box, unchanged since: checked already. A second press while the button says so double-checks.
  const isChecked = !open && memory.checked !== '' && draft === memory.checked
  if (isChecked && !asked && phase !== 'checked') return note($, 'checked')
  const depth: Depth = asked ?? (isChecked || (open && open.draft === draft && !open.isDeep) ? 'deep' : 'quick')
  await update($, cardAtom, () => null)
  const reason = whyNot(draft)
  if (reason === 'empty') forget()
  if (reason) return note($, reason)
  await show($, draft, depth)
}

/** Improves the draft without holding the press: one held over ten seconds is reported as failed, and a closer look can take longer. */
function startImproving($: EngineInterface, asked?: Depth) {
  void improveDraft($, asked).catch(err => debug($, `failed: ${String(err)}`))
}

/** Reads the draft and shows its card, or the button says why there is none. `correction` is the person's own word on what they meant. */
async function show($: EngineInterface, draft: string, depth: Depth, correction?: string) {
  await update($, phaseAtom, () => READING[depth])
  startDots($, 'row', async () => isBusy(await read($, phaseAtom)), () => update($, tickAtom, n => (n + 1) % 1000))
  const reading = await readingOf($, draft, depth, { asked: memory.asked, correction }).catch(err => {
    debug($, `failed: ${String(err)}`)
    return 'failed' as const
  })
  // Sent or changed while the model was reading: a card for the old draft would be about nothing.
  const now = (await $.prompt.read()).text
  if (now.trim() === '') return void (await update($, phaseAtom, () => 'idle'))
  if (now !== draft) return note($, 'changed')
  if (typeof reading === 'string') return note($, reading)
  // The double-check always has something to say: what Claude would do with the draft as it stands.
  const { willDo, whys, ...quick } = reading
  const isDeep = depth === 'deep'
  if (reading.better === draft.trim() && reading.assumed.length === 0 && reading.asks.length === 0 && !(isDeep && willDo)) return note($, 'clear')
  memory.asked = askedAfter(memory.asked, reading.asks)
  const card: PromptCard = { draft, ...(depth === 'quick' ? quick : reading), picked: {}, isDeep, ...(depth !== 'quick' && depth !== 'deep' && { mode: depth }), ...(correction && { correction }) }
  await update($, cardAtom, () => card)
  await update($, phaseAtom, () => 'idle')
}

/** Puts a text in the box in place of the draft the card was made for; a draft changed since is left alone. */
async function take($: EngineInterface, card: PromptCard, text: string) {
  await update($, cardAtom, () => null)
  if ((await $.prompt.read()).text !== card.draft) return note($, 'changed')
  const { isFilled, refusal } = await $.prompt.fill({ text, mode: 'replace' })
  if (!isFilled) {
    debug($, `not put in the box: ${refusal ?? 'refused'}`)
    return note($, 'failed')
  }
  memory.checked = text
  await repair($, card.draft, text)
  $.clock.after(REPAIR_MS, () => repair($, card.draft, text))
}

/** The desktop app can keep the old draft beside the new text: then the box is emptied and filled again. Anything else in the box is the person's and stays. */
async function repair($: EngineInterface, draft: string, text: string) {
  const box = (await $.prompt.read()).text
  if (!holdsBoth(box, draft, text)) return
  debug($, `the box kept the old draft (${draft.length} + ${text.length} = ${box.length} chars), filling it again`)
  await $.prompt.fill({ text: '', mode: 'replace' })
  if ((await $.prompt.read()).text !== '') return note($, 'failed')
  await $.prompt.fill({ text, mode: 'replace' })
}

/** The person says the card got their meaning wrong: the same draft is read again with their words as the truth. An earlier correction stays in force. */
async function correct($: EngineInterface, card: PromptCard, words: string) {
  const said = words.trim()
  const phase = await read($, phaseAtom)
  if (!said || isBusy(phase)) return
  if ((await $.prompt.read()).text !== card.draft) return note($, 'changed')
  await update($, cardAtom, () => null)
  await show($, card.draft, card.mode ?? (card.isDeep ? 'deep' : 'quick'), [card.correction, said].filter(Boolean).join('\n'))
}

/** A new session starts with no card and the button at rest. */
async function startPrompter($: EngineInterface) {
  forget()
  await update($, phaseAtom, () => 'idle')
  await update($, cardAtom, () => null)
}

/** The button under the message box and the card above it. */
export const register: Register = (on, options) => {
  models = modelsFrom(options.first_check_model, options.closer_look_model)
  // Only the session's own requests tell a plugin its effort. Nobody else gets a hook in their replies.
  if (followsSession(models)) {
    on('turn.step', async function* ($, e, next) {
      if (e.agentId === undefined && e.index === 0) await update($, effortAtom, () => levelOf(e.effort).effort ?? null).catch(() => undefined)
      return yield* next(e)
    })
  }

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await startPrompter($).catch(err => debug($, `not started: ${String(err)}`))
    return result
  })

  // A sent message takes its card away. The message itself goes on untouched.
  on('prompt.submit', { origin: { kind: 'composer' } }, async ($, e, next) => {
    forget()
    await update($, cardAtom, () => null).catch(() => undefined)
    return next(e)
  }).catch(($, e, next) => next(e))
  on('command.run', { origin: { kind: 'composer' } }, async ($, e, next) => {
    forget()
    await update($, cardAtom, () => null).catch(() => undefined)
    return next(e)
  }).catch(($, e, next) => next(e))

  // Not awaited: a key waits 50 ms at most, and the check takes seconds.
  on('ui.key', { component: 'Prompt', key: CHORD }, async $ => {
    startImproving($)
    return {}
  })

  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const phase = await read($, phaseAtom)
    // While a draft is read: three small dots with a wave of brightness, and no words.
    if (isBusy(phase)) {
      return (
        <Box gap="sm">
          {await next(e)}
          {dots({ Box, Text }, await read($, tickAtom), 'prompter-busy')}
        </Box>
      )
    }
    const hint = phase === 'idle' && e.surface === 'terminal' && e.viewport?.isFullscreen === false ? ` (${CHORD})` : ''
    return (
      <Box gap="sm">
        {await next(e)}
        <Button key="prompter" label={LABELS[phase] + hint} dimColor onPress={() => startImproving($)} />
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const card = await read($, cardAtom)
    if (!card || e.props.hasSurvey) return next(e)
    const { Box, Button, Input, Text } = $.ui.resolve(e)
    const text = messageOf(card, card.picked)
    const pieces = changesIn(card.draft, text)
    const shown = withRisks(pieces, card.draft, card.better, card.assumed)
    const count = changeCount(pieces)
    const pick = (ask: number, choice: number) =>
      update($, cardAtom, now => (now ? { ...now, picked: { ...now.picked, [ask]: now.picked[ask] === choice ? -1 : choice } } : now))
    // One label column, so every line of the card starts at the same place.
    const line = (key: string, label: string, body: string, color?: 'warning') => (
      <Box key={key} flexDirection="row" alignItems="flex-start">
        <Box width={LABEL_WIDTH} flexShrink={0}><Text dimColor>{label}</Text></Box>
        <Box flexShrink={1}><Text color={color}>{body}</Text></Box>
      </Box>
    )
    // The card is read top to bottom: what was understood, the message, the open questions, then the choice. The
    // answer is the last line, where reading ends.
    const row = (key: string, label: string, body: RenderChildren) => (
      <Box key={key} flexDirection="row">
        <Box width={LABEL_WIDTH} flexShrink={0}><Text dimColor>{label}</Text></Box>
        <Box flexDirection="row" gap="sm" flexShrink={1}>{body}</Box>
      </Box>
    )
    const redo = [
      !card.isDeep && <Button key="deep" label="Double-check" variant="secondary" onPress={() => startImproving($, 'deep')} />,
      // The two rewrites that add what the person did not write, so each runs only when pressed.
      card.mode !== 'sharpen' && <Button key="sharpen" label="Sharpen" variant="secondary" onPress={() => startImproving($, 'sharpen')} />,
      card.mode !== 'reframe' && <Button key="reframe" label="Reframe" variant="secondary" onPress={() => startImproving($, 'reframe')} />,
    ]
    const answer = [
      // With nothing changed there is nothing to use: the button comes once a change or a picked answer makes one.
      <Button key="keep" label="Keep mine" role="dismiss" onPress={() => update($, cardAtom, () => null)} />,
      count > 0 && <Button key="use" label="Use this" variant="primary" onPress={() => take($, card, text)} />,
    ]
    // The space between the card's groups: one row in a terminal, the app's own smaller step elsewhere.
    const blank = (key: string) => <Box key={key} marginTop="md" />
    const kind = card.mode === 'sharpen' ? 'sharpened · ' : card.mode === 'reframe' ? 'reframed · ' : card.isDeep ? 'double-checked · ' : ''
    const title = `Prompter · ${kind}${count === 0 ? 'no changes' : count === 1 ? '1 change' : `${count} changes`}${shown.some(p => p.isRisk) ? ' · check the highlighted words' : ''}`
    const asks = asksShown(card.asks, card.picked)
    const notes = [
      card.correction && line('said', 'You said', card.correction.split('\n').join('; ')),
      card.willDo && line('willDo', 'As typed', card.willDo),
      ...(card.words ?? []).map((w, i) => line(`word:${i}`, i === 0 ? 'Words' : '', `${w.word}: ${w.means}`)),
      (card.words ?? []).length > 0 && line('words-note', '', 'From the model\u2019s memory, not looked up.', 'warning'),
      ...(card.whys ?? []).map((why, i) => line(`why:${i}`, i === 0 ? 'Why' : '', why)),
      card.assumed.length > 0 && line('assumed', 'Assumed', card.assumed.join('; ')),
    ].filter(Boolean)
    return (
      <Box flexDirection="column" borderStyle="round" borderDimColor paddingX={1}>
        <Text key="title" dimColor>{title}</Text>
        {blank('gap:read')}
        {/* What Prompter took the person to be after, before its version: a wrong one is seen at once and set right in the field below. */}
        {card.goal && line('goal', 'You want', card.goal)}
        {card.goal && blank('gap:goal')}
        <Box key="message" flexDirection="row" alignItems="flex-start">
          <Box width={LABEL_WIDTH} flexShrink={0}><Text dimColor>{count === 0 ? 'Message' : 'Better'}</Text></Box>
          <Box flexShrink={1}><Text key="better">{shown.map(p => <Text {...LOOKS[p.kind]} {...(p.isRisk && RISK)}>{p.text}</Text>)}</Text></Box>
        </Box>
        {notes.length > 0 && blank('gap:notes')}
        {notes.length > 0 && <Box key="notes" flexDirection="column">{notes}</Box>}
        {asks.map((a, i) => (
          <Box key={`ask:${i}`} flexDirection="column">
            {blank(`gap:ask:${i}`)}
            {line(`question:${i}`, i === 0 && !card.isClear ? 'Unclear' : 'Missing', a.question, i === 0 && !card.isClear ? 'warning' : undefined)}
            <Box flexDirection="row" gap="sm" flexWrap="wrap" paddingLeft={LABEL_WIDTH}>
              {a.choices.map((c, k) => <Button key={`pick:${i}:${k}`} label={card.picked[i] === k ? `✓ ${c.label}` : c.label} onPress={() => pick(i, k)} />)}
            </Box>
          </Box>
        ))}
        {blank('gap:act')}
        {/* For when the card read the draft wrong: the person's own words, and the draft is read again by them. */}
        <Box key="wrong" flexDirection="row" alignItems="flex-start">
          <Box width={LABEL_WIDTH} flexShrink={0}><Text dimColor>Wrong?</Text></Box>
          {/* The desktop app keeps a one-line field at a fixed width; only a taller one grows, and only in a column. */}
          <Box key="field" flexDirection="column" flexGrow={1} flexShrink={1}>
            <Input key="fix" placeholder="Say what you meant" submitLabel="Rewrite" {...(e.surface !== 'terminal' && { rows: 2 })} onSubmit={words => void correct($, card, words)} />
          </Box>
        </Box>
        {/* The rewrites at the left, the answer at the right end; on a narrow card the answer wraps and stays right. */}
        <Box key="foot" flexDirection="row" gap="sm" flexWrap="wrap" marginTop="sm">
          {row('redo', 'Redo', redo)}
          <Box key="answer" flexDirection="row" gap="sm" flexGrow={1} justifyContent="flex-end">{answer}</Box>
        </Box>
      </Box>
    )
  })
}
