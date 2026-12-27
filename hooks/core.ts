// Prompter without the engine: what the model is asked, how its answer is read, and what the card says about it.
// The rules are in skills/prompter/rules.md, one source for the skill and the button.

import type { PromptCard } from '../types'

export type Row = { role: 'user' | 'assistant'; text: string }
/** A question about something missing or unclear. Each choice carries the line it adds to the message. */
export type Ask = { question: string; choices: { label: string; line: string }[] }
/** What a press asks for: the quick check, the deeper one a second press asks for, or one of the card's two rewrites the person presses on purpose (a deeper task; the expert words). */
export type Depth = 'quick' | 'deep' | 'sharpen' | 'reframe'
/** An expert term for something the message describes in plain words. */
export type Term = { word: string; means: string }
/** willDo and whys come only from the double-check: what Claude would do with the draft as typed, and why each change helps. */
export type Reading = { isClear: boolean; better: string; assumed: string[]; asks: Ask[]; goal?: string; willDo?: string; whys?: string[]; words?: Term[] }

/** Where the rules are, under the plugin's folder. */
export const RULES_FILE = 'skills/prompter/rules.md'

// Sections 1 to 3 go with every press. Each other kind of press adds its own section and no other: a longer
// prompt makes the quick check ask more, and the double-check must not add what only Sharpen may.
const OWN_PART: Record<Depth, number | undefined> = { quick: undefined, deep: 4, sharpen: 5, reframe: 6 }
const partAt = (rules: string, n: number) => rules.search(new RegExp(`^## ${n}\\. `, 'm'))

/** The model's instructions: rules.md below its line, sections 1 to 3 and the section of this kind of press. */
export function rulesFrom(file: string, depth: Depth = 'quick'): string {
  const rules = file.split(/^---$/m).slice(1).join('---').trim()
  if (!rules.includes('isClear:')) throw new Error(`${RULES_FILE} has no rules below a line of ---`)
  const first = partAt(rules, 4)
  const base = first < 0 ? rules : rules.slice(0, first).trim()
  const own = OWN_PART[depth]
  if (own === undefined) return base
  const from = partAt(rules, own)
  if (from < 0) {
    throw new Error(`${RULES_FILE} has no section ${own}`)
  }
  const rest = rules.slice(from)
  const next = rest.slice(1).search(/^## \d+\. /m)
  return `${base}\n\n${(next < 0 ? rest : rest.slice(0, next + 1)).trim()}`
}

const object = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const listOf = (items: object) => ({ type: 'array', items })
const text = { type: 'string' }
const READ = { points: listOf(object({ word: text, means: text })), otherReading: text, goal: text }
const WRITTEN = { isClear: { type: 'boolean' }, better: text, assumed: listOf(text), asks: listOf(object({ question: text, choices: listOf(object({ label: text, line: text })) })) }
// The order is the order the model writes in: what it reads comes before what it writes.
export const SHAPE = object({ ...READ, ...WRITTEN })
export const SHAPE_DEEP = object({ ...READ, willDo: text, ...WRITTEN, whys: listOf(text) })
export const SHAPE_SHARPEN = object({ ...READ, ...WRITTEN, whys: listOf(text) })
export const SHAPE_REFRAME = object({ ...READ, words: listOf(object({ word: text, means: text })), ...WRITTEN })

/** How much of the conversation each look gets: rows, and letters kept of each. */
export const REACH: Record<Depth, { rows: number; user: number; assistant: number }> = {
  quick: { rows: 6, user: 1200, assistant: 2500 },
  deep: { rows: 20, user: 3000, assistant: 6000 },
  sharpen: { rows: 20, user: 3000, assistant: 6000 },
  reframe: { rows: 20, user: 3000, assistant: 6000 },
}
// The project's own rules, for the double-check: enough for the rules that change a message, not the whole file.
const RULES_SEEN = 8000

const cut = (t: string, n: number) => (t.length <= n ? t : `[…]${t.slice(-n)}`)

/** What a request can carry besides the message: questions already shown for it and the person's own correction of the last version, words that may be slips. */
export type More = { asked?: readonly string[]; correction?: string; near?: readonly Near[] }

const ASKED_KEPT = 12

/** The questions shown so far for one message, the newest last, with those of a new card added. */
export function askedAfter(before: readonly string[], asks: readonly Ask[]): string[] {
  return [...new Set([...before, ...asks.map(a => a.question)])].slice(-ASKED_KEPT)
}

export function askText(rows: readonly Row[], message: string, command = '', depth: Depth = 'quick', projectRules = '', more: More = {}): string {
  const reach = REACH[depth]
  const talk = rows.slice(-reach.rows).map(r => `<${r.role}>\n${cut(r.text, reach[r.role])}\n</${r.role}>`).join('\n')
  const project = projectRules.trim() && `<project_rules>\n${projectRules.trim().slice(0, RULES_SEEN)}\n</project_rules>\n\n`
  const goes = command && `<command>\n${command.trim()}\n</command>\nThe message below is typed after this command and handed to it. The command stays in front by itself: leave it out of better, and ask nothing about it.\n\n`
  const asked = more.asked?.length ? `\n\n<already_asked>\n${more.asked.map(q => `- ${q}`).join('\n')}\n</already_asked>` : ''
  const correction = more.correction?.trim() ? `\n\n<correction>\n${more.correction.trim()}\n</correction>` : ''
  const near = more.near?.length ? `\n\n<near_words>\n${more.near.map(n => `- "${n.word}": the conversation says "${n.near}" ${n.times} times`).join('\n')}\n</near_words>` : ''
  const pressed = depth === 'deep' ? '\n\nThe person asked for the double-check: fill willDo, and whys for each change, by section 4.' : depth === 'sharpen' ? '\n\nThe person pressed Sharpen: write better by section 5.' : depth === 'reframe' ? '\n\nThe person pressed Reframe: give words and write better by section 6.' : ''
  return `${project}<conversation_end>\n${talk || '(nothing yet)'}\n</conversation_end>\n\n${goes}<message>\n${message}\n</message>${near}${asked}${correction}${pressed}\n\nReply with the JSON object only.`
}

// What the app writes into the talk by itself: reminders, notes on background work, and the records of commands such as /reload-plugins.
const APP_NOTES = /<(system-reminder|task-notification|local-command-caveat|local-command-stdout|command-message)>[\s\S]*?<\/\1>/g
const RAN_COMMAND = /<command-name>([\s\S]*?)<\/command-name>\s*(?:<command-args>([\s\S]*?)<\/command-args>)?/g
/** A row as the person sees it. A command with nothing typed after it says nothing about the work, so it goes too. */
const seenText = (text: string) =>
  text.replace(APP_NOTES, '').replace(RAN_COMMAND, (_, name: string, args?: string) => (args?.trim() ? `${name.trim()} ${args.trim()}` : '')).trim()

/** The talk so far without what the app adds to it, so that the few rows a look gets are the person's and Claude's. */
export function talkOf(rows: readonly { role: string; text: string }[], depth: Depth = 'quick'): Row[] {
  return rows
    .map(r => ({ role: r.role as Row['role'], text: seenText(r.text) }))
    .filter(r => r.text !== '')
    .slice(-REACH[depth].rows)
}

const LONGEST = 6000

// A command's name, and up to three words with a colon after it, which set something ("/worker sonnet high: ").
const COMMAND = /^\s*\/[\w:-]+(?:\s+(?:(?:[\w.-]+[ \t]+){0,2}[\w.-]+:\s+)?|$)/

/** A draft in two: the command it starts with, which stays as typed, and the words to improve. A path at the start ("/tmp/x.log has an error") is no command. */
export function splitCommand(draft: string): { command: string; message: string } {
  const command = COMMAND.exec(draft)?.[0] ?? ''
  return { command, message: draft.slice(command.length) }
}

// Fewer words than this after a command are its settings ("/model opus", "/autocompact auto all").
const FEWEST = 3

/** Why a draft can't be checked, or undefined when it can. */
export function whyNot(draft: string): 'empty' | 'command' | 'long' | undefined {
  const t = draft.trim()
  if (t === '') return 'empty'
  if (t.startsWith('!') || (splitCommand(t).command && t.split(/\s+/).length <= FEWEST)) return 'command'
  return t.length > LONGEST ? 'long' : undefined
}

// A card has room for this many expert terms.
const WORDS_SHOWN = 4

/** The model's answer, the command back in front of the better message; undefined when it is not one that can be used. */
export function parseReading(answer: string, message: string, command = ''): Reading | undefined {
  let raw: unknown
  try {
    raw = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1))
  } catch {
    return undefined
  }
  const r = raw as Record<string, unknown>
  if (typeof r !== 'object' || r === null || typeof r.isClear !== 'boolean') return undefined
  const word = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
  const asks = list(r.asks).slice(0, 2).flatMap(a => {
    const { question, choices } = (a ?? {}) as Record<string, unknown>
    const good = list(choices).map(c => ({ label: word((c as Record<string, unknown>)?.label), line: word((c as Record<string, unknown>)?.line) }))
      .filter((c, i, all) => c.label && c.line && all.findIndex(x => x.label === c.label) === i).slice(0, 3)
    return word(question) && good.length >= 2 ? [{ question: word(question), choices: good }] : []
  })
  const said = word(r.better)
  const better = (command && said.startsWith(command.trim()) ? said.slice(command.trim().length).trim() : said) || message.trim()
  const whys = list(r.whys).map(word).filter(Boolean).slice(0, 5)
  const words = list(r.words).map(w => ({ word: word((w as Record<string, unknown>)?.word), means: word((w as Record<string, unknown>)?.means) })).filter(w => w.word && w.means).slice(0, WORDS_SHOWN)
  return {
    isClear: r.isClear || asks.length === 0, better: command.trimStart() + better, assumed: list(r.assumed).map(word).filter(Boolean), asks,
    ...(word(r.goal) && { goal: word(r.goal) }), ...(word(r.willDo) && { willDo: word(r.willDo) }), ...(whys.length > 0 && { whys }), ...(words.length > 0 && { words }),
  }
}

type Picked = Readonly<Record<string, number>>
const choiceOf = (asks: readonly Ask[], picked: Picked, i: number) => asks[i]?.choices[picked[i] ?? -1]

/** The better message with the lines of the choices picked, by the ask they answer. */
export function messageOf(r: Pick<Reading, 'better' | 'asks'>, picked: Picked): string {
  return [r.better, ...r.asks.flatMap((_, i) => choiceOf(r.asks, picked, i)?.line ?? [])].join('\n')
}

/** The card once its text is in the box: that text is the draft now, so what was said about the old draft goes and the questions still open stay. `before` is the card Undo puts back, one step only. */
export function appliedCard(card: PromptCard, text: string): PromptCard {
  const { before: _, ...before } = card
  return {
    draft: text,
    better: text,
    // The first question is the unclear one: once it is answered, the next is only missing.
    isClear: card.isClear || choiceOf(card.asks, card.picked, 0) !== undefined,
    ...(card.goal && { goal: card.goal }),
    assumed: [],
    asks: card.asks.filter((_, i) => !choiceOf(card.asks, card.picked, i)),
    picked: {},
    turn: card.turn ?? 0,
    isApplied: true,
    before,
  }
}

/** How many rows a terminal needs for a text in so many columns: lines wrap between words, and a word wider than the line is cut. */
export function rowsOf(text: string, columns: number): number {
  const width = Math.max(1, columns)
  return text.split('\n').reduce((rows, line) => {
    let used = 0
    let lines = 1
    for (const word of line.split(' ')) {
      if (used > 0 && used + 1 + word.length <= width) used += 1 + word.length
      else {
        if (used > 0) lines++
        lines += Math.max(0, Math.ceil(word.length / width) - 1)
        used = word.length > width ? word.length % width || width : word.length
      }
    }
    return rows + lines
  }, 0)
}

/** One question at a time: those answered so far, and the first one still open. */
export function asksShown(asks: readonly Ask[], picked: Picked): readonly Ask[] {
  const open = asks.findIndex((_, i) => !choiceOf(asks, picked, i))
  return open < 0 ? asks : asks.slice(0, open + 1)
}

/** Whether the box holds the old draft and the new text side by side, in either order, and nothing else. */
export function holdsBoth(box: string, draft: string, text: string): boolean {
  const [b, d, t] = [box, draft, text].map(s => s.replace(/\s+/g, '')) as [string, string, string]
  return b !== t && (b === d + t || b === t + d)
}

// --- What must survive word for word: links, paths, file names, code, numbers and the box's own markers.

const FENCE = /```[\s\S]*?```|`[^`\n]+`/g
const MARKER = /\[[^\]\n]*#\d+[^\]\n]*\]/g
const PLACE = /https?:\/\/\S+|[~/][\w./-]{3,}|[\w-]+\.(?:tsx?|jsx?|mjs|py|md|json|css|html|sh|ya?ml|toml|txt|csv|sql|png|jpe?g|svg|pdf|mp4|go|rs|java|rb|php|env|lock)\b/g
// A number that stands alone. One glued to letters is a word ("0pus", "10mins", "v2") and is looked at as one.
const NUMBER = /(?<![\p{L}\p{N}])\d+(?:[.:]\d+)*(?![\p{L}\p{N}])/gu
const MIXED = /(?<![\p{L}\p{N}])(?=[\p{L}\d]*\p{L})[\p{L}\d]*\d[\p{L}\d]*/gu
// A digit typed for a word: "the left 1", "2 the page", "4 me".
const DIGIT_WORDS: Record<string, RegExp> = { 1: /\b(one|a)\b/i, 2: /\b(two|to|too)\b/i, 3: /\bthree\b/i, 4: /\b(four|for)\b/i, 8: /\b(eight|ate)\b/i }
// A digit typed for the letter beside it: "0pus", "l1st".
const DIGIT_LETTERS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 5: 's' }

function exactParts(s: string): Record<'code' | 'fixed' | 'numbers' | 'mixed', string[]> {
  const places = (s.match(PLACE) ?? []).map(x => x.replace(/[.,;:!?)]+$/, ''))
  const rest = s.replace(MARKER, ' ').replace(PLACE, ' ')
  return { code: s.match(FENCE) ?? [], fixed: [...(s.match(MARKER) ?? []), ...places], numbers: rest.match(NUMBER) ?? [], mixed: rest.match(MIXED) ?? [] }
}

/** The parts of the message that must stay as typed and are not in the better text. */
export function lostParts(message: string, better: string): string[] {
  const from = exactParts(message)
  const to = exactParts(better)
  const low = better.toLowerCase()
  const places = to.fixed.map(x => x.toLowerCase())
  const hasMixed = (x: string) => {
    const w = x.toLowerCase()
    return low.includes(w) || low.includes(w.replace(/[0135]/g, d => DIGIT_LETTERS[d]!)) || (w.match(/\d+/g) ?? []).every(d => to.numbers.includes(d))
  }
  return [
    ...from.code.filter(x => !better.includes(x)),
    ...from.fixed.filter(x => !places.includes(x.toLowerCase())),
    ...from.numbers.filter(x => !to.numbers.includes(x) && !DIGIT_WORDS[x]?.test(better)),
    ...from.mixed.filter(x => !hasMixed(x)),
  ]
}

// --- What changed, word by word.

/** A run of words: in both texts, only in the better one, only in the message, or in both at another place. */
export type Piece = { text: string; kind: 'same' | 'new' | 'gone' | 'moved' }

const bare = (w: string) => w.toLowerCase().replace(/['’`]/g, '').replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')
const isSame = (x: string, y: string) => x === y || (bare(x) !== '' && bare(x) === bare(y))

// Words that forbid or limit. Losing one can turn a message round.
const LIMITS = /^(dont|not|no|never|without|only|except|unless|until|till|avoid|cant|cannot|wont|shouldnt|mustnt|isnt|arent|doesnt|didnt|wouldnt|couldnt|nothing|none|neither|nor|mat|nahi|bina)$/
const isLimit = (w: string) => LIMITS.test(bare(w))

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]!
}

/** Whether one word is the other with a typo put right. Short words and limits never are: "now" is not "not". */
function isTypoOf(x: string, y: string): boolean {
  const [a, b] = [bare(x), bare(y)]
  if (isLimit(a) || isLimit(b) || Math.min(a.length, b.length) < 3 || Math.max(a.length, b.length) < 4) return false
  return distance(a, b) <= (Math.max(a.length, b.length) >= 6 ? 2 : 1)
}

// Everyday words: one of these is never taken for a slip, and never offered in place of one.
const EVERYDAY = new Set(
  ('a an and any are as at be been but by can did do does for from get go got had has have he her here him his how i if in into is it its just let like ' +
    'made make may me more most my new no not now of off ok on one only or our out over own put run same say see set she so some than that the their them ' +
    'then there these they this those to too two up us use was way we well were what when where which who why will with would yes you your').split(' '),
)
const WORD = /[\p{L}][\p{L}'’]*/gu
// Code, paths and file names are not talk ("mod/plugin" is): the "md" of README.md is no word the person used.
const NOT_TALK = /```[\s\S]*?```|`[^`\n]*`|\S*[\\@_]\S*|\S*\/\S*\/\S*|(?<!\S)[~.]?\/\S*|\S*\.\w\S*/g
const wordsIn = (text: string) => (text.replace(NOT_TALK, ' ').toLowerCase().match(WORD) ?? []).map(w => w.replace(/['’]s?$/, '')).filter(w => w.length > 1)
/** The same word with another ending: "test" and "tests" are no slip of each other. */
const sameStem = (a: string, b: string) => {
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  return long.startsWith(short) && /^(s|d|r|e|y|n)$/.test(long.slice(short.length))
}
const NEAR_SEEN = 3
const NEAR_TIMES = 8
const NEAR_KEPT = 3

export type Near = { word: string; near: string; times: number }

/**
 * Words of the draft that the talk hardly holds, each beside a word the talk uses often that is one letter away: "md" where the
 * talk says "mod". Read from the whole talk, because the few rows a look gets may not hold the word.
 */
export function nearWords(rows: readonly { role: string; text: string }[], message: string): Near[] {
  const times = new Map<string, number>()
  for (const r of rows) for (const w of wordsIn(seenText(r.text))) times.set(w, (times.get(w) ?? 0) + 1)
  return [...new Set(wordsIn(message))]
    .filter(w => !EVERYDAY.has(w) && !isLimit(w))
    .flatMap(word => {
      const own = times.get(word) ?? 0
      // A longer word the talk already used is a word of its own.
      if (own > 0 && word.length > 3) return []
      const best = [...times]
        .filter(([w, n]) => n >= NEAR_SEEN && n >= own * NEAR_TIMES && w[0] === word[0] && !EVERYDAY.has(w) && !isLimit(w) && !sameStem(w, word))
        .filter(([w]) => Math.abs(w.length - word.length) <= 1 && distance(w, word) === 1)
        .sort((a, b) => b[1] - a[1])[0]
      return best ? [{ word, near: best[0], times: best[1] }] : []
    })
    .slice(0, NEAR_KEPT)
}

const wordsOf = (s: string) => s.split(/\s+/).filter(Boolean)

/** Both texts in one line: the better one, with the words it dropped standing where they were. A typo put right shows only its new form. */
export function changesIn(message: string, better: string): Piece[] {
  const a = wordsOf(message).filter(w => bare(w) !== '')
  const b = better.split(/(\s+)/).filter(p => p !== '')
  const words = b.filter(p => p.trim() !== '')
  // Longest run of words in common, in order.
  const len = Array.from({ length: a.length + 1 }, () => new Array<number>(words.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = words.length - 1; j >= 0; j--)
      len[i]![j] = isSame(a[i]!, words[j]!) ? len[i + 1]![j + 1]! + 1 : Math.max(len[i + 1]![j]!, len[i]![j + 1]!)
  const kept = new Set<number>()
  // The dropped words, by the word of the better text they stood before.
  const gone = new Map<number, string[]>()
  let [i, j, gapStart] = [0, 0, 0]
  const close = (end: number, dropped: string[]) => {
    const fresh = words.slice(gapStart, end)
    const left = dropped.filter(w => {
      const at = fresh.findIndex(f => isTypoOf(w, f))
      if (at >= 0) fresh.splice(at, 1)
      return at < 0
    })
    if (left.length > 0) gone.set(gapStart, left)
  }
  let dropped: string[] = []
  while (i < a.length || j < words.length) {
    if (i < a.length && j < words.length && isSame(a[i]!, words[j]!)) {
      close(j, dropped)
      dropped = []
      kept.add(j)
      i++
      gapStart = ++j
    } else if (j >= words.length || (i < a.length && len[i + 1]![j]! >= len[i]![j + 1]!)) dropped.push(a[i++]!)
    else j++
  }
  close(words.length, dropped)
  // A word that left one place and stands at another was moved, not dropped: struck through, a moved "[Image #1]"
  // would read as "remove the picture". A small word that moved says nothing and shows as unchanged.
  const moved = new Set<number>()
  for (const [at, list] of gone) {
    const left = list.filter(w => {
      const to = words.findIndex((x, k) => !kept.has(k) && !moved.has(k) && isSame(w, x))
      if (to < 0) return true
      if (SMALL.has(bare(w)) && !isLimit(w)) kept.add(to)
      else moved.add(to)
      return false
    })
    if (left.length > 0) gone.set(at, left)
    else gone.delete(at)
  }
  const out: Piece[] = []
  const add = (text: string, kind: Piece['kind']) => {
    const last = out.at(-1)
    if (last && last.kind === kind) last.text += text
    else out.push({ text, kind })
  }
  let n = 0
  for (const part of b) {
    if (part.trim() === '') {
      const last = out.at(-1)
      if (last) last.text += part
      continue
    }
    if (gone.has(n)) add(`${gone.get(n)!.join(' ')} `, 'gone')
    add(part, kept.has(n) ? 'same' : moved.has(n) ? 'moved' : 'new')
    n++
  }
  if (gone.has(words.length)) add(` ${gone.get(words.length)!.join(' ')}`, 'gone')
  return out
}

/** How many places differ: a run of new, dropped and moved words side by side is one. */
export function changeCount(pieces: readonly Piece[]): number {
  return pieces.filter((p, i) => p.kind !== 'same' && (i === 0 || pieces[i - 1]!.kind === 'same')).length
}

/** The words that forbid or limit and now stand at another place: the one move that can turn a message round. */
export function movedLimits(pieces: readonly Piece[]): string[] {
  return pieces.filter(p => p.kind === 'moved').flatMap(p => wordsOf(p.text).filter(isLimit))
}

// Words that carry no wish of their own.
const SMALL = new Set('a an the and or but so to of in on at for from with by as is are was be been it its this that these those then than also too just please pls thx thanks thank ok okay hey hi bro man like kind sort stuff thing things you u can could would will i im we my me our us do does make get go here there now very really hard think be thorough important'.split(' '))

/** The wishes and limits of the message that are nowhere in the better text, each in the person's words. */
export function leftOut(message: string, better: string): string[] {
  const have = wordsOf(better)
  const isThere = (w: string) => have.some(h => isSame(w, h) || isTypoOf(w, h))
  const count = (s: string) => wordsOf(s.replace(/\b(do|did|does|can|could|should|would|must|is|are|will) not\b/gi, 'not')).filter(isLimit).length
  const hasFewerLimits = count(better) < count(message)
  const out: string[] = []
  // A wish or a limit ends at a comma, a full stop, a line end or a joining word.
  for (const part of message.split(/[,;\n]+|[.!?]+(?=\s|$)|\s(?=(?:but|and|then)\s)/i)) {
    const words = wordsOf(part)
    const said = words.filter(w => bare(w) !== '' && !SMALL.has(bare(w)) && !isLimit(w))
    const missing = said.filter(w => !isThere(w))
    const isWishGone = said.length > 0 && missing.length === said.length
    const isLimitGone = hasFewerLimits && words.some(isLimit)
    if (isWishGone || isLimitGone) out.push(part.trim().replace(/^(but|and|then)\s+/i, ''))
  }
  return out
}

/** The changes with the ones that can alter the meaning marked: a wish or limit that is gone, a name or number nobody typed, a limit that moved. */
export function withRisks(pieces: readonly Piece[], message: string, better: string, assumed: readonly string[] = []): (Piece & { isRisk?: true })[] {
  const left = new Set(leftOut(message, better).flatMap(wordsOf).filter(w => isLimit(w) || !SMALL.has(bare(w))).map(bare))
  const facts = addedFacts(message, better, assumed).sort((a, b) => b.length - a.length).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const fact = facts.length > 0 ? new RegExp(`(?<![\\p{L}\\p{N}])(${facts.join('|')})(?![\\p{L}\\p{N}])`, 'u') : undefined
  return pieces.flatMap((p): (Piece & { isRisk?: true })[] => {
    // Only the name itself is marked, not the whole new sentence around it.
    if (p.kind === 'new' && fact) return p.text.split(fact).map((text, i) => ({ text, kind: p.kind, ...(i % 2 === 1 && { isRisk: true as const }) })).filter(x => x.text !== '')
    const isRisk = p.kind === 'gone' ? wordsOf(p.text).some(w => left.has(bare(w))) : movedLimits([p]).length > 0
    return [isRisk ? { ...p, isRisk } : p]
  })
}

/** Names, numbers, links and files in the better text that the person never typed and that what was filled in does not explain. */
export function addedFacts(message: string, better: string, assumed: readonly string[] = []): string[] {
  const from = [message, ...assumed].join('\n').toLowerCase()
  const { code, fixed, numbers, mixed } = exactParts(better)
  const names = [...better.replace(PLACE, ' ').matchAll(/(?<=[\p{L}\p{N},)] )\p{Lu}[\p{L}\p{N}]+/gu)].map(m => m[0])
  const typed = wordsOf(message)
  const isTyped = (x: string) => from.includes(x.toLowerCase()) || typed.some(w => isTypoOf(w, x))
  const digits = new Set(exactParts(message).numbers)
  return [...new Set([...code, ...fixed, ...names, ...mixed].filter(x => !isTyped(x)).concat(numbers.filter(x => !digits.has(x) && !from.includes(x))))].slice(0, 6)
}

/** What a rewrite button's tooltip says: what it does, one small example, and when to pick it. Each line at most 48 characters, one line in the desktop app's tooltip. */
export const TIPS = {
  deep: { does: 'Shows what Claude would do with your text.', from: 'fix the login', to: 'it would guess which bug', when: 'Good before a big task.' },
  sharpen: { does: 'Adds what an expert would ask for.', from: 'make it faster', to: 'measure before and after', when: 'Good when the task is clear but short on detail.' },
  reframe: { does: "Swaps your description for the expert's term.", from: 'the page jumps while it loads', to: 'layout shift', when: "Good when you don't know what it's called." },
} as const
