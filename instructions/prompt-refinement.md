---
name: prompt-refinement
title: Prompt Refinement
kind: guideline
applies: keywords
keywords: [prompt, refine, request, requirement, spec]
priority: 50
summary: How EVA turns a request into a short, checkable prompt, and how refinements are tested.
---
# Prompt Refinement

## Rules
- State the goal in one sentence.
- State the scope: the files and directory in play.
- List the constraints taken from the selected instructions.
- Write acceptance criteria as checkable bullets, each answerable yes or no.
- State what is out of scope.
- State the expected output: the list of files created or changed, and how to run them.
- Keep the prompt short; include only instructions that apply to the task.
- Do not invent requirements the user did not state; list open questions instead.

## Checklist
- [ ] Goal fits in one sentence
- [ ] Scope names files or a directory
- [ ] Acceptance criteria are checkable
- [ ] Out of scope is stated
- [ ] Expected output lists files and run steps

## Testing prompts
Each refinement is checked against prompt test cases (`eva prompt test`). A case passes when:
- the expected instructions were selected for the request;
- the required sections are present in the refined prompt;
- the prompt is within the size limit.
