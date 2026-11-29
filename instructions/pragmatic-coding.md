---
name: pragmatic-coding
title: Pragmatic Coding
kind: guideline
applies: always
priority: 10
summary: Build the least code that works, climbing a ladder from "not needed" to "custom code".
---
# Pragmatic Coding

## Rules
- Do not build what was not asked for. If a feature is speculative, skip it and say so in one line.
- Reuse code already in the repo before writing anything new; search first.
- Use the standard library before custom code.
- Use the native platform before libraries: `<input type="date">`, `<dialog>`, `<details>`, CSS over JS.
- Use already-installed dependencies before adding a new one; never add one for a few lines of code.
- Prefer one line over fifty. Write the minimum code that works.
- No speculative abstractions: no interface with one implementation, no factory for one product.
- No config file or option for a value that never changes; use a constant.
- Fix bugs at the root cause, where all callers route through, not at one call site.
- Mark a deliberate shortcut with a short comment naming its limit, for example `// shortcut: linear scan, fine under 1k items`.

## Checklist
- [ ] Each file and function exists because the task needs it
- [ ] No new dependency where stdlib or native HTML/CSS works
- [ ] No unused parameters, options or abstractions
- [ ] Shortcuts are marked with their limit

## Examples
```
bad:  import { DatePicker } from "big-ui-lib"
good: <input type="date" name="when">

bad:  utils/formatters/index.js exporting one 2-line function
good: the 2-line function inline where it is used
```
