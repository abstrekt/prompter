<div align="center">

<img src="assets/logo.png" alt="Prompter logo: a prompt sign and a round button" width="96">

# Prompter

<h2><i>“Anthropic wrote the prompting guides.<br>Prompter makes sure you use them.”</i></h2>

No need to memorize them. With ideas from [Lauren Tan's pstack](https://github.com/cursor/plugins/tree/main/pstack).

[![A mod for Claude Code](https://img.shields.io/badge/Claude_Code-mod-d6f24a?style=flat-square&labelColor=14161a)](https://code.claude.com/docs/en/overview) [![Rules based on Anthropic's guides](https://img.shields.io/badge/rules-Anthropic's_guides-d6f24a?style=flat-square&labelColor=14161a)](#credits) [![Tested with Claude Code 2.1.358](https://img.shields.io/badge/tested_with-2.1.358-d6f24a?style=flat-square&labelColor=14161a)](#limits) [![License: MIT](https://img.shields.io/badge/license-MIT-d6f24a?style=flat-square&labelColor=14161a)](LICENSE)

[Set up](#set-up) · [Use](#use-the-button) · [Privacy and cost](#privacy-and-cost) · [How it works](#how-it-works) · [Credits](#credits)

![Poster. The draft 'checkout is sometimes charging ppl twice?? figure out why, dont change the db schema, be super careful' goes through the Prompter button and comes out as three clear lines, ending in 'Only find the cause and explain it, don't change code yet.'](assets/poster.png)

</div>

Press **Prompter** before you send. It rewrites your draft by Anthropic's guides, shows every change, and asks about the one thing Claude would otherwise guess.

![Prompter in the Claude desktop app. The draft 'checkout is sometimes charging ppl twice?? figure out why, dont change the db schema, be super careful' is in the message box. A press opens a card with the goal, the rewritten draft with 'ppl' changed to 'people' and 'be super careful' struck through, and the question 'After finding the cause, should Claude fix it?'](assets/desktop.gif)

*In the Claude desktop app, version 0.1. Since 0.2, **Close** at the top right has replaced **Keep mine**.*

![Recording of a Claude Code terminal. A draft about double charges is typed, Prompter opens a card with the rewritten text, a tooltip says what Sharpen does, the question 'Fix it too, or only explain?' is answered with 'Only find the cause', and Use this puts the new text in the message box while the card stays open.](assets/demo.gif)

*In the terminal, up to the finished message. A real run, with the typing and the wait shortened.*

## Set up

```bash
claude plugin marketplace add abstrekt/prompter
```

```bash
claude plugin install prompter@prompter-repo
```

Start a new session: **Prompter** is in the row under the message box. Tested with Claude Code 2.1.358 on macOS.

### Choose the models

`/plugin` asks for two settings when you install, and holds them afterwards. From a shell, this command sets them at install or changes them later:

```bash
claude plugin install prompter@prompter-repo --config first_check_model=sonnet --config closer_look_model=opus
```

| Setting | Used by | Default |
|---|---|---|
| `first_check_model` | The check behind every press of **Prompter** | `sonnet` |
| `closer_look_model` | **Double-check**, **Sharpen** and **Reframe** | `opus` |

Each takes `haiku`, `sonnet`, `opus` or `session`. `session` follows the model and effort of your current session; after you change the effort, it counts from Claude's next reply. A high effort is slower: with Opus at `max`, one first check took 30 seconds and one Sharpen 90.

### Update or remove

Update, then restart Claude Code:

```bash
claude plugin update prompter@prompter-repo
```

Uninstall:

```bash
claude plugin uninstall prompter@prompter-repo
```

## Use the button

Click **Prompter**, or press `ctrl+x` then `i` in the terminal. **Use this** puts the new text in the message box, and nothing is sent until you send it.

The card stays open, so you can keep going: press **Sharpen** or **Reframe** on the new text, answer another question, or press **Undo** to get your draft back. **Close** hides the card and leaves the message box alone. Press **Prompter** again on the same text and the card comes back, with no new check.

To use the card from the keyboard, press `ctrl+x` then `Tab`, move with `Tab` and choose with `Enter`.

### The card

![The Prompter card in Claude Code: the goal, the rewritten draft with new words in green and dropped words struck through, two questions with answers to click, the first one picked, Close at the top right, and the buttons.](assets/card.png)

A line appears only when it has something to say.

| Line | Meaning |
|---|---|
| `You want` | What Prompter understood your goal to be |
| `You said` | Your own correction, when you gave one |
| `Better` | The new version. Green is new, struck through is dropped, underlined has moved. Yellow is worth a check: a wish that is gone, a name, number, link or file you never typed, or a "don't" or "only" that changed place. The label is `Message` when nothing changed |
| `As typed` | What Claude would probably do with your message unchanged (after a double-check) |
| `Words` | Expert terms for what you described (after Reframe) |
| `Why` | The reason for each change (after a double-check or Sharpen) |
| `Assumed` | What Prompter filled in from the conversation, such as what "it" refers to |
| `Missing`, `Unclear` | One question at a time, with answers to click |

### The other controls

Point at **Double-check**, **Sharpen** or **Reframe**, or reach it with `Tab`, and a tooltip says what it does, with a small example and when to pick it.

![The pointer rests on Sharpen in the Prompter card, and a tooltip says: Adds what an expert would ask for. 'make it faster' becomes 'measure before and after'. Good when the task is clear but short on detail.](assets/tooltip.png)

| Control | What it does |
|---|---|
| **Use this** | Puts the new version in the message box. The card stays open and works on that text from then on |
| **Undo** | Takes the place of **Use this** once it is pressed, and puts back the draft from before it. One step |
| **Close** | Hides the card. The message box stays as it is |
| **Wrong?** | Type what you really meant and press **Rewrite**, or Enter in the terminal. The message is read again with your correction |
| **Double-check** | A closer look, with the reason for each change and what Claude would do with your message as typed |
| **Sharpen** | Asks for a deeper version of the same task: what a professional would add, in at most four lines |
| **Reframe** | Replaces plain descriptions with the words an expert would use |

Double-check, Sharpen and Reframe use a stronger model by default and read more of the conversation. Pressing **Prompter** again on the same text while the card is open also runs a double-check.

In a terminal too small for the whole card, the reasons wait behind a button, such as **Show 3 reasons**.

For a few kinds of message, such as a calculation or a strict word limit, Prompter adds one or two fixed lines that Anthropic's guide recommends. They show in green like every other addition.

If your message is already fine, the button says "Already clear" and nothing opens.

## Use the skill

The plugin also ships a skill that writes and reviews prompts:

```text
/prompter:prompter also we need to redesign the settings page, better ux
```

```text
What's missing in this prompt? "Move our tests to Vitest"
```

```text
Write me a prompt for a session that cleans up our error messages
```

It returns the prompt and does not run it. The first time, Claude Code may ask to read the plugin's `rules.md`, which holds the method.

## Privacy and cost

- **The button does nothing until you press it,** and Prompter never sends a message for you. The skill runs when you ask for help with a prompt.
- **Each check is one call to a Claude model** through your own Claude Code account, and counts toward your usage. So is a correction under **Wrong?**. By default the first check uses Sonnet, and Double-check, Sharpen and Reframe use Opus and cost more. [Choose the models](#choose-the-models) to change that.
- **What the model gets:** your draft and up to the last 6 messages of the conversation. Double-check, Sharpen and Reframe get up to 20 messages and the start of your project's `CLAUDE.md`. When a word in your draft is one letter away from a word used often earlier in the conversation, that word is sent too, so "cad" can become "card". That search runs on your machine.
- **No other service is contacted,** and Prompter writes no files.

## Limits

- It has not been benchmarked, so there is no measured claim that Claude's results improve.
- It can misread you. Read the card before you press **Use this**.
- Links, paths, numbers and code must survive word for word. If one is lost, there is no card and the button says so.
- The terms from **Reframe** come from the model's memory and are not looked up.
- A message over 6,000 characters is not checked.
- Tested from start to finish in the terminal. The card was also tried in the desktop app, less thoroughly. VS Code and the mobile apps are untested.

## How it works

![How Prompter works. It reads your draft, the last messages, rules.md with the prompting method, and your CLAUDE.md only for a closer look. One call to a Claude model rewrites the draft, then links, paths, numbers and code are checked. If one is lost there is no card, and it says so. Otherwise the card shows your goal, the clearer message, what was changed and a question if needed. Close leaves your draft as it was. Use this puts the new text in the box, and you press send.](assets/how-it-works.png)

The method is one readable file, [`rules.md`](skills/prompter/rules.md), used by both the button and the skill. To change how Prompter behaves, edit it in your own copy of this repository, and keep its headings and field names, which the button relies on. The button is in [`hooks/`](hooks). To run the tests, which call no model, from a copy of this repository:

```bash
claude plugin test .
```

## Credits

- **[Anthropic](https://www.anthropic.com)**, whose public guides the rules are based on: [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices), [Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices), and the guides for [Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6), [Sonnet 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6) and [Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2).
- **[pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan** (MIT). `Sharpen`, `Reframe` and the `You want` line are adapted from its skills `sharpen`, `reframe` and `in-your-own-words`. Its licence is in [`LICENSE-pstack`](LICENSE-pstack).
- **Research:** [Ambig-SWE](https://arxiv.org/abs/2502.13069) and [Asking What Matters](https://arxiv.org/abs/2604.14624), on when a coding assistant should ask a question.

[`sources.md`](skills/prompter/sources.md) lists what was taken from each.

## License

[MIT](LICENSE) © Samiran Konwar
