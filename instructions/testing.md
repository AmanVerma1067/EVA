---
name: testing
title: Testing
kind: guideline
applies: always
sizes: [project]
priority: 25
summary: Leave one runnable check for every non-trivial branch, parser or calculation, using the stack's built-in runner.
---
# Testing

## Rules
- Every non-trivial branch, parser or calculation leaves at least one runnable check behind.
- Use the stack's built-in runner: `node --test`, `python -m unittest`, or vitest only if already installed.
- Do not add a test framework or test dependency for a small project.
- Test behavior and outputs, not implementation details.
- No tests that only assert mocks were called.
- Cover edge cases that can fail: empty input, zero, negative numbers, division by zero, invalid format.
- Run the tests before saying the work is done and report the result.
- For UI-only pages, a small check of the logic functions is enough; skip DOM tests.
- Document the test command in the README.

## Checklist
- [ ] A test file exists for the new logic
- [ ] The test command runs with no extra install
- [ ] Edge cases are covered
- [ ] Tests were run and passed before finishing

## Examples
```
node --test            # JS project, file: calc.test.js
python -m unittest     # Python project, file: test_parser.py
```
