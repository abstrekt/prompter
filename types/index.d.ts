/** What the button shows: at rest, a check running, or why there is no card. */
export type PromptPhase =
  | 'idle' | 'reading' | 'deeper' | 'sharpening' | 'reframing'
  | 'empty' | 'command' | 'long' | 'clear' | 'failed' | 'lost' | 'changed' | 'checked'

/** The card above the message box. */
export type PromptCard = {
  /** The draft the card was made for. */
  draft: string
  isClear: boolean
  better: string
  /** What was filled in from the conversation. */
  assumed: string[]
  asks: { question: string; choices: { label: string; line: string }[] }[]
  /** The choice picked for each question, by its place in `asks`; -1 for none. */
  picked: Record<string, number>
  isDeep?: boolean
  mode?: 'sharpen' | 'reframe'
  words?: { word: string; means: string }[]
  goal?: string
  /** What Claude would do with the draft as typed. */
  willDo?: string
  whys?: string[]
  /** What the person said they meant. */
  correction?: string
}

declare module 'claude-code' {
  interface PluginState {
    prompter: {
      promptPhase: PromptPhase
      /** The frame of the six dots drawn while a draft is read. */
      waitTick: number
      /** The effort of the session's last request, while a model setting follows the session. */
      promptEffort: 'low' | 'medium' | 'high' | 'xhigh' | 'max' | null
      /** Null while no card is open. */
      promptCard: PromptCard | null
    }
  }
}
