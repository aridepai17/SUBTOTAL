# Commit messages and pull requests

Use these conventions for every Subtotal contribution, including AI-assisted changes. Each section is a reusable prompt. Paste the relevant evidence below the prompt when using it outside the repository.

## Shared rules

- Write for the engineer investigating this change six months from now. Be precise, concise and skeptical of unsupported claims.
- Use Conventional Commits. Count the entire first line, including type and scope, toward the limit. Use an imperative verb such as Add, Fix or Remove. Omit the trailing period.
- Use the narrowest scope that captures the logical change. Examples include calendar, auth, fixtures and reference.
- Ground each claim in the supplied diff, files, commit history or verification output. Never invent ticket numbers, business context, test results or author intent.
- Explain behavior and consequences. Skip line numbers, diff mechanics and filler such as “improves code quality.”
- Flag unrelated changes and offer separate commit messages. A feature and its matching tests or documentation can form one logical change.
- Use a plain hyphen instead of an em dash in product copy, documentation and commit or PR prose.
- Wrap commit prose at approximately 72 characters. Keep paths and commands intact. Use plain text in commits and Markdown for PR descriptions.

## Prompt 1 · Descriptive multiline commit message

Act as a staff software engineer reviewing one logical change. Inspect the staged diff or the supplied file changes. Return a copy-ready commit message with a short subject, a blank line and a structured body. If unrelated changes are bundled, flag them and suggest a split first.

**Subject limit** - 50 characters including the prefix.

**Allowed types** - feat, fix, refactor, perf, docs, test, style, build, chore, revert.

**Scope** - the file, module or function most central to the change.

### Output template

```text
<type>(<scope>): <Imperative subject>

What changed
<Describe the concrete behavior in one to three sentences.>

Why
<Explain the requirement or failure that motivated the change.>

Impact
<Describe observable effects, affected callers and relevant risks.>

Notes
<Record any non-obvious constraint, limitation or follow-up.>
```

### How to write the body

- **What changed** - Name relevant functions, variables, conditions or data structures. State what was added, removed or modified.
- **Why** - Explain an evident failure or requirement. If motivation is unclear, use “Reason not evident from diff - [one-sentence hypothesis], confirm with author.” Keep the hypothesis explicitly tentative.
- **Impact** - Identify affected users, callers, tests, interfaces and configuration. Mention changes to runtime cost, external requests, input handling or permissions when supported by evidence.
- **Notes** - Include only meaningful follow-ups or details a future reader would otherwise have to reconstruct.

Omit sections that do not apply. A typo, import reorder or formatting-only change may need only a subject or one to two lines of explanation.

### Input

Supply the staged diff and any relevant test output. For large design assets, include their filenames and manifest instead of pasting SVG paths.

```sh
git diff --cached --stat
git diff --cached -- . ':(exclude)*.svg'
```

## Prompt 2 · Pull request title and summary

Act as a staff software engineer reviewing the complete branch. Use the branch diff, changed-file list, commit log and supplied verification evidence. Produce a title and a GitHub or GitLab description that a reviewer can understand before opening individual files.

**Title limit** - 72 characters including the prefix.

**Allowed types** - feat, fix, refactor, perf, docs, test, build, ci, chore, revert.

**Scope** - the primary module or package when identifiable.

If evidence is incomplete, say “not evident from diff” where relevant. Ask a clarifying question only when uncertainty materially affects the title or risk assessment. Flag unrelated concerns and recommend whether to split them.

### Output template

Return the title separately from the Markdown description.

```text
<type>(<scope>): <Imperative description>
```

```markdown
## Overview

<State the problem first. Explain the solution and motivation in two to four sentences.>

## What Changed

- <Describe the most significant capability or behavior change.>
- <Group related changes by purpose, ordered by importance.>

## Files Changed

- `<area/path>` - <Explain the role of this file or closely related cluster.>

## Technical Details

- <Explain important decisions, trade-offs and non-obvious implementation details.>
- <List dependencies, configuration, environment variables and known limitations where relevant.>

## Impact & Risk

- <Identify affected users and systems, compatibility and breaking changes.>
- <Address relevant performance, security and data integrity implications.>

## Testing

- <State which tests changed and what they exercise.>
- <Report commands and observed results. Separate manual checks from automated checks.>
- <Identify gaps, skipped checks or unverified paths.>

## Deployment / Rollout Notes

- <Describe migrations, flags, configuration, sequencing and rollback where applicable.>

## Reviewer Focus

- <Point to a specific decision or boundary and explain what to verify.>
- <Identify a second concrete risk or subtle assumption.>
```

Always include two or three specific reviewer pointers. Remove unused placeholders. Keep sections concise and avoid padding. A test file establishes coverage intent. Claim a pass only when execution evidence exists.

### Input

Use the actual base branch. For a branch based on master, collect evidence with the following commands.

```sh
git diff --stat master...HEAD
git log --oneline master..HEAD
git diff master...HEAD -- . ':(exclude)*.svg'
```

For an initial commit without a parent, use `git show --stat HEAD` and `git show HEAD -- . ':(exclude)*.svg'` after committing. Review all staged paths before sharing a diff and remove secrets or private values.
