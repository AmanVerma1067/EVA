# EVA build comparison

## calculator

Task: Build a simple calculator web page with an on-screen keypad: a display, digits 0-9, a decimal point, the operators + - * /, equals, and clear. It must also work from the keyboard and show an error instead of crashing on division by zero.

- Routed model: claude-sonnet-5-5 (tier medium); reasons: user override: claude-sonnet-5-5; medium keyword(s): build
- Refined prompt: 6403 chars, 96 lines; instructions: unslop (always), pragmatic-coding (always), repo-maintenance (always), testing (always), project-scaffolding (keyword "build"), web-ui (keyword "page")

- Models served: without EVA claude-sonnet-5-5; with EVA claude-sonnet-5-5

| Metric | Without EVA | With EVA | Delta | Savings |
|---|---|---|---|---|
| Tokens, all models (Claude Code, headline metric) | 16,840 | 40,810 | +23,970 | -142.3% |
| Tokens, main model only (result.usage) | 16,840 | 40,810 | +23,970 | -142.3% |
| Tokens, claude-haiku (background calls) | 0 | 0 | 0 | n/a |
| Tokens per model (input + cache read + cache write + output) | claude-sonnet-5-5 16,840 | claude-sonnet-5-5 40,810 |  |  |
| Token source | modelUsage | modelUsage |  |  |
| Cross-check inputTotal == inputSumOfTurns | MATCH (14,134) | MATCH (34,817) |  |  |
| Input tokens (main model) | 14,134 | 34,817 | +20,683 | -146.3% |
| Output tokens | 2,706 | 5,993 | +3,287 | -121.5% |
| Peak context | 8,286 | 14,001 | +5,715 | -69.0% |
| Cost (USD, Claude Code report) | 0.0407 | 0.0992 | +0.0585 | -143.9% |
| Time (ms, Claude Code report) | 18,839 | 40,703 | +21,864 | -116.1% |
| Turns | 2.0 | 9.0 | +7.0 | -350.0% |
| Tool calls | 1.0 | 8.0 | +7.0 | -700.0% |
| Files created | 1.0 | 6.0 | +5.0 | -500.0% |
| Total lines (text files) | 140.0 | 267.0 | +127.0 | -90.7% |
| Total characters | 5,379.0 | 7,437.0 | +2,058.0 | -38.3% |
| Lines per extension | .html 140 | (none) 4, .md 21, .js 139, .html 36, .css 67 |  |  |
| External URLs (http/https in html/js/css) | 0.0 | 0.0 | 0.0 | n/a |
| CDN-like URLs | none | none |  |  |
| Dependencies declared | 0.0 | 0.0 | 0.0 | n/a |
| README present | no | yes |  |  |
| .gitignore present | no | yes |  |  |
| Test file present | no | yes |  |  |
| Inline event handlers (html) | 0.0 | 0.0 | 0.0 | n/a |
| Semantic elements (nav, main, button, label) | 17.0 | 20.0 | +3.0 | -17.6% |
| Slop findings | 0.0 | 0.0 | 0.0 | n/a |
| Slop locations | none | none |  |  |
| Avg review score (.js/.ts/.mjs) | n/a | 92.0 | n/a | n/a |
| Prompt chars | 237 | 6,403 | +6,166 | -2601.7% |
| Prompt lines | 1 | 96 | +95 | -9500.0% |
| node --test (executes generated code; Claude had no shell during the build, so it could not run tests itself) | not run | PASS: tests 9, pass 9, fail 0, exit 0 |  |  |

- tokensAllModels: paired difference (without - with) -23,970.0000, relative savings -142.3% (n=1: no confidence interval), n=1
- timeMs: paired difference (without - with) -21,864.0000, relative savings -116.1% (n=1: no confidence interval), n=1
- costUsd: paired difference (without - with) -0.0585, relative savings -143.9% (n=1: no confidence interval), n=1
- totalLines: paired difference (without - with) -127.0000, relative savings -90.7% (n=1: no confidence interval), n=1
- filesCreated: paired difference (without - with) -5.0000, relative savings -500.0% (n=1: no confidence interval), n=1

### Generated files

Run 1 without EVA:

```
  index.html
```

Run 1 with EVA:

```
  .gitignore
  README.md
  calculator.js
  calculator.test.js
  index.html
  style.css
```

<details><summary>Run 1: final answer without EVA</summary>

```
I created the calculator as a single file, `index.html`, in your project folder. I haven't opened it in a browser or run any tests, so it's untested. Open it in a browser to try it.

- **Keypad:** the page has a display, digits 0–9, a decimal point, `+ − × ÷`, `=` and `C`.
- **Keyboard:** digits, `.`, `+ - * /`, `Enter` or `=` for equals, and `Esc`, `Delete` or `c` to clear. `Backspace` deletes the last digit, which the on-screen keypad has no button for. Pressing a key briefly highlights the matching button.
- **Division by zero:** the display shows "Cannot divide by 0" in red instead of crashing. The next keypress resets it.
- **Chaining:** `2+3*4` evaluates left to right as 20, like a basic pocket calculator, not 14.
- **Other details:** you can only enter one decimal point per number. Results are rounded to 12 significant digits, so `0.1+0.2` shows `0.3`.
```
</details>
<details><summary>Run 1: final answer with EVA</summary>

```
I wrote the calculator, but I couldn't run `node --test` because this session has no shell tool. I traced each test case through `press()` by hand and expect them to pass, but that isn't a real run. Please run `node --test` in the project directory to confirm.

Division by zero shows "Error". The next digit or Clear recovers. Operators and `=` are ignored while the error is showing.

I also haven't loaded the page in a browser. The README's "Keys" line lists the keyboard shortcuts.

I didn't run `git init` or make commits, since you didn't ask for them.

**Files created** (in `/Users/aman/EVA-projects/2026-11-29T19-44-59-906Z-ba8c1a/calculator/run1/with`):
- `index.html`: page markup, with the keypad in a `<nav>` and the display in an `<output>` that has a label.
- `style.css`: layout, visible focus style, narrow-screen rules.
- `calculator.js`: calculator logic plus the click and keyboard wiring, all in one file. It works when opened from `file://`, and the test file can load it.
- `calculator.test.js`: tests for the four operations, decimals, negative results, float rounding, chained operations, division by zero, and Clear.
- `README.md`
- `.gitignore`

**Run:** open `index.html` in a browser.
**Test:** `node --test` (Node 18 or later).
```
</details>

- Pooled over all pairs:
- tokensAllModels: paired difference (without - with) -23,970.0000, relative savings -142.3% (n=1: no confidence interval), n=1
- timeMs: paired difference (without - with) -21,864.0000, relative savings -116.1% (n=1: no confidence interval), n=1
- costUsd: paired difference (without - with) -0.0585, relative savings -143.9% (n=1: no confidence interval), n=1
- totalLines: paired difference (without - with) -127.0000, relative savings -90.7% (n=1: no confidence interval), n=1
- filesCreated: paired difference (without - with) -5.0000, relative savings -500.0% (n=1: no confidence interval), n=1

## Method

- Flags (identical on both sides except the prompt and --model): -p <prompt> --output-format stream-json --verbose --no-session-persistence --restricted --strict-mcp-config --disable-slash-commands --tools Read,Write,Edit,Glob,Grep --permission-mode acceptEdits [--model <id>]. No Bash tool, so no command execution; --restricted confines file tools to the working directory. Stdin is closed, per-run timeout 10 minutes.
- WITHOUT EVA: prompt = the task text verbatim; no --model (Claude Code default) unless --model is given, then both sides use it. WITH EVA: prompt = refinePrompt(task, includeContext: false); model = routeTask(task, worker) or the --model override, walking the route fallbacks on model-unavailable errors.
- Each side runs in its own fresh empty directory; sides run sequentially and the first side alternates by run (odd runs: without first).
- tokens = Σ over all models Claude Code used (result.modelUsage): input + cache read + cache creation + output; includes Claude Code's own background calls (e.g. claude-haiku-5-5)
- Also shown: tokens, main model only = result.usage input + cache creation + cache read + output (ClaudeStream.ts tokensTotal), and the cross-check inputTotal == inputSumOfTurns (the main model's result.usage input against the sum of its per-turn usage). If modelUsage is absent the all-model value falls back to the main-model value and the table says so. Cost, time, turns, tool calls and peak context come from Claude Code's own report.
- --disable-slash-commands turns off skills and commands; --restricted does not stop the user's managed plugins from loading, so the init event in the raw stream is the record of what was loaded.
- Files, lines (countLines, as an editor shows them), characters, URLs, handlers, semantic elements, dependencies, slop findings (unslop banned phrases) and review score (CodeReviewAuditor, .js/.ts/.mjs only) are exact counts over the generated directory. URL count includes every http:// or https:// occurrence in .html/.js/.css (also namespace URLs such as xmlns).
- Table values are means over runs. Savings % = (1 - with / without) x 100 and can be negative (EVA used more); it is never clamped. Statistics use pairedComparison (paired t interval); with n=1 there is no confidence interval.
- Generated code is not executed unless --run-tests was given (`node --test --test-reporter=tap`, 60 s timeout, only when a test file exists; tests/pass/fail are the TAP summary lines `# tests`, `# pass`, `# fail`; it executes generated code, and Claude had no shell during the build, so it could not run tests itself). Work dirs default to <os.tmpdir()>/eva-build/<run stamp>/<task>/run<r>/<side>, outside any package tree, so an ancestor package.json cannot change how the generated code loads. Answer and code quality beyond these counts is for a human to judge by opening both folders.
