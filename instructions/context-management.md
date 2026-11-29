---
name: context-management
title: Context Management
kind: guideline
applies: always
requires: repo
priority: 15
summary: Keep the AI context small and high-signal by starting from a context pack and reading only what the task needs.
---
# Context Management

## Rules
- Start from EVA's context pack: run `eva context "<task>"` before opening files.
- Open only the files the task needs; do not browse the whole tree.
- Prefer diffs and failing-test output over whole files; check cost with `eva tokens diff`.
- Never paste generated, vendored, lock or minified files; reference them by path.
- Cut long logs down to the lines that show the error and a few lines around it.
- Quote the relevant function or lines, not the whole file, when asking about code.
- Do one task per session; start a fresh session for unrelated work.
- Drop context that no longer matters instead of carrying it forward.
- State the goal and the files in play at the top of the prompt.

## Checklist
- [ ] A context pack was used as the starting point
- [ ] Only files needed for the task were opened
- [ ] Logs and diffs were trimmed to the relevant lines
- [ ] No generated or vendored files were pasted
- [ ] The session covers one task

## Examples
```
bad:  paste 800-line app.js plus full test log
good: eva context "fix date parsing" ; paste the failing test output only
```
