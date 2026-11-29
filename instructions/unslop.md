---
name: unslop
title: Unslop
kind: guideline
applies: always
priority: 5
summary: No filler, hype or generic text in code, comments, docs, commit messages or UI copy.
---
# Unslop

## Rules
- Delete comments that restate the code; comment only the why, a limit, or a non-obvious constraint.
- Write plain facts. No hype or marketing words; see the banned phrase list in the full file.
- Start with the point. No intro sentences, no "here is what I did" openers.
- Do not end with a summary that repeats what was already said.
- Name things for what they are. No data, temp, foo, myFunction, handleStuff, MyComponent.
- Remove every "Lorem ipsum" and placeholder string before finishing; write real copy or leave the field out.
- No emoji in code, comments, docs or commit messages unless the user asked for them.
- Commit messages and docs state what changed and why in one or two lines.
- UI copy is short and specific: "Save", not "Click here to save your changes now".
- Never use any phrase from the banned phrase list in prose or comments.

## Checklist
- [ ] No comment restates the line below it
- [ ] No banned phrase appears in code comments, docs or UI copy
- [ ] No placeholder text or generic names remain
- [ ] No closing paragraph repeats the body
- [ ] No emoji unless requested

## Examples
```
bad:  // increment the counter by one
      counter += 1
good: counter += 1

bad:  "Welcome to our amazing, next-generation experience!"
good: "Sign in"
```

## Banned phrases
- delve
- seamless
- seamlessly
- leverage
- cutting-edge
- cutting edge
- robust solution
- in today's fast-paced
- fast-paced world
- ever-evolving
- it's important to note
- it is important to note
- game-changer
- game changer
- unlock the power
- harness the power
- elevate
- in conclusion
- as an ai
- as a large language model
- tapestry
- testament to
- state-of-the-art
- best-in-class
- world-class
- revolutionize
- supercharge
- unleash
- take it to the next level
- dive into
- deep dive
- navigate the complexities
- in the realm of
- plays a crucial role
- paramount
- holistic
- synergy
- empower
- effortlessly
- look no further
- i hope this helps
- feel free to
- without further ado
- at the end of the day
- embark on a journey
- treasure trove
- myriad of
- bustling
