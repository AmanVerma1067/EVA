---
name: security
title: Security
kind: guideline
applies: keywords
keywords: [auth, login, password, token, secret, api, upload, server, database, payment, cookie, session]
priority: 30
summary: Validate input, protect secrets, escape output and grant the least privilege.
---
# Security

## Rules
- Validate input at trust boundaries: forms, requests, files, CLI arguments, environment.
- Keep secrets out of code and the repo; read them from environment variables.
- Escape output; use `textContent`, never `innerHTML` with user data.
- Use parameterized queries; never build SQL or shell commands by string concatenation.
- Hash passwords with a vetted library; never store or log plain text passwords or tokens.
- Check file upload type and size; never trust the file name.
- Grant the least privilege: narrow file permissions, scoped tokens, read-only where possible.
- Dependency hygiene: add few, pin versions, avoid abandoned packages.
- Return errors that do not leak paths, stack traces or internals.
- EVA stays local-only by default; send no repo data to remote services without explicit consent.

## Checklist
- [ ] Every external input is validated
- [ ] No secret appears in code, logs or git history
- [ ] No `innerHTML` with user data
- [ ] Queries are parameterized
- [ ] No data leaves the machine unless requested

## Examples
```
bad:  el.innerHTML = userName
good: el.textContent = userName
```
