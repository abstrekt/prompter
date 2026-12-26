# Where the rules come from

## Anthropic's guides

| Guide | What the rules take from it |
|---|---|
| [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices) | Tell Claude only what it cannot see. Name the symptom, the place and what "fixed" looks like. Give it a check that passes or fails. Say which of two approaches you prefer and how far to go. Leave out capitals, "think hard", "be thorough" and descriptions of the file layout |
| [Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) | Be clear and direct. "Can you suggest" gets suggestions, not changes. Number the points when completeness matters |
| [Prompting Claude Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6) | The four lines Prompter may add: calculate step by step, treat a maximum as strict, search narrowly and report in full, plan first on long work. Several rows of the table of missing facts |
| [Prompting Claude Sonnet 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6) | Told to go ahead on a vague request, a model guesses. Ask the person before sending |
| [Prompting Claude Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) | Say exactly what you approve |
| [Claude Code prompt library](https://code.claude.com/docs/en/prompt-library) | What a good short prompt looks like: one or two sentences, a file or symptom, a check |

## Research

[Ambig-SWE](https://arxiv.org/abs/2502.13069) and [Asking What Matters](https://arxiv.org/abs/2604.14624) (based on the papers' abstracts): models are poor at telling a complete request from an incomplete one, and a question is worth asking when its answer changes the result and the person can answer it.

## Other people's skills

From [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan, MIT licence, copied in `LICENSE-pstack` at the root of this repository:

| Skill | What Prompter adapts from it |
|---|---|
| [`in-your-own-words`](https://github.com/cursor/plugins/blob/main/pstack/skills/in-your-own-words/SKILL.md) | The `You want` line: the goal, restated |
| [`sharpen`](https://github.com/cursor/plugins/blob/main/pstack/skills/sharpen/SKILL.md) | The Sharpen button: a deeper version of the task, not a bigger one |
| [`reframe`](https://github.com/cursor/plugins/blob/main/pstack/skills/reframe/SKILL.md) | The Reframe button: the expert words for what the message describes |
