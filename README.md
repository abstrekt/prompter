<div align="center">

<img src="assets/logo.png" alt="Prompter logo: a prompt sign and a round button" width="96">

# Prompter

**Anthropic wrote the prompting guides. Prompter turns them into a button, so you don't have to remember them.**

[![A mod for Claude Code](https://img.shields.io/badge/Claude_Code-mod-d6f24a?style=flat-square&labelColor=14161a)](https://code.claude.com/docs/en/overview)
[![Rules based on Anthropic's guides](https://img.shields.io/badge/rules-Anthropic's_guides-d6f24a?style=flat-square&labelColor=14161a)](#credits)
[![Tested with Claude Code 2.1.358](https://img.shields.io/badge/tested_with-2.1.358-d6f24a?style=flat-square&labelColor=14161a)](#limits)
[![License: MIT](https://img.shields.io/badge/license-MIT-d6f24a?style=flat-square&labelColor=14161a)](LICENSE)

[Set up](#set-up) · [Use](#use-the-button) · [Privacy and cost](#privacy-and-cost) · [How it works](#how-it-works) · [Credits](#credits)

<img src="assets/poster.png" alt="Poster. A rough message, 'the login page is realy slow, can you fix it but dont touch the css, be VERY thorough', goes through the Prompter button and comes out as three clear lines.">

</div>

Prompter is a mod for Claude Code: a plugin that adds something to its interface. It puts a button beside the message box. Type a message the way you always do and press it. A card shows a clearer version, what changed, and a question if something important is missing. You decide what to use, and you send it yourself.

| You type | You send, after one click on an answer |
|---|---|
| the login page is realy slow, can you fix it but dont touch the css, be VERY thorough | The login page is really slow, can you fix it?<br>Don't touch the CSS.<br>It's slow both to load and to sign in. |

The typos are fixed and the limit has its own line. "Be VERY thorough" is gone, because Anthropic's guide advises less of that wording for recent models. The last line is the answer to Prompter's question, picked with a click.

## Set up

**You need** [Claude Code](https://code.claude.com/docs/en/overview), signed in. Prompter was tested with version 2.1.358, in the terminal on macOS.

Add the repository and install the plugin, in a terminal:

```bash
claude plugin marketplace add abstrekt/prompter
```

```bash
claude plugin install prompter@prompter-repo
```

Start a new Claude Code session. **Prompter** now stands in the row under the message box.

To update it, run this and restart Claude Code:

```bash
claude plugin update prompter@prompter-repo
```

To remove it:

```bash
claude plugin uninstall prompter@prompter-repo
```

## Use the button

1. Type a message, but don't send it.
2. Press **Prompter**. In the terminal you can also press `ctrl+x`, then `i`.
3. Read the card. Answer its question if it has one, or skip it.
4. Press **Use this** to put the new text in the message box, or **Keep mine** to close the card.
5. Send the message.

In the terminal the card also works without a mouse: press `ctrl+x`, then `Tab` to move to it, `Tab` to go from button to button, and `Enter` to press one.

### What the card shows

![The Prompter card in Claude Code. A rough message about a slow login page is rewritten, new words in green and dropped words struck through, with a question about what is slow and buttons to use or keep the message.](assets/card.png)

A line appears only when it has something to say.

| Line | Meaning |
|---|---|
| `You want` | What Prompter understood your goal to be |
| `You said` | Your own correction, when you gave one |
| `Better` | The new version. Green is new, struck through is dropped, underlined has moved. The label is `Message` when nothing changed |
| `As typed` | What Claude would probably do with your message unchanged (after a double-check) |
| `Words` | Expert terms for what you described (after Reframe) |
| `Why` | The reason for each change (after a double-check or Sharpen) |
| `Left out`, `Added`, `Moved` | Check these: a wish that is gone, a name, number, link or file you never typed, or a "don't" or "only" that changed place |
| `Took` | What Prompter filled in from the conversation, such as what "it" refers to |
| `Missing`, `Unclear` | One question at a time, with answers to click |

### What the other controls do

| Control | What it does |
|---|---|
| **Wrong?** | Type what you really meant and press Enter. The message is read again with your correction |
| **Double-check** | A closer look, with the reason for each change and what Claude would do with your message as typed |
| **Sharpen** | Asks for a deeper version of the same task: what a professional would add, in at most four lines |
| **Reframe** | Replaces plain descriptions with the words an expert would use |

Double-check, Sharpen and Reframe use a stronger model and read more of the conversation. Pressing **Prompter** again on the same text also runs a double-check.

For a few kinds of message, such as a calculation or a strict word limit, Prompter adds one or two fixed lines that Anthropic's guide recommends. They show in green like every other addition.

If your message is already fine, the button says "Already clear" and nothing opens.

## Use it in a conversation

The plugin also has a skill, for prompts you want written or reviewed. Ask in plain words, or use the command:

```text
/prompter:prompter also we need to redesign the settings page, better ux
```

```text
What's missing in this prompt? "Move our tests to Vitest"
```

```text
Write me a prompt for a session that cleans up our error messages
```

You get the prompt back, ready to paste. Prompter does not carry out the task in it. The first time, Claude Code may ask to read the plugin's `rules.md`; allow it, since that file holds the method.

## Privacy and cost

- **The button does nothing until you press it,** and Prompter never sends a message for you. The skill runs when you ask for help with a prompt.
- **Each check is one call to a Claude model** through your own Claude Code account, and counts toward your usage. So is a correction under **Wrong?**. The first check uses Sonnet. Double-check, Sharpen and Reframe use Opus and cost more.
- **What the model gets:** your draft and up to the last 6 messages of the conversation. Double-check, Sharpen and Reframe get up to 20 messages and the start of your project's `CLAUDE.md`.
- **No other service is contacted,** and Prompter writes no files.

## Limits

- It has not been benchmarked, so there is no measured claim that Claude's results improve.
- It can misread you. Read the card before you press **Use this**.
- Links, paths, numbers and code must survive word for word. If one is lost, you get no card and the button says so.
- The terms from **Reframe** come from the model's memory and are not looked up.
- A message over 6,000 characters is not checked.
- This release was tested in the terminal only. It is written for the desktop app too, but not yet tested there. VS Code and the mobile apps are untested.

## How it works

```mermaid
flowchart TB
    draft["Your draft"] --> button(["You press Prompter"])
    button --> model["A Claude model, on your own account"]
    rules["rules.md<br>the method"] --> model
    talk["The end of the conversation"] --> model
    project["Your project's CLAUDE.md<br>deeper looks only"] -.-> model
    model --> check{"Are all links, paths,<br>numbers and code still there?"}
    check -- no --> none["No card: the button says so"]
    check -- yes --> card["The card: new text,<br>changes, one question"]
    card -- Use this --> box["Your message box"]
    card -- Keep mine --> draft
    box --> send(["You send it"])
```

The method is one readable file, [`rules.md`](skills/prompter/rules.md), used by both the button and the skill. To change how Prompter behaves, edit it in your own copy of this repository, and keep its headings and field names, which the button relies on. The button is in [`hooks/`](hooks). To run the tests, which call no model, from a copy of this repository:

```bash
claude plugin test .
```

## Credits

- **[Anthropic](https://www.anthropic.com)**, whose public guides the rules are based on: [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices), [Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices), and the guides for [Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6), [Sonnet 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6) and [Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2).
- **[pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan** (MIT). `Sharpen`, `Reframe` and the `You want` line are adapted from its skills `sharpen`, `reframe` and `in-your-own-words`. Its licence is in [`LICENSE-pstack`](LICENSE-pstack).
- **Research:** [Ambig-SWE](https://arxiv.org/abs/2502.13069) and [Asking What Matters](https://arxiv.org/abs/2604.14624), on when a coding assistant should ask a question.

[`sources.md`](skills/prompter/sources.md) lists what was taken from each.

Prompter is an independent project. It is not made or endorsed by Anthropic.

## License

[MIT](LICENSE) © Samiran Konwar
