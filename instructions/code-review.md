---
name: code-review
title: Code Review
kind: guideline
applies: keywords
keywords: [review, audit, pr, pull request, refactor, cleanup]
priority: 45
summary: Review for correctness first, then security, then simplicity, with specific file:line comments.
---
# Code Review

## Rules
- Review in this order: correctness, then security, then simplicity.
- Check correctness against the stated goal and edge cases: empty input, zero, errors.
- Flag over-engineering: unused abstractions, needless dependencies, config for constants.
- Flag new logic that has no test.
- Flag slop: filler comments, banned phrases, placeholder text, dead code.
- Make every comment specific with `file:line`, the problem, and the suggested fix.
- Do not comment on style a formatter already handles.
- Separate must-fix from optional suggestions.
- Do not rewrite working code only to match personal taste.

## Checklist
- [ ] Behavior matches the request
- [ ] No security issue at input boundaries
- [ ] No unneeded code or dependency
- [ ] New logic has a runnable check
- [ ] Each comment has file:line

## Examples
```
src/calc.js:42 divide() returns Infinity for 0; return an error message instead.
```
