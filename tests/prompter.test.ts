// Prompter end to end in a fake session: the button, its card, and every way the model can fail. No model is called:
// a test sets the answer of $.model.complete.
import { describe, expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'

import { start, world } from './world'
import { addedFacts, askText, asksShown, changeCount, changesIn, holdsBoth, leftOut, lostParts, messageOf, movedLimits, nearWords, parseReading, rulesFrom, splitCommand, talkOf, whyNot, askedAfter, appliedCard, rowsOf, TIPS } from '../hooks/core'
import { dotLevel } from '../hooks/dots'
import { modelsFrom } from '../hooks/models'

const CLEAR = { points: [], otherReading: '', isClear: true, assumed: [], asks: [] }
const TIDY = { ...CLEAR, better: 'Make the left one longer.', assumed: ['the left one = paper cut'] }
const LONGER = { question: 'How much longer?', choices: [{ label: 'A little', line: 'About 3 seconds more.' }, { label: 'As long as the right one', line: 'As long as the right one.' }] }
const SOUND = { question: 'Keep its sound?', choices: [{ label: 'Yes', line: 'Keep its sound.' }, { label: 'No', line: 'Drop its sound.' }] }
const UNCLEAR = { ...CLEAR, isClear: false, better: 'Delete the other look.', asks: [{ question: 'Which look?', choices: [{ label: 'Paper cut', line: 'The paper cut look.' }, { label: 'Neon rain', line: 'The neon rain look.' }] }] }
const RULES = '# Title\n\nNotes.\n\n---\n\nYou improve one message.\n\n## 1. Read it\n\nisClear: false only when it is.\n\n## 4. The double-check\n\nwillDo: what Claude would do.\n\n## 5. Sharpen\n\nwhys: what each added line gets.\n\n## 6. Reframe\n\nwords: the expert terms.\n'
const DEEP = { ...TIDY, willDo: 'Lengthen one of the two looks, guessing which.', whys: ['"the left one" now has its name'] }

function setup(on: On) {
  const calls: { system: string; prompt: string }[] = []
  const box = { text: '', keepsOld: false }
  // `during` runs while the model is reading, as a person who goes on typing or sends.
  const reply: { model: unknown; rules: string; during?: () => void | Promise<void> } = { model: TIDY, rules: RULES }
  // Before the world, which answers every other file read.
  on('fs.read', { path: /skills\/prompter\/rules\.md$/ }, async () => ({ value: reply.rules }) as never)
  const w = world(on)
  on('session.messages', async () => ({ value: [{ role: 'assistant', text: 'Two looks are ready.', toolUses: [] }] }) as never)
  on('model.complete', async ($, e) => {
    calls.push(e as never)
    await reply.during?.()
    const m = reply.model
    if (m === 'throw') throw new Error('no model')
    if (m === 'aborted') return { value: { isAnswered: false, reason: 'aborted' } } as never
    return { value: { isAnswered: true, text: typeof m === 'string' ? m : JSON.stringify(m), usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } } as never
  })
  on('prompt.read' as 'prompt.fill', async () => ({ value: { text: box.text, cursor: 0 } }) as never)
  on('prompt.fill', async ($, e) => {
    box.text = box.keepsOld && e.text ? box.text + e.text : e.text
    return { isFilled: true, text: e.text, cursor: 0 } as never
  })
  return { w, calls, box, reply }
}

const say = ($: Engine, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' } as never, wait: false })
const mount = ($: Engine, component: 'SessionMode' | 'AbovePrompt', surface: 'desktop' | 'terminal') =>
  $.ui.mount({ plugin: 'prompter', surface, component, props: component === 'SessionMode' ? { modes: [] } : { hasSurvey: false } } as never)

/** The button's row and the card, mounted, with short ways to read them. */
async function open($: Engine, surface: 'desktop' | 'terminal' = 'desktop') {
  const row = await mount($, 'SessionMode', surface)
  const card = await mount($, 'AbovePrompt', surface)
  return {
    row, card,
    press: () => row.press({ key: 'prompter' }),
    label: async () => (await row.find({ key: 'prompter' }))?.props.label,
    words: async () => (await card.findAll({ type: 'Text' })).map(x => x.text),
    /** The better version as the card shows it, every mark removed. */
    better: async () => {
      const all = (await card.findAll({ type: 'Text' })).map(x => x.text)
      return all[all.findIndex(t => t === 'Better' || t === 'Message') + 1]
    },
    /** Whether a line of the card has this label and this text beside it. */
    says: async (label: string, body: string) => {
      const all = (await card.findAll({ type: 'Text' })).map(x => x.text)
      return all.some((t, i) => t === label && all[i + 1] === body)
    },
    /** Types in the Wrong? field and sends it. Its key changes with each version of the card, which empties it. */
    correct: async (text: string) => card.input({ key: (await card.findAll({ type: 'Input' }))[0]!.key as string, text, kind: 'submit' }),
    isOpen: async () => (await card.find({ key: 'close' })) !== undefined,
  }
}

/** The words the card marks as worth checking. */
const risks = async (s: Awaited<ReturnType<typeof open>>) => (await s.card.findAll({ type: 'Text' })).filter(x => x.props.color === 'warning').map(x => x.text)

const shown = (message: string, better: string) => changesIn(message, better).map(p => ({ same: p.text, new: `+${p.text}+`, gone: `-${p.text}-`, moved: `~${p.text}~` })[p.kind]).join('')

describe('prompter: the rules without a model', () => {
  test('a draft is split after its command and the settings with a colon', async () => {
    const cases: [string, string, string][] = [
      ['/worker sonnet high: also make it red', '/worker sonnet high: ', 'also make it red'],
      ['/team:worker fix the menu', '/team:worker ', 'fix the menu'],
      ['/compact Keep: the task', '/compact Keep: ', 'the task'],
      ['/worker open https://x.dev now', '/worker ', 'open https://x.dev now'],
      ['/worker\nfix the menu', '/worker\n', 'fix the menu'],
      ['/tmp/x.log has an error', '', '/tmp/x.log has an error'],
      ['sonnet high: make it red', '', 'sonnet high: make it red'],
    ]
    for (const [draft, command, message] of cases) expect(splitCommand(draft)).toEqual({ command, message })
    expect(['/worker fix the menu', '/worker high: fix it'].map(whyNot)).toEqual([undefined, undefined])
  })

  test('bare commands, an empty box and very long drafts are not checked; a path or a tag at the start is no command', async () => {
    expect(['', '  ', '/review this', '/autocompact auto all', '/team:visual', '!ls', 'x'.repeat(6001)].map(whyNot)).toEqual(['empty', 'empty', 'command', 'command', 'command', 'command', 'long'])
    expect(['whats next', '/tmp/x.log has an error', '<div> is broken'].map(whyNot)).toEqual([undefined, undefined, undefined])
  })

  test('an answer that is not usable is no reading; an unclear one without a real question counts as clear', async () => {
    expect(parseReading('sorry', 'x')).toBeUndefined()
    expect(parseReading('{"better":"x"}', 'x')).toBeUndefined()
    expect(parseReading(JSON.stringify({ isClear: false }), 'keep me')).toEqual({ isClear: true, better: 'keep me', assumed: [], asks: [] })
    expect(parseReading(JSON.stringify({ ...UNCLEAR, asks: [{ question: 'Which?', choices: [{ label: 'One', line: 'One.' }] }] }), 'x')?.isClear).toBe(true)
  })

  test('new words and dropped words are both shown; a typo put right shows its new form only', async () => {
    expect(shown('mak the left one longr', 'Make the left one longer.')).toBe('+Make +the left one +longer.+')
    expect(shown('do it now', 'Do it, now')).toBe('Do it, now')
    expect(shown("Don't Delete the users table.", 'Delete the users table.')).toBe("-Don't -Delete the users table.")
    expect(shown('do it now', 'Do it not')).toBe('Do it -now -+not+')
    expect(shown('fix it but do not touch the api', 'Fix it.')).toBe('Fix it.- but do not touch the api-')
  })

  // A moved limit is marked as moved, not as dropped in one place and new in the other. It is told apart from an
  // unchanged word, and the card names it, because a limit at another place can turn the message round.
  test('a word or marker that moved is never shown as dropped; a moved limit is named', async () => {
    expect(shown('delete a, dont delete b', 'Dont delete a, delete b')).toBe('~Dont ~delete a, delete b')
    expect(movedLimits(changesIn('delete a, dont delete b', 'Dont delete a, delete b'))).toEqual(['Dont'])
    const draft = 'analysis not just basic, [Image #1] also fix how it looks right now, make it look, clean,'
    const better = 'Analysis, not just basic.\nAlso fix how it looks right now [Image #1], make it look clean.'
    expect(changesIn(draft, better).filter(p => p.kind === 'gone')).toEqual([])
    expect(changesIn(draft, better).find(p => p.kind === 'moved')?.text).toBe('[Image #1], ')
    expect(movedLimits(changesIn(draft, better))).toEqual([])
    expect(shown('fix the menu and also the footer', 'Also fix the menu and the footer')).toBe('Also fix the menu and the footer')
    expect(shown('see [Image #1] and fix it', 'Fix it.')).toBe('-see [Image #1] and -Fix it.')
    expect(changeCount(changesIn('mak the left one longr', 'Make the left one longer.'))).toBe(2)
    expect(changeCount(changesIn('do it now', 'Do it, now'))).toBe(0)
  })

  test('a wish or a limit that is gone is named in the person\'s words', async () => {
    expect(leftOut('fix it but do not touch the api', 'Fix it.')).toEqual(['do not touch the api'])
    expect(leftOut('fix login, then signup, then the footer', 'Fix login.')).toEqual(['signup', 'the footer'])
    expect(leftOut("Don't Delete the users table.", 'Delete the users table.')).toEqual(["Don't Delete the users table"])
    expect(leftOut('button mat hatao', 'Button hatao.')).toEqual(['button mat hatao'])
    expect(leftOut('do not merge. fix the tests', "Fix the tests. Don't merge.")).toEqual([])
    expect(leftOut('mak it longr pls, thx bro', 'Make it longer, thanks.')).toEqual([])
  })

  test('names, numbers, links and files the person never typed are named', async () => {
    expect(addedFacts('fix the header', 'Fix the header in Studio, see /tmp/x.log, 3 places.')).toEqual(['/tmp/x.log', 'Studio', '3'])
    expect(addedFacts('merge that', 'Merge #42 in Studio.', ['that = #42'])).toEqual(['Studio'])
    expect(addedFacts('fix the header in studoi, 3 places', 'Fix the header in Studio, 3 places.')).toEqual([])
  })

  test('a lost link, path, file, number, marker or piece of code is caught, a typo with a digit is not', async () => {
    const isKept = (a: string, b: string) => lostParts(a, b).length === 0
    expect(isKept('open http://localhost:4931/x and 3 of [Image #1], see ~/a/b.md', 'Open http://localhost:4931/x and 3 of [Image #1]; see ~/a/b.md.')).toBe(true)
    for (const [a, b] of [['merge 42', 'Merge it.'], ['merge 3', 'Merge 4931.'], ['see [Image #1]', 'See the image.'], ['fix voice.ts', 'Fix the voice file.'], ['run `a  b`', 'Run `a b`.'], ['use mp4', 'Use a video.']]) expect(isKept(a!, b!)).toBe(false)
    for (const [a, b] of [['make the left 1 longer', 'Make the left one longer.'], ['use 0pus 5.6', 'Use Opus 5.6.'], ['wait 10mins', 'Wait 10 minutes.']]) expect(isKept(a!, b!)).toBe(true)
    expect(isKept('fix\n```\nif (a) b()\n```', 'Fix this:\n```\nif (a) c()\n```')).toBe(false)
  })

  test('one question at a time; the answers picked are added, others are not', async () => {
    const asks = [LONGER, SOUND]
    expect(asksShown(asks, {})).toEqual([LONGER])
    expect(asksShown(asks, { 0: 1 })).toEqual(asks)
    expect(asksShown(asks, { 0: -1, 1: 0 })).toEqual([LONGER])
    expect(messageOf({ better: 'Do it.', asks }, { 0: -1, 1: 0 })).toBe('Do it.\nKeep its sound.')
  })

  test('the box holding the old draft beside the new text is told from anything else', async () => {
    expect(holdsBoth('fix it Fix it.', 'fix it', 'Fix it.')).toBe(true)
    expect(holdsBoth('Fix it.\n\nfix it', 'fix it', 'Fix it.')).toBe(true)
    expect(holdsBoth('Fix it.', 'fix it', 'Fix it.')).toBe(false)
    expect(holdsBoth('fix it Fix it. and more', 'fix it', 'Fix it.')).toBe(false)
  })

  test('the instructions come from the skill\'s rules file; the talk keeps its last six rows without the harness notes', async () => {
    expect(rulesFrom(RULES)).toContain('## 1. Read it')
    expect(rulesFrom(RULES)).not.toContain('Notes.')
    expect(rulesFrom(RULES)).not.toContain('The double-check')
    expect(rulesFrom(RULES, 'deep')).toContain('willDo: what Claude would do.')
    expect(() => rulesFrom('no parts here')).toThrow()
    const rows = talkOf([...Array.from({ length: 8 }, (_, i) => ({ role: 'user', text: `m${i}` })), { role: 'user', text: '<system-reminder>x</system-reminder>' }, { role: 'assistant', text: 'ok<system-reminder>x</system-reminder>' }])
    expect(rows.map(r => r.text)).toEqual(['m3', 'm4', 'm5', 'm6', 'm7', 'ok'])
    expect(askText(rows, 'do it')).toContain('<message>\ndo it\n</message>')
    expect(askText(rows, 'do it')).not.toContain('project_rules')
    expect(askText(rows, 'do it', '', 'deep', 'Never push.')).toContain('<project_rules>\nNever push.\n</project_rules>')
    expect(talkOf(Array.from({ length: 30 }, (_, i) => ({ role: 'user', text: `m${i}` })), 'deep')).toHaveLength(20)
    expect(parseReading(JSON.stringify(DEEP), 'x')).toMatchObject({ willDo: DEEP.willDo, whys: DEEP.whys })
    expect(parseReading(JSON.stringify(TIDY), 'x')).not.toHaveProperty('willDo')
    // What the app writes by itself takes none of the few rows; a command with words after it stays, as typed.
    const app = [{ role: 'user', text: 'the mod is slow' }, { role: 'user', text: '<command-name>/reload-plugins</command-name>\n<command-message>reload-plugins</command-message>\n<command-args></command-args>' }, { role: 'user', text: '<task-notification>done</task-notification>' }, { role: 'user', text: '<command-message>review</command-message>\n<command-name>/review</command-name>\n<command-args>the api</command-args>' }]
    expect(talkOf(app).map(r => r.text)).toEqual(['the mod is slow', '/review the api'])
  })

  test('a word one letter away from one the talk often uses is handed over as a possible slip', async () => {
    const said = (text: string) => [{ role: 'assistant', text }]
    const mod = said('The mod works. A mod/plugin loads once, see docs/a.md and README.md. Test the mod.')
    expect(nearWords(mod, 'did we tested our md properly?')).toEqual([{ word: 'md', near: 'mod', times: 3 }])
    // Not a slip: seen too rarely, another ending, an everyday word, a word the talk itself uses, a limit.
    expect(nearWords(said('The mod works.'), 'our md')).toEqual([])
    expect(nearWords(said('One test, the test, a test.'), 'run the tests')).toEqual([])
    expect(nearWords(said('The for loop, a for loop, for all.'), 'do it or stop')).toEqual([])
    expect(nearWords(said('The file, a file, that file. The code is fine.'), 'looks fine')).toEqual([])
    expect(nearWords(said('A note, the note, one note.'), 'do not push')).toEqual([])
    expect(askText([], 'our md', '', 'quick', '', { near: nearWords(mod, 'our md') })).toContain('<near_words>\n- "md": the conversation says "mod" 3 times\n</near_words>')
    expect(askText([], 'our md')).not.toContain('near_words')
  })
})

describe('prompter: the button', () => {
  test('shows the better version on a card; Use this puts it in the box and sends nothing', async ($, on) => {
    const t = setup(on)
    await start($)
    for (const surface of ['desktop', 'terminal'] as const) {
      t.box.text = 'mak the left one longr'
      const s = await open($, surface)
      expect(await s.isOpen()).toBe(false)
      await s.press()
      expect(await s.words()).toContain('Prompter · 2 changes')
      expect(await s.better()).toBe('Make the left one longer.')
      expect(await s.says('Assumed', 'the left one = paper cut')).toBe(true)
      expect(t.box.text).toBe('mak the left one longr')
      await s.card.press({ key: 'use' })
      expect(t.box.text).toBe('Make the left one longer.')
      await s.card.press({ key: 'close' })
      expect(await s.isOpen()).toBe(false)
      expect(t.box.text).toBe('Make the left one longer.')
      await s.row.unmount()
      await s.card.unmount()
    }
    expect(t.w.submits).toEqual([])
  })

  test('sending a message makes no check and changes nothing', async ($, on) => {
    const t = setup(on)
    await start($)
    await say($, 'delete the other look')
    expect(t.w.submits).toEqual(['delete the other look'])
    expect(t.calls).toEqual([])
  })

  test('a command and its settings stay as typed, also when the model repeats them; the rest is improved', async ($, on) => {
    const t = setup(on)
    await start($)
    const s = await open($)
    for (const better of [TIDY.better, `/worker sonnet high: ${TIDY.better}`]) {
      t.reply.model = { ...TIDY, better, asks: [LONGER] }
      t.box.text = '/worker sonnet high: mak the left one longr'
      await s.press()
      expect(t.calls.at(-1)!.prompt).toContain('<message>\nmak the left one longr\n</message>')
      expect(t.calls.at(-1)!.prompt).toContain('<command>\n/worker sonnet high:\n</command>')
      await s.card.press({ key: 'pick:0:0' })
      await s.card.press({ key: 'use' })
      expect(t.box.text).toBe('/worker sonnet high: Make the left one longer.\nAbout 3 seconds more.')
    }
  })

  test('sending a command removes the card and still runs it', async ($, on) => {
    const t = setup(on)
    const ran: string[] = []
    on('command.run', { command: 'worker' }, (_, e) => {
      ran.push(e.args)
      return { text: 'started' }
    })
    await start($)
    const s = await open($)
    t.box.text = '/worker mak the left one longr'
    await s.press()
    expect(await s.isOpen()).toBe(true)
    await $.command.run({ command: 'worker', args: 'mak the left one longr', origin: { kind: 'composer' } } as never)
    expect(ran).toEqual(['mak the left one longr'])
    expect(await s.isOpen()).toBe(false)
  })

  test('a second press on the same draft, or Double-check, reads more and says what Claude would do and why', async ($, on) => {
    const t = setup(on)
    await start($)
    for (const again of ['button', 'card'] as const) {
      t.calls.length = 0
      t.reply.model = TIDY
      t.box.text = 'mak the left one longr'
      const s = await open($)
      await s.press()
      expect(t.calls[0]).toMatchObject({ model: 'sonnet', effort: 'low' })
      expect(t.calls[0]!.system).not.toContain('The double-check')
      expect(await s.says('As typed', DEEP.willDo)).toBe(false)
      t.reply.model = DEEP
      await (again === 'button' ? s.press() : s.card.press({ key: 'deep' }))
      expect(t.calls[1]).toMatchObject({ model: 'opus', effort: 'medium' })
      expect(t.calls[1]!.system).toContain('The double-check')
      // The request names the press, so the model fills willDo.
      expect(t.calls[1]!.prompt).toContain('The person asked for the double-check')
      expect(t.calls[0]!.prompt).not.toContain('The person asked for the double-check')
      expect(await s.words()).toContain('Prompter · double-checked · 2 changes')
      expect(await s.says('As typed', DEEP.willDo)).toBe(true)
      expect(await s.says('Why', DEEP.whys[0]!)).toBe(true)
      // The double-check is the last one: a third press starts again with the quick check.
      expect(await s.card.find({ key: 'deep' })).toBe(undefined)
      await s.card.press({ key: 'use' })
      expect(t.box.text).toBe('Make the left one longer.')
      await s.row.unmount()
      await s.card.unmount()
    }
  })

  test('the double-check shows its card also when it changes nothing; a changed draft gets the quick check again', async ($, on) => {
    const t = setup(on)
    t.reply.model = { ...CLEAR, better: 'Fix the menu.', willDo: 'Fix the menu, as asked.' }
    await start($)
    const s = await open($)
    t.box.text = 'Fix the menu.'
    await s.press()
    expect(await s.label()).toBe('Already clear')
    t.reply.model = TIDY
    t.box.text = 'mak the left one longr'
    await s.press()
    t.box.text = 'mak the right one longr'
    await s.press()
    expect(t.calls.at(-1)).toMatchObject({ model: 'sonnet' })
    t.reply.model = { ...CLEAR, better: 'mak the right one longr', willDo: 'Lengthen the right look.' }
    await s.press()
    expect(t.calls.at(-1)).toMatchObject({ model: 'opus' })
    expect(await s.words()).toContain('Prompter · double-checked · no changes')
    expect(await s.says('As typed', 'Lengthen the right look.')).toBe(true)
  })

  test('a moved picture marker is not struck through, and a moved limit is marked in the text', async ($, on) => {
    const t = setup(on)
    t.reply.model = { ...CLEAR, better: 'Dont delete a, delete b' }
    await start($)
    const s = await open($)
    t.box.text = 'delete a, dont delete b'
    await s.press()
    expect(await risks(s)).toEqual(['Dont '])
    expect((await s.card.findAll({ type: 'Text' })).filter(x => x.props.strikethrough).map(x => x.text)).toEqual([])
    t.reply.model = { ...CLEAR, better: 'Fix how it looks [Image #1], make it clean.' }
    t.box.text = '[Image #1] fix how it looks, make it clean'
    await s.press()
    expect((await s.card.findAll({ type: 'Text' })).filter(x => x.props.strikethrough).map(x => x.text)).toEqual([])
    expect((await s.card.findAll({ type: 'Text' })).filter(x => x.props.underline).map(x => x.text)).toEqual(['[Image #1], '])
  })

  test('the card is read top to bottom: the choices, the field, then the rewrites with the answer at the right end', async ($, on) => {
    const t = setup(on)
    t.reply.model = { ...TIDY, asks: [LONGER] }
    await start($)
    for (const surface of ['terminal', 'desktop'] as const) {
      t.box.text = 'mak the left one longr'
      const s = await open($, surface)
      await s.press()
      const keys = (await s.card.findAll({ type: 'Button' })).map(b => (b.props.key ?? b.key) as string)
      expect(keys).toEqual(['close', 'pick:0:0', 'pick:0:1', 'deep', 'sharpen', 'reframe', 'use'])
      const words = await s.words()
      for (const [before, after] of [['You want', 'Better'], ['Better', 'Wrong?'], ['Wrong?', 'Redo']] as const) {
        if (before === 'You want' && !words.includes(before)) continue
        expect(words.indexOf(before)).toBeLessThan(words.indexOf(after))
      }
      await s.card.press({ key: 'close' })
      await s.row.unmount()
      await s.card.unmount()
    }
  })

  test('the card is laid out the same on both surfaces: labels beside the first line, a gap between groups, a hint that fits', async ($, on) => {
    const t = setup(on)
    t.reply.model = { ...TIDY, goal: 'The left one runs longer.', asks: [LONGER] }
    await start($)
    for (const surface of ['terminal', 'desktop'] as const) {
      t.box.text = 'mak the left one longr'
      const s = await open($, surface)
      await s.press()
      const boxes = await s.card.findAll({ type: 'Box' })
      const box = (key: string) => boxes.find(b => (b.props.key ?? b.key) === key)
      for (const key of ['goal', 'message', 'question:0']) expect(box(key)?.props.alignItems).toBe('flex-start')
      for (const key of ['gap:read', 'gap:goal', 'gap:ask:0', 'gap:act']) expect(box(key)?.props.marginTop).toBe('md')
      expect(((await s.card.find({ type: 'Input' }))?.props.placeholder as string).length).toBeLessThan(20)
      // The field fills the card: the desktop app only widens a field of more than one line, inside a column.
      expect(box('field')?.props).toMatchObject({ flexDirection: 'column', flexGrow: 1 })
      expect((await s.card.find({ type: 'Input' }))?.props.rows).toBe(surface === 'desktop' ? 2 : undefined)
      expect(box('answer')?.props).toMatchObject({ flexGrow: 1, justifyContent: 'flex-end' })
      expect(await s.words()).not.toContain('Answer')
      await s.card.press({ key: 'close' })
      await s.row.unmount()
      await s.card.unmount()
    }
  })

  test('a card with nothing changed has no Use this until a picked answer makes a change', async ($, on) => {
    const t = setup(on)
    t.reply.model = { ...CLEAR, isClear: false, better: 'make the left one longer', asks: [LONGER] }
    await start($)
    const s = await open($)
    t.box.text = 'make the left one longer'
    await s.press()
    expect(await s.words()).toContain('Prompter · no changes')
    expect(await s.words()).toContain('Message')
    expect(await s.card.find({ key: 'use' })).toBe(undefined)
    await s.card.press({ key: 'pick:0:0' })
    expect(await s.card.find({ key: 'use' })).not.toBe(undefined)
  })

  // The test kit can't press a key at the prompt, so this checks the label only.
  test('terminal: the button names its key', async ($, on) => {
    setup(on)
    await start($)
    const plain = await $.ui.mount({ plugin: 'prompter', surface: 'terminal', component: 'SessionMode', props: { modes: [] }, viewport: { columns: 80, rows: 24, isFullscreen: false } } as never)
    expect((await plain.find({ key: 'prompter' }))?.props.label).toBe('Prompter (ctrl+x i)')
  })

  test('a dropped limit and an added name are marked in the text, and the title says to check them', async ($, on) => {
    const t = setup(on)
    t.reply.model = { ...CLEAR, better: 'Fix the header in Studio.' }
    await start($)
    const s = await open($)
    t.box.text = 'fix the header but dont touch the api'
    await s.press()
    expect(await risks(s)).toEqual(['but dont touch the api ', 'Studio'])
    expect((await s.words())[0]).toContain('check the highlighted words')
    for (const label of ['Left out', 'Added', 'Moved']) expect(await s.words()).not.toContain(label)
  })

  test('questions come one at a time; only a pressed answer is added, and a second press takes it back', async ($, on) => {
    const t = setup(on)
    t.reply.model = { ...TIDY, asks: [LONGER, SOUND] }
    await start($)
    const s = await open($)
    t.box.text = 'mak the left one longr'
    await s.press()
    expect(await s.says('Missing', 'How much longer?')).toBe(true)
    expect(await s.says('Missing', 'Keep its sound?')).toBe(false)
    await s.card.press({ key: 'pick:0:1' })
    expect(await s.better()).toBe('Make the left one longer.\nAs long as the right one.')
    expect(await s.says('Missing', 'Keep its sound?')).toBe(true)
    await s.card.press({ key: 'pick:0:1' })
    expect(await s.better()).toBe('Make the left one longer.')
    await s.card.press({ key: 'pick:0:0' })
    await s.card.press({ key: 'use' })
    expect(t.box.text).toBe('Make the left one longer.\nAbout 3 seconds more.')
  })

  test('an unclear draft says so; Close changes nothing', async ($, on) => {
    const t = setup(on)
    t.reply.model = UNCLEAR
    await start($)
    const s = await open($)
    t.box.text = 'delete the other look'
    await s.press()
    expect(await s.says('Unclear', 'Which look?')).toBe(true)
    await s.card.press({ key: 'close' })
    expect(t.box.text).toBe('delete the other look')
    expect(await s.isOpen()).toBe(false)
  })

  test('a message sent or changed while the model reads gets no card', async ($, on) => {
    const t = setup(on)
    await start($)
    const s = await open($)
    for (const [later, says] of [['', 'Prompter'], ['mak the left one longr and red', 'You changed it, press again']] as const) {
      t.box.text = 'mak the left one longr'
      t.reply.during = () => void (t.box.text = later)
      await s.press()
      expect(await s.isOpen()).toBe(false)
      expect(await s.label()).toBe(says)
      expect(t.box.text).toBe(later)
      await t.w.clock.advance(5000)
    }
  })

  test('text typed after the card came is never overwritten, and sending a message removes the card', async ($, on) => {
    const t = setup(on)
    await start($)
    const s = await open($)
    t.box.text = 'mak the left one longr'
    await s.press()
    t.box.text = 'mak the left one longr and red'
    await s.card.press({ key: 'use' })
    expect(t.box.text).toBe('mak the left one longr and red')
    expect(await s.label()).toBe('You changed it, press again')
    await s.press()
    expect(await s.isOpen()).toBe(true)
    await say($, 'mak the left one longr and red')
    expect(await s.isOpen()).toBe(false)
  })

  test('a box that keeps the old draft beside the new text is filled again, at once or half a second later', async ($, on) => {
    const t = setup(on)
    await start($)
    const s = await open($)
    t.box.text = 'mak the left one longr'
    await s.press()
    t.box.keepsOld = true
    await s.card.press({ key: 'use' })
    expect(t.box.text).toBe('Make the left one longer.')
    t.box.text = 'Make the left one longer. mak the left one longr'
    await t.w.clock.advance(500)
    expect(t.box.text).toBe('Make the left one longer.')
  })

  test('the button says why there is no card, then goes back to its name', async ($, on) => {
    const t = setup(on)
    await start($)
    const s = await open($)
    for (const [draft, model, says] of [
      ['', TIDY, 'Type a message first'],
      ['/review this', TIDY, 'Only a command'],
      ['x'.repeat(6001), TIDY, 'Too long to check'],
      ['make it red', { ...CLEAR, better: 'make it red' }, 'Already clear'],
      ['make it red', 'aborted', 'Could not check it'],
      ['make it red', 'throw', 'Could not check it'],
      ['make it red', 'not json', 'Could not check it'],
      ['make it red', 'no rules', 'Could not check it'],
      ['open http://localhost:4931 agian', { ...CLEAR, better: 'Open the page again.' }, 'It lost a detail, press again'],
    ] as const) {
      t.box.text = draft
      t.reply.model = model
      t.reply.rules = model === 'no rules' ? 'broken' : RULES
      await s.press()
      expect(await s.label()).toBe(says)
      expect(t.box.text).toBe(draft)
      await t.w.clock.advance(5000)
      expect(await s.label()).toBe('Prompter')
    }
  })
})

describe('prompter: memory, corrections and rewrites', () => {
  test('a question shown once is handed to the next check as already asked, until a message is sent', async ($, on) => {
    const t = setup(on)
    await start($)
    t.reply.model = UNCLEAR
    t.box.text = 'delete the other one'
    const s = await open($)
    await s.press()
    expect(t.calls[0]!.prompt).not.toContain('<already_asked>')
    t.box.text = 'delete the other one now'
    await s.press()
    expect(t.calls[1]!.prompt).toContain('<already_asked>\n- Which look?\n</already_asked>')
    await say($, 'hello')
    t.box.text = 'delete the other one'
    await s.press()
    expect(t.calls[2]!.prompt).not.toContain('<already_asked>')
  })

  test('a text Use this put in the box is not read again after Close: the same card comes back, and one more press double-checks', async ($, on) => {
    const t = setup(on)
    await start($)
    t.box.text = 'mak the left one longr'
    const s = await open($)
    await s.press()
    await s.card.press({ key: 'use' })
    const used = t.box.text
    await s.card.press({ key: 'close' })
    expect(await s.isOpen()).toBe(false)
    await s.press()
    expect(t.calls.length).toBe(1)
    expect(await s.isOpen()).toBe(true)
    expect(await s.better()).toBe(used)
    t.reply.model = DEEP
    await s.press()
    expect(t.calls[1]).toMatchObject({ model: 'opus' })
    // Changed by the person: an ordinary check again.
    await s.card.press({ key: 'close' })
    t.box.text = `${used} and wider`
    t.reply.model = TIDY
    await s.press()
    expect(t.calls[2]).toMatchObject({ model: 'sonnet' })
  })

  test('the person says what they meant: the same draft is read again with their words, which stand on the card', async ($, on) => {
    const t = setup(on)
    await start($)
    t.box.text = 'mak the left one longr'
    const s = await open($)
    await s.press()
    await s.correct('  ')
    expect(t.calls.length).toBe(1)
    await s.correct('I mean the left button, not the look')
    expect(t.calls[1]!.prompt).toContain('<message>\nmak the left one longr\n</message>')
    expect(t.calls[1]!.prompt).toContain('<correction>\nI mean the left button, not the look\n</correction>')
    expect(await s.says('You said', 'I mean the left button, not the look')).toBe(true)
    await s.correct('and only on the settings page')
    expect(t.calls[2]!.prompt).toContain('<correction>\nI mean the left button, not the look\nand only on the settings page\n</correction>')
    expect(t.box.text).toBe('mak the left one longr')
  })

  test('the card says first what the person is taken to want; an answer without it has no such line', async ($, on) => {
    const t = setup(on)
    await start($)
    t.reply.model = { ...TIDY, goal: 'To make the paper-cut look longer, because it ends too soon.' }
    t.box.text = 'mak the left one longr'
    const s = await open($)
    await s.press()
    expect(await s.says('You want', 'To make the paper-cut look longer, because it ends too soon.')).toBe(true)
    await s.card.press({ key: 'close' })
    t.reply.model = TIDY
    t.box.text = 'mak the left one longr pls'
    await s.press()
    expect(await s.says('You want', '')).toBe(false)
  })

  test('each kind of press gets sections 1 to 3 and its own section, and no other', () => {
    const file = RULES
    expect(rulesFrom(file, 'quick')).not.toMatch(/willDo:|whys:|words:/)
    expect(rulesFrom(file, 'deep')).toContain('willDo:')
    expect(rulesFrom(file, 'deep')).not.toMatch(/whys: what each|words:/)
    expect(rulesFrom(file, 'sharpen')).toContain('whys: what each added line gets.')
    expect(rulesFrom(file, 'sharpen')).not.toMatch(/willDo:|words:/)
    expect(rulesFrom(file, 'reframe')).toContain('words: the expert terms.')
    expect(rulesFrom(file, 'reframe')).not.toMatch(/willDo:|whys:/)
    for (const depth of ['quick', 'deep', 'sharpen', 'reframe'] as const) expect(rulesFrom(file, depth)).toContain('## 1. Read it')
    expect(() => rulesFrom('---\nisClear: x\n\n## 4. The double-check\n', 'sharpen')).toThrow('no section 5')
  })

  test('Sharpen on the card: the same draft read again by the Sharpen section, each added line with what it gets', async ($, on) => {
    const t = setup(on)
    await start($)
    t.box.text = 'mak the left one longr'
    const s = await open($)
    await s.press()
    t.reply.model = { ...TIDY, better: 'Make the left one longer.\nMeasure it against the right one first.', whys: ['a measurement shows how much longer'] }
    await s.card.press({ key: 'sharpen' })
    expect(t.calls[1]).toMatchObject({ model: 'opus' })
    expect(t.calls[1]!.system).toContain('## 5. Sharpen')
    expect(t.calls[1]!.system).not.toContain('## 4.')
    expect(t.calls[1]!.prompt).toContain('<message>\nmak the left one longr\n</message>')
    expect(t.calls[1]!.prompt).toContain('The person pressed Sharpen')
    expect(t.calls[0]!.prompt).not.toContain('pressed')
    expect((await s.words())[0]).toMatch(/^Prompter · sharpened · /)
    expect(await s.says('Why', 'a measurement shows how much longer')).toBe(true)
    expect(await s.card.find({ key: 'sharpen' })).toBeUndefined()
    expect(await s.card.find({ key: 'reframe' })).toBeDefined()
    // What the person says they meant is read by the same section.
    await s.correct('the left look')
    expect(t.calls[2]!.system).toContain('## 5. Sharpen')
    await s.card.press({ key: 'use' })
    expect(t.box.text).toBe('Make the left one longer.\nMeasure it against the right one first.')
  })

  test('Reframe on the card: up to 4 expert words, each with its meaning, and a line saying they were not looked up', async ($, on) => {
    const t = setup(on)
    await start($)
    t.box.text = 'mak the left one longr'
    const s = await open($)
    await s.press()
    const words = ['aspect ratio', 'kerning', 'leading', 'gutter', 'bleed'].map(word => ({ word, means: `what ${word} is` }))
    t.reply.model = { ...TIDY, better: 'Change the aspect ratio of the left one.', words }
    await s.card.press({ key: 'reframe' })
    expect(t.calls[1]!.system).toContain('## 6. Reframe')
    expect((await s.words())[0]).toMatch(/^Prompter · reframed · /)
    expect(await s.says('Words', 'aspect ratio: what aspect ratio is')).toBe(true)
    const all = await s.words()
    expect(all.some(x => x.startsWith('gutter:'))).toBe(true)
    expect(all.some(x => x.startsWith('bleed:'))).toBe(false)
    expect(all.some(x => x.includes('not looked up'))).toBe(true)
    expect(await s.card.find({ key: 'reframe' })).toBeUndefined()
  })

  test('the questions shown are kept once each', async () => {
    expect(askedAfter(['A?'], [{ question: 'A?', choices: [] }, { question: 'B?', choices: [] }])).toEqual(['A?', 'B?'])
  })
})

describe('prompter: the card stays open until it is closed', () => {
  const SHARP = { ...TIDY, better: 'Make the left one longer.\nMeasure it first.', whys: ['shows how much'] }
  /** A card for the usual draft, ready to be worked in. */
  async function opened($: Engine, on: On, model: unknown = TIDY) {
    const t = setup(on)
    t.reply.model = model
    await start($)
    t.box.text = 'mak the left one longr'
    const s = await open($)
    await s.press()
    return { t, s }
  }

  test('Use this keeps the card, which now holds the used text; the next rewrite builds on it', async ($, on) => {
    const { t, s } = await opened($, on)
    await s.card.press({ key: 'use' })
    expect(t.box.text).toBe('Make the left one longer.')
    expect((await s.words())[0]).toBe('Prompter · put in your message box')
    expect(await s.better()).toBe('Make the left one longer.')
    expect(await s.words()).not.toContain('Assumed')
    expect(await s.card.find({ key: 'use' })).toBeUndefined()
    t.reply.model = SHARP
    await s.card.press({ key: 'sharpen' })
    expect(t.calls[1]!.prompt).toContain('<message>\nMake the left one longer.\n</message>')
    await s.card.press({ key: 'use' })
    expect(t.box.text).toBe(SHARP.better)
    // Every rewrite is on offer again for the new text.
    for (const key of ['deep', 'sharpen', 'reframe']) expect(await s.card.find({ key })).toBeDefined()
  })

  test('after Use this the answered question is gone and the open one stays, as missing and not as unclear', async ($, on) => {
    const { t, s } = await opened($, on, { ...UNCLEAR, better: 'Make the left one longer.', asks: [LONGER, SOUND] })
    await s.card.press({ key: 'pick:0:0' })
    await s.card.press({ key: 'use' })
    expect(await s.words()).not.toContain('How much longer?')
    expect(await s.says('Missing', 'Keep its sound?')).toBe(true)
    await s.card.press({ key: 'pick:0:0' })
    await s.card.press({ key: 'use' })
    expect(t.box.text).toBe('Make the left one longer.\nAbout 3 seconds more.\nKeep its sound.')
  })

  test('the card stays while it is read again, without the buttons that would act on it, and after a failed reading', async ($, on) => {
    // With a question: an answer pressed now would be lost when the new version comes.
    const { t, s } = await opened($, on, { ...TIDY, asks: [LONGER] })
    const before = await s.words()
    let keys: unknown[] = []
    t.reply.during = async () => void (keys = (await s.card.findAll({ type: 'Button' })).map(b => b.props.key ?? b.key))
    t.reply.model = 'throw'
    await s.card.press({ key: 'sharpen' })
    await t.w.clock.settle()
    expect(keys).toEqual(['close'])
    expect(await s.label()).toBe('Could not check it')
    expect(await s.words()).toEqual(before)
    await s.card.press({ key: 'use' })
    expect(t.box.text).toBe('Make the left one longer.')
  })

  test('closed during a reading it stays closed, and the button is at rest', async ($, on) => {
    const { t, s } = await opened($, on)
    t.reply.model = SHARP
    t.reply.during = () => s.card.press({ key: 'close' }) as never
    await s.card.press({ key: 'sharpen' })
    await t.w.clock.settle()
    expect(await s.isOpen()).toBe(false)
    expect(await s.label()).toBe('Prompter')
    // What comes back is the card as it was closed, with no new call.
    await s.press()
    expect(t.calls.length).toBe(2)
    expect((await s.words())[0]).not.toContain('sharpened')
  })

  test('a closed card comes back with its picked answers; a sent message or an emptied box forgets it', async ($, on) => {
    const { t, s } = await opened($, on, { ...TIDY, asks: [LONGER] })
    await s.card.press({ key: 'pick:0:0' })
    await s.card.press({ key: 'close' })
    await s.press()
    expect(await s.better()).toContain('About 3 seconds more.')
    await s.card.press({ key: 'close' })
    await say($, 'hello')
    await s.press()
    expect(t.calls.length).toBe(2)
    t.box.text = ''
    await s.press()
    expect(await s.isOpen()).toBe(false)
    t.box.text = 'mak the left one longr'
    await s.press()
    expect(t.calls.length).toBe(3)
  })

  test('the text was changed by hand: Use this leaves it alone and the card stays; a clear new text shows with no changes', async ($, on) => {
    const { t, s } = await opened($, on)
    t.box.text = 'Make it red.'
    await s.card.press({ key: 'use' })
    expect(t.box.text).toBe('Make it red.')
    expect(await s.isOpen()).toBe(true)
    t.reply.model = { ...CLEAR, better: 'Make it red.' }
    await s.press()
    expect(await s.label()).toBe('Already clear')
    expect((await s.words())[0]).toBe('Prompter · no changes')
    expect(await s.better()).toBe('Make it red.')
  })

  test('the Wrong? field is emptied by a new version and keeps its words when the reading failed', async ($, on) => {
    const { t, s } = await opened($, on)
    const key = async () => (await s.card.findAll({ type: 'Input' }))[0]!.key
    const first = await key()
    t.reply.model = 'throw'
    await s.correct('the left button')
    expect(await key()).toBe(first)
    t.reply.model = TIDY
    await s.correct('the left button')
    expect(await key()).not.toBe(first)
  })

  test('the applied card says nothing about the old draft', () => {
    const old = { draft: 'a', better: 'b', isClear: false, goal: 'g', assumed: ['x'], asks: [LONGER, SOUND], picked: { 0: 0, 1: -1 }, isDeep: true, willDo: 'w', whys: ['y'], words: [], correction: 'c', turn: 2 }
    expect(appliedCard(old, 'b\nAbout 3 seconds more.')).toEqual({ draft: 'b\nAbout 3 seconds more.', better: 'b\nAbout 3 seconds more.', isClear: true, goal: 'g', assumed: [], asks: [SOUND], picked: {}, turn: 2, isApplied: true, before: old })
  })

  test('Undo after Use this puts the old draft and its card back; a text changed since is left alone', async ($, on) => {
    const { t, s } = await opened($, on, { ...TIDY, asks: [LONGER] })
    expect(await s.card.find({ key: 'undo' })).toBeUndefined()
    await s.card.press({ key: 'pick:0:0' })
    const before = await s.words()
    await s.card.press({ key: 'use' })
    const used = t.box.text
    t.box.text = `${used} and red`
    await s.card.press({ key: 'undo' })
    expect(t.box.text).toBe(`${used} and red`)
    expect(await s.label()).toBe('You changed it, press again')
    t.box.text = used
    await s.card.press({ key: 'undo' })
    expect(t.box.text).toBe('mak the left one longr')
    expect(await s.words()).toEqual(before)
    // The late look at the box that followed Use this does not bring the used text back.
    await t.w.clock.advance(1000)
    expect(t.box.text).toBe('mak the left one longr')
    await s.card.press({ key: 'use' })
    expect(t.box.text).toBe(used)
    expect(t.calls.length).toBe(1)
  })
})

describe('prompter: what the rewrites do, and a card that fits', () => {
  const mountCard = ($: Engine, props: object) => $.ui.mount({ plugin: 'prompter', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false, ...props } } as never)
  const boxOf = async (card: Awaited<ReturnType<typeof mountCard>>, key: string) => (await card.findAll({ type: 'Box' })).find(b => (b.props.key ?? b.key) === key)

  test('each rewrite button has a tooltip: what it does, an example, when to pick it; hidden until pointed at', async ($, on) => {
    const t = setup(on)
    await start($)
    for (const surface of ['terminal', 'desktop'] as const) {
      t.box.text = 'mak the left one longr'
      const s = await open($, surface)
      await s.press()
      for (const [key, tip] of Object.entries(TIPS)) {
        const words = (await s.words()).join(' ')
        for (const text of [tip.does, tip.from, tip.to, tip.when]) expect(words).toContain(text)
        for (const text of [tip.does, `“${tip.from}” → ${tip.to}`, tip.when]) expect(text.length).toBeLessThanOrEqual(48)
        // A placed box moves nothing. The desktop app floats it only from inside a keyed box that also holds the button.
        const box = await boxOf(s.card as never, `tip:${key}`)
        const placed = surface === 'terminal' ? box : (await s.card.findAll({ type: 'Box', text: tip.does })).find(b => b.props.position === 'absolute')
        expect(placed?.props).toMatchObject({ position: 'absolute', display: 'none' })
        if (surface === 'desktop') expect(box?.text).toContain(tip.when)
      }
      await s.card.press({ key: 'close' })
      await s.row.unmount()
      await s.card.unmount()
    }
  })

  test('a button that is not on the card has no tooltip, and the rewrites wrap inside the card', async ($, on) => {
    const t = setup(on)
    await start($)
    const s = await open($)
    t.box.text = 'mak the left one longr'
    await s.press()
    expect((await boxOf(s.card as never, 'redo-buttons'))?.props).toMatchObject({ flexWrap: 'wrap', flexShrink: 1 })
    await s.card.press({ key: 'sharpen' })
    expect(await s.words()).not.toContain(TIPS.sharpen.does)
    expect(await s.words()).toContain(TIPS.reframe.does)
  })

  test('a card taller than its room folds the reasons behind a button; one that fits shows them', async ($, on) => {
    const t = setup(on)
    const whys = ['it shows which request is slow', 'it proves the change helped']
    t.reply.model = { ...DEEP, whys }
    await start($)
    t.box.text = 'mak the left one longr'
    const s = await open($, 'terminal')
    await s.press()
    await s.card.press({ key: 'deep' })
    const roomy = await mountCard($, { maxRows: 60, bodyColumns: 95 })
    expect(await roomy.find({ key: 'whys' })).toBeUndefined()
    expect((await roomy.findAll({ type: 'Text' })).map(x => x.text)).toContain(whys[0])
    await roomy.unmount()
    const tight = await mountCard($, { maxRows: 10, bodyColumns: 95 })
    const words = async () => (await tight.findAll({ type: 'Text' })).map(x => x.text)
    expect((await tight.find({ key: 'whys' }))?.props.label).toBe('Show 2 reasons')
    expect(await words()).not.toContain(whys[0])
    // The blank lines between the groups go too.
    expect(await boxOf(tight, 'gap:act')).toBeUndefined()
    await tight.press({ key: 'whys' })
    expect(await words()).toContain(whys[0])
    expect((await tight.find({ key: 'whys' }))?.props.label).toBe('Hide reasons')
  })

  test('rows are counted as a terminal wraps them', () => {
    expect(rowsOf('', 10)).toBe(1)
    expect(rowsOf('one two three', 7)).toBe(2)
    expect(rowsOf('a\nb\nc', 10)).toBe(3)
    expect(rowsOf('abcdefghijkl', 5)).toBe(3)
  })
})

describe('prompter: the model settings', () => {
  const FIRST = 'first_check_model'
  const CLOSER = 'closer_look_model'
  /** Presses Prompter, then Double-check, and gives the two calls. `steps` are requests the session made before. */
  async function pressBoth($: Engine, on: On, steps: object[] = [], settings: object = {}) {
    const t = setup(on)
    on('session.model', async () => ({ value: 'claude-opus-5-6[1m]' }) as never)
    on('settings.read', async () => ({ value: settings }) as never)
    on('turn.step', async function* ($, e) { return { turnId: e.turnId, index: e.index, answer: 'ok', toolUses: [], stopReason: 'end_turn', usage: null } as never })
    await start($)
    for (const step of steps) {
      // A stream runs only while it is read.
      for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'claude-opus-5-6', messageCount: 1, ...step } as never) as AsyncIterable<unknown>);
    }
    const s = await open($)
    t.box.text = 'mak the left one longr'
    await s.press()
    t.reply.model = DEEP
    await s.card.press({ key: 'deep' })
    return t.calls as unknown as Record<string, unknown>[]
  }

  test('a chosen model replaces the default, at the effort of that press', { options: { [FIRST]: 'opus', [CLOSER]: 'haiku' } }, async ($, on) => {
    const [first, closer] = await pressBoth($, on)
    // Room to think: the short limits fit only the quick models.
    expect(first).toMatchObject({ model: 'opus', effort: 'low', maxTokens: 16_000 })
    expect(closer).toMatchObject({ model: 'haiku', effort: 'medium' })
  })

  test('session takes the model and the effort of the last main request, not a subagent\'s', { options: { [FIRST]: 'session', [CLOSER]: 'session' } }, async ($, on) => {
    const calls = await pressBoth($, on, [{ effort: 'xhigh' }, { effort: 'low', agentId: 'a1' }], { effortLevel: 'max' })
    for (const call of calls) expect(call).toMatchObject({ model: 'claude-opus-5-6[1m]', effort: 'xhigh', maxTokens: 16_000 })
    expect(calls.length).toBe(2)
  })

  test('session before the first reply uses the effort saved for that model', { options: { [FIRST]: 'session' } }, async ($, on) => {
    const [first, closer] = await pressBoth($, on, [], { effortLevel: 'max', modelSettings: { 'claude-opus-5-6': { effortLevel: 'high' } } })
    expect(first).toMatchObject({ effort: 'high' })
    expect(closer).toMatchObject({ model: 'opus', effort: 'medium' })
  })

  test('no effort is sent when the session\'s is not one of the five levels, or not known', { options: { [FIRST]: 'session' } }, async ($, on) => {
    const [first] = await pressBoth($, on, [{ effort: 42 }])
    expect(first).toMatchObject({ model: 'claude-opus-5-6[1m]' })
    expect('effort' in first!).toBe(false)
  })

  test('a missing or unknown value is the default', async () => {
    expect(modelsFrom(undefined, 'gpt')).toEqual({ first: 'sonnet', closer: 'opus' })
  })
})
