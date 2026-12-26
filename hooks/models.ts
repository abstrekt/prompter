// Which model reads a draft: the plugin's two settings, one for the first check and one for the closer looks.

import type { ModelEffort } from 'claude-code'

import type { Depth } from './core'

const CHOICES = ['haiku', 'sonnet', 'opus', 'session'] as const
const LEVELS: readonly unknown[] = ['low', 'medium', 'high', 'xhigh', 'max'] satisfies ModelEffort[]
export type Choice = (typeof CHOICES)[number]
/** first: the check every press starts with. closer: Double-check, Sharpen and Reframe. */
export type Models = { first: Choice; closer: Choice }
export type Call = { model: string; effort?: ModelEffort; maxTokens: number; timeoutMs: number }

/** The two settings; a missing or unknown value is the default. */
export function modelsFrom(first: unknown, closer: unknown): Models {
  const known = (value: unknown, fallback: Choice) => CHOICES.find(c => c === value) ?? fallback
  return { first: known(first, 'sonnet'), closer: known(closer, 'opus') }
}

// Thinking counts toward maxTokens, so a model that thinks before it answers gets room for both.
const SHORT = { maxTokens: 3000, timeoutMs: 15_000 }
const LONG = { maxTokens: 16_000, timeoutMs: 60_000 }
// The session may run at the highest effort.
const LONGEST = { maxTokens: 16_000, timeoutMs: 120_000 }

/** The model, effort and limits of one press. `session` is asked only when the setting follows the session. */
export async function callFor(models: Models, depth: Depth, session: () => Promise<{ model: string; effort?: ModelEffort }>): Promise<Call> {
  const isFirst = depth === 'quick'
  const choice = isFirst ? models.first : models.closer
  if (choice === 'session') return { ...(await session()), ...LONGEST }
  return { model: choice, effort: isFirst ? 'low' : 'medium', ...(isFirst && choice !== 'opus' ? SHORT : LONG) }
}

/** An effort a model call takes; anything else is left out, and the model uses its own default. */
export const levelOf = (value: unknown) => (LEVELS.includes(value) ? { effort: value as ModelEffort } : {})

/** The effort saved in the person's settings for a model, for the time before the session's first request. */
export function savedEffort(settings: Readonly<Record<string, unknown>>, model: string) {
  const perModel = settings.modelSettings as Record<string, { effortLevel?: unknown } | undefined> | undefined
  return perModel?.[model.replace(/\[.*\]$/, '')]?.effortLevel ?? settings.effortLevel
}

export const followsSession = (models: Models) => models.first === 'session' || models.closer === 'session'
