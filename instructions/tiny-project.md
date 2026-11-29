---
name: tiny-project
title: Tiny Project
kind: guideline
applies: always
sizes: [tiny]
priority: 8
summary: For a small single-purpose request, finish the job in the fewest files with a README and nothing else.
---
# Tiny Project

## Rules
- This is a tiny project: finish the job in the fewest files, usually one file plus a README.
- The README says in a few lines what it is and how to open or run it.
- Add no tests, `.gitignore`, `package.json`, build step or folders unless the task asks for them.
- Add no styling, extra features or polish that the task did not ask for.
- Keep the code plain and readable; a short comment only where something is not obvious.
- End by listing the files created and how to open them.

## Checklist
- [ ] The task works as asked
- [ ] Only the files the task needs, plus a README
- [ ] Nothing added that the task did not ask for

## Examples
```
"simple html page that adds two numbers, no css"
-> add.html (two labelled number inputs, a button, a few lines of JS) + README.md
```
