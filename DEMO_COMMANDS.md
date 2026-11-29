# EVA live demo: one-page command sheet

Run every command from the EVA folder. Running from `~/Major` gives `npm error ENOENT`. Type `./bin/eva`, not `eva` (`eva` alone is not on your PATH unless you run `npm link` once).

```bash
cd /Users/aman/Major/EVA
```

**Before you start:** `claude` must be logged in (type `/login` inside `claude` if needed). Live steps use your Claude API credit. Measured on 2026-11-30: Run A (both tasks) cost $1.03, Run B cost $0.26. Each takes about 3 minutes.

## 1. Set up (no cost)

```bash
npm run build && ./bin/eva doctor
```
Expect `11 passed, 0 warnings, 0 failed`.

## 2. What EVA adds to a request (no cost)

```bash
./bin/eva instructions list
```
The 12 rule files EVA feeds into prompts (unslop, pragmatic coding, testing, web UI, security, ...).

```bash
./bin/eva prompt "build a simple calculator web page" --no-context
```
The refined prompt: task, constraints, acceptance criteria, out of scope, expected output. The stderr summary shows which instructions were selected and why.

```bash
./bin/eva route "build a simple calculator web page"
```
Which model does the work and why: small to Haiku, medium to Sonnet, heavy and the orchestrator to Opus.

## 3. Build a project with EVA (costs credit, about $0.11)

```bash
./bin/eva create "Build a simple calculator web page with an on-screen keypad and keyboard support" --run-tests
```
Progress streams live: each file appears as Claude writes it. The project lands in `~/EVA-projects/<name>-<time>/`, and the path is printed at the start and end. Then `open` that folder. Do not press Ctrl+C or type into the terminal until it prints `Open it:`.

## 3b. Live comparison: same request, with and without EVA (costs credit)

```bash
./bin/eva build --live --runs 1 --run-tests --out docs/demo/build-live
```
Run A, as a developer experiences it: Claude Code's default model without EVA vs EVA's prompt plus the routed model.

```bash
./bin/eva build --live --runs 1 --run-tests --model claude-sonnet-5-5 --out docs/demo/build-same-model
```
Run B, controlled: the same model on both sides, so the difference comes only from EVA's prompt.

## 4. Show the result

```bash
open docs/demo/build-live/report.html
```
```bash
open docs/demo/build-same-model/report.html
```
The report lists both generated folders. Open them side by side.

## 5. How EVA keeps a repo professional (no cost)

```bash
./bin/eva structure
```
Module graph, import cycles, orphan files, oversized modules, layering violations, split suggestions.

```bash
./bin/eva dupes
```
Copy-pasted blocks and exact duplicated lines.

```bash
./bin/eva nonsense
```
Commented-out code, TODO/FIXME, unreachable code, always-true or always-false conditions, stub functions, stray `console.log`. Point it at any project folder: `./bin/eva nonsense ../other-project`.

```bash
./bin/eva gate
```
Typecheck, review, secret scan, dead code, duplicates. Blocks only problems a change introduces.

```bash
./bin/eva skill status-report --since 7d
```
What changed this week, its effect, and how it was verified.

## Fallback if the live run fails on stage

Both live runs from 2026-11-30 are saved:

```bash
open docs/demo/build-live/report.html
```
```bash
open docs/demo/build-same-model/report.html
```

## Measured results, 2026-11-30 (n=1 run per task; precise task texts, so both sides built the same features)

| | Calculator: without | Calculator: with EVA | Menu: without | Menu: with EVA |
|---|---|---|---|---|
| **Run A** model | Fable 5.2 (Claude Code default) | Sonnet 5.5 (EVA routed) | Fable 5.2 | Sonnet 5.5 |
| Run A tokens | 28,998 | 28,776 | 29,136 | 40,037 |
| Run A cost / time | $0.424 / 68.7 s | $0.098 / 36.2 s | $0.427 / 63.1 s | $0.082 / 30.8 s |
| Run A lines (files) | 376 (1) | 257 (8) | 447 (1) | 202 (6) |
| **Run B** model | Sonnet 5.5 | Sonnet 5.5 | Sonnet 5.5 | Sonnet 5.5 |
| Run B tokens | 16,517 | 29,483 | 16,648 | 26,170 |
| Run B cost / time | $0.039 / 16.9 s | $0.100 / 38.0 s | $0.040 / 17.5 s | $0.077 / 28.1 s |
| Run B lines (files) | 135 (1) | 272 (6) | 113 (1) | 220 (6) |
| README, .gitignore, tests | none | yes, tests pass (A 10/10, B 12/12) | none | yes, tests pass (A 4/4, B 5/5) |
| Review score (EVA rubric) | n/a (no JS file) | 97 / 92.5 | n/a | 100 / 100 |

## What to say about the numbers (honest version)

- Every figure is measured (Claude Code's own usage report) or an exact count of the generated files. Nothing is estimated. The raw evidence is saved next to each report.
- **Model routing saves money and time.** Run A: EVA sent the small tasks to Sonnet instead of Claude Code's default Fable. Cost was 78.8% lower (95% CI 53.9 to 103.7%) and time 49.2% lower (CI 24.6 to 73.9%), pooled over both tasks (n=2).
- **EVA's prompt buys professionalism, not fewer tokens.** Run B uses the same model on both sides. EVA's version used 57 to 78% more tokens and took longer, because its instructions make the AI deliver a README, a `.gitignore`, separate files and tests that pass. The baseline delivered one untested HTML file.
- **Say this plainly if asked:** for generating small projects, EVA does not save tokens when the model is held equal. It spends more to deliver tested, documented code. The savings come from routing work to the right-sized model.
- With n=2, only cost and time in Run A and "more lines" in Run B have confidence intervals that exclude zero. Treat everything else as indicative.

Full details: `EVA_IMPLEMENTATION_GUIDE.md`, section 12 (demo) and section 13 (how every number is computed).
