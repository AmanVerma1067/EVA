# EVA instructions

This folder holds the rules EVA feeds into prompts when an AI agent builds or changes a project. The goal is lean, professional output: fewer files and lines, no unneeded dependencies, native HTML, one runnable check, a README with run steps.

## Format

Every instruction file (except this README, which the loader skips) looks like this:

```
---
name: <kebab-case, identical to the filename without .md>
title: <short title>
kind: guideline            # or: skill
applies: always            # or: keywords
keywords: [word, word]     # required when applies: keywords; lowercase
priority: <integer 1-100, lower = placed earlier in the prompt>
summary: <one sentence>
command: <only for kind: skill, the built-in routine name>
---
# <title>

## Rules
- <imperative, specific, checkable rule>   (5 to 15 one-line bullets)

## Checklist
- [ ] <yes/no check>

## Examples          (optional, short)
```

- Only `## Rules` is inserted into prompts. It stands alone and stays under about 1,200 characters.
- Other sections are for humans and `eva instructions show`.
- Each file stays under 120 lines.

## Files

| Name | Kind | Applies | Summary |
|---|---|---|---|
| unslop | guideline | always | No filler, hype or generic text; includes the banned phrase list. |
| pragmatic-coding | guideline | always | Build the least code that works (YAGNI ladder). |
| context-management | guideline | always | Keep AI context small and high-signal. |
| repo-maintenance | guideline | always | README, .gitignore, clean commits, pinned dependencies. |
| testing | guideline | always | One runnable check per non-trivial logic, built-in runner. |
| security | guideline | keywords | Validate input, protect secrets, escape output. |
| project-scaffolding | guideline | keywords | Smallest structure that fits the project size. |
| web-ui | guideline | keywords | Semantic, accessible HTML with CSS layout and small JS. |
| code-review | guideline | keywords | Correctness, then security, then simplicity. |
| prompt-refinement | guideline | keywords | How a request becomes a checkable prompt, and how it is tested. |
| model-routing | guideline | keywords | Match tasks to model size; escalate failures. |
| status-report | skill | keywords | Exact-count report of changes in a period and their effect. |

## Overriding and adding

A target project overrides or adds instructions by putting files in its own `instructions/` folder. A file with the same `name` replaces the EVA one; a new `name` is added.

## Commands

- `eva prompt "<task>"` builds the refined prompt from the selected instructions.
- `eva prompt test` checks refinements against the prompt test cases.
- `eva instructions list|show|check` lists, prints and validates instruction files.
- `eva unslop <path>` searches a path for the banned phrases.
- `eva skill status-report --since "last sunday"` runs the status-report skill.
