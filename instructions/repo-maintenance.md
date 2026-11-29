---
name: repo-maintenance
title: Repo Maintenance
kind: guideline
applies: always
sizes: [project]
priority: 20
summary: Keep the repository clean, documented and easy to run from a fresh clone.
---
# Repo Maintenance

## Rules
- Include a README with purpose, setup, and run and test commands.
- Include a `.gitignore` that fits the stack (node_modules, __pycache__, .env, build output).
- Use conventional commit messages (feat:, fix:, docs:, test:, chore:); keep commits small and focused.
- Leave no dead code and no commented-out code; version control keeps history.
- Keep secrets out of the repo; commit a `.env.example` with names only.
- Pin dependency versions and record why each was added, in the README or the commit message.
- Keep the structure flat until size demands more folders.
- Update docs in the same change as the behavior they describe.
- Do not commit generated files, logs or editor settings.

## Checklist
- [ ] README has purpose, setup, run and test steps
- [ ] `.gitignore` exists and covers the stack
- [ ] No secrets, dead code or commented-out code
- [ ] Dependencies are pinned and justified
- [ ] Docs match the code in this change

## Examples
```
bad:  git commit -m "updates"
good: git commit -m "fix: reject empty input in parseCsv"
```
