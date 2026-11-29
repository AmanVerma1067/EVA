---
name: status-report
title: Status Report
kind: skill
applies: keywords
keywords: [status, report, changes, weekly, since, progress]
priority: 90
summary: Report the changes in a period and their effect on the project, using exact counts from git and tool runs.
command: status-report
---
# Status Report

Run with `eva skill status-report --since "<date or period>"`.

## Rules
- State the period and the base commit.
- Commits: count, authors, subjects.
- Files added, modified, deleted, with exact line insertions and deletions, grouped by top-level module.
- Include uncommitted changes, marked as uncommitted.
- Dependency changes from package manifests.
- Risk flags: security, config or dependency files touched; source changed without test changes.
- Effect: typecheck, quality gate, review score of changed files before vs after, dead code, and test files covering each changed module.
- "How changes are verified": list the test and check tools used.
- Every number is an exact count from git or a tool run; no estimates.

## Checklist
- [ ] Period and base commit are stated
- [ ] File counts match `git diff --numstat`
- [ ] Uncommitted work is marked
- [ ] Risk flags are listed or "none"
- [ ] No number is estimated

## Examples
```
eva skill status-report --since "last sunday"
```
