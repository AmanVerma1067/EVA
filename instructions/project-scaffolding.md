---
name: project-scaffolding
title: Project Scaffolding
kind: guideline
applies: keywords
keywords: [new, create, build, generate, scaffold, project, app, starter, init, tool, converter, parser, generator]
sizes: [project]
priority: 35
summary: Pick the smallest project structure that fits the size, and always ship a README, .gitignore and one test.
---
# Project Scaffolding

## Rules
- Pick the smallest structure that fits the project size; see the table in Examples.
- Add no build step unless the code needs one; use no framework for a single page.
- Add folders only when a folder holds more than a few files.
- Include a README with purpose, setup, and run and test commands.
- Include a `.gitignore` for the stack.
- Include one runnable test file using the built-in runner.
- Use only the standard library and native platform features unless a dependency is clearly needed.
- Use clear file names that state what the file does; no `utils` or `helpers` dumping grounds.
- End the response with the list of files created and how to run them.

## Checklist
- [ ] Structure matches the size table
- [ ] README, `.gitignore` and one test file exist
- [ ] No unneeded build step, framework or dependency
- [ ] The created files are listed at the end

## Examples
| Project size | Structure |
|---|---|
| Single-file script | `tool.py`, `test_tool.py`, `README.md`, `.gitignore` |
| Small web page | `index.html`, `style.css`, `script.js`, `README.md`, one logic test |
| Small package | `src/`, `tests/`, `README.md`, manifest, `.gitignore` |
| Multi-module | one folder per module, each with its own tests, plus root README |
