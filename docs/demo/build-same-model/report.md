# EVA build comparison

## calculator

Task: Build a simple calculator web page with an on-screen keypad: a display, digits 0-9, a decimal point, the operators + - * /, equals, and clear. It must also work from the keyboard and show an error instead of crashing on division by zero.

- Routed model: claude-sonnet-5-5 (tier medium); reasons: user override: claude-sonnet-5-5; medium keyword(s): build
- Refined prompt: 8254 chars, 130 lines; instructions: unslop (always), pragmatic-coding (always), context-management (always), repo-maintenance (always), testing (always), project-scaffolding (keyword "build"), web-ui (keyword "page")

- Models served: without EVA claude-sonnet-5-5; with EVA claude-sonnet-5-5

| Metric | Without EVA | With EVA | Delta | Savings |
|---|---|---|---|---|
| Tokens, all models (Claude Code, headline metric) | 16,517 | 29,483 | +12,966 | -78.5% |
| Tokens, main model only (result.usage) | 16,517 | 29,483 | +12,966 | -78.5% |
| Tokens, claude-haiku (background calls) | 0 | 0 | 0 | n/a |
| Tokens per model (input + cache read + cache write + output) | claude-sonnet-5-5 16,517 | claude-sonnet-5-5 29,483 |  |  |
| Token source | modelUsage | modelUsage |  |  |
| Cross-check inputTotal == inputSumOfTurns | MATCH (14,066) | MATCH (23,659) |  |  |
| Input tokens (main model) | 14,066 | 23,659 | +9,593 | -68.2% |
| Output tokens | 2,451 | 5,824 | +3,373 | -137.6% |
| Peak context | 8,161 | 14,901 | +6,740 | -82.6% |
| Cost (USD, Claude Code report) | 0.0389 | 0.0999 | +0.0610 | -156.8% |
| Time (ms, Claude Code report) | 16,857 | 37,967 | +21,110 | -125.2% |
| Turns | 2.0 | 7.0 | +5.0 | -250.0% |
| Tool calls | 1.0 | 6.0 | +5.0 | -500.0% |
| Files created | 1.0 | 6.0 | +5.0 | -500.0% |
| Total lines (text files) | 135.0 | 272.0 | +137.0 | -101.5% |
| Total characters | 4,866.0 | 8,050.0 | +3,184.0 | -65.4% |
| Lines per extension | .html 135 | (none) 4, .md 23, .js 142, .html 35, .css 68 |  |  |
| External URLs (http/https in html/js/css) | 0.0 | 0.0 | 0.0 | n/a |
| CDN-like URLs | none | none |  |  |
| Dependencies declared | 0.0 | 0.0 | 0.0 | n/a |
| README present | no | yes |  |  |
| .gitignore present | no | yes |  |  |
| Test file present | no | yes |  |  |
| Inline event handlers (html) | 0.0 | 0.0 | 0.0 | n/a |
| Semantic elements (nav, main, button, label) | 17.0 | 19.0 | +2.0 | -11.8% |
| Slop findings | 0.0 | 0.0 | 0.0 | n/a |
| Slop locations | none | none |  |  |
| Avg review score (.js/.ts/.mjs) | n/a | 92.5 | n/a | n/a |
| Prompt chars | 237 | 8,254 | +8,017 | -3382.7% |
| Prompt lines | 1 | 130 | +129 | -12900.0% |
| node --test (executes generated code; Claude had no shell during the build, so it could not run tests itself) | not run | PASS: tests 12, pass 12, fail 0, exit 0 |  |  |

- tokensAllModels: paired difference (without - with) -12,966.0000, relative savings -78.5% (n=1: no confidence interval), n=1
- timeMs: paired difference (without - with) -21,110.0000, relative savings -125.2% (n=1: no confidence interval), n=1
- costUsd: paired difference (without - with) -0.0610, relative savings -156.8% (n=1: no confidence interval), n=1
- totalLines: paired difference (without - with) -137.0000, relative savings -101.5% (n=1: no confidence interval), n=1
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
I created the calculator as a single file, `index.html`, in the working directory. I haven't opened it in a browser or run any tests, so it's untested.

- **Keypad:** the page has a display, digits 0-9, a decimal point, `+ − × ÷`, `=` and `C`.
- **Keyboard:** digits, `+ - * /` and `.` work, with `Enter` or `=` for equals. `Esc`, `C` or `Delete` clear, and `Backspace` deletes the last digit.
- **Division by zero:** the display shows "Cannot divide by 0" in red and nothing crashes. The next key you press starts a fresh calculation.
- **Chaining:** `2 + 3 *` evaluates to 5 before applying the `*`. Results are rounded to 12 significant digits, so `0.1 + 0.2` shows `0.3`.

To use it, open `index.html` in a browser.
```
</details>
<details><summary>Run 1: final answer with EVA</summary>

```
The calculator is written, but I haven't run the tests. This session has no shell tool, so `node --test` was never executed. I also couldn't run `eva context` first, as the constraints ask. The directory was empty, so there was nothing for it to pack anyway.

Two choices to know about:
- Operators apply left to right with no precedence, so `2+3*4` gives 20, as on a basic pocket calculator. The README says so.
- The keypad sits in a `<nav>` because the acceptance criteria call for one.

Files created:
- `index.html`: display (`<output>`), keypad (`<nav>` with `<button>`s), `lang` and viewport meta.
- `style.css`: grid keypad, visible focus ring, narrow-screen media query.
- `calculator.js`: calculation logic, keyboard and click wiring, and a Node export so the tests can load it. It also runs when opened straight from disk.
- `calculator.test.js`: checks for each operator, decimals, chaining, division by zero and recovery, and clear.
- `README.md` and `.gitignore`.

To run it, open `index.html` in a browser. Keys: `0-9`, `.`, `+ - * /`, `Enter` or `=` for equals, `Esc` or `c` to clear.

To run the check, use `node --test` in the project directory. It needs Node 18 or later and no install.
```
</details>

## restaurant-menu

Task: Create a responsive navigation menu for a restaurant website with links to Home, Menu, About, Reservations and Contact. On narrow screens it collapses behind a menu toggle button. Build only the navigation plus one short placeholder section per link; no other site content.

- Routed model: claude-sonnet-5-5 (tier medium); reasons: user override: claude-sonnet-5-5; medium keyword(s): build, create
- Refined prompt: 8295 chars, 130 lines; instructions: unslop (always), pragmatic-coding (always), context-management (always), repo-maintenance (always), testing (always), project-scaffolding (keyword "create"), web-ui (keyword "menu")

- Models served: without EVA claude-sonnet-5-5; with EVA claude-sonnet-5-5

| Metric | Without EVA | With EVA | Delta | Savings |
|---|---|---|---|---|
| Tokens, all models (Claude Code, headline metric) | 16,648 | 26,170 | +9,522 | -57.2% |
| Tokens, main model only (result.usage) | 16,648 | 26,170 | +9,522 | -57.2% |
| Tokens, claude-haiku (background calls) | 0 | 0 | 0 | n/a |
| Tokens per model (input + cache read + cache write + output) | claude-sonnet-5-5 16,648 | claude-sonnet-5-5 26,170 |  |  |
| Token source | modelUsage | modelUsage |  |  |
| Cross-check inputTotal == inputSumOfTurns | MATCH (14,131) | MATCH (21,985) |  |  |
| Input tokens (main model) | 14,131 | 21,985 | +7,854 | -55.6% |
| Output tokens | 2,517 | 4,185 | +1,668 | -66.3% |
| Peak context | 8,215 | 13,245 | +5,030 | -61.2% |
| Cost (USD, Claude Code report) | 0.0398 | 0.0770 | +0.0372 | -93.6% |
| Time (ms, Claude Code report) | 17,455 | 28,119 | +10,664 | -61.1% |
| Turns | 2.0 | 7.0 | +5.0 | -250.0% |
| Tool calls | 1.0 | 6.0 | +5.0 | -500.0% |
| Files created | 1.0 | 6.0 | +5.0 | -500.0% |
| Total lines (text files) | 113.0 | 220.0 | +107.0 | -94.7% |
| Total characters | 4,825.0 | 5,303.0 | +478.0 | -9.9% |
| Lines per extension | .html 113 | (none) 5, .md 19, .html 47, .js 58, .css 91 |  |  |
| External URLs (http/https in html/js/css) | 0.0 | 0.0 | 0.0 | n/a |
| CDN-like URLs | none | none |  |  |
| Dependencies declared | 0.0 | 0.0 | 0.0 | n/a |
| README present | no | yes |  |  |
| .gitignore present | no | yes |  |  |
| Test file present | no | yes |  |  |
| Inline event handlers (html) | 0.0 | 0.0 | 0.0 | n/a |
| Semantic elements (nav, main, button, label) | 3.0 | 3.0 | 0.0 | 0.0% |
| Slop findings | 0.0 | 0.0 | 0.0 | n/a |
| Slop locations | none | none |  |  |
| Avg review score (.js/.ts/.mjs) | n/a | 100.0 | n/a | n/a |
| Prompt chars | 273 | 8,295 | +8,022 | -2938.5% |
| Prompt lines | 1 | 130 | +129 | -12900.0% |
| node --test (executes generated code; Claude had no shell during the build, so it could not run tests itself) | not run | PASS: tests 5, pass 5, fail 0, exit 0 |  |  |

- tokensAllModels: paired difference (without - with) -9,522.0000, relative savings -57.2% (n=1: no confidence interval), n=1
- timeMs: paired difference (without - with) -10,664.0000, relative savings -61.1% (n=1: no confidence interval), n=1
- costUsd: paired difference (without - with) -0.0372, relative savings -93.6% (n=1: no confidence interval), n=1
- totalLines: paired difference (without - with) -107.0000, relative savings -94.7% (n=1: no confidence interval), n=1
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
  index.html
  nav-toggle.js
  nav-toggle.test.js
  styles.css
```

<details><summary>Run 1: final answer without EVA</summary>

```
I created `index.html` in the working directory. I haven't opened it in a browser, so the layout and the toggle are untested.

- **Wide screens (above 700px):** the five links (Home, Menu, About, Reservations, Contact) sit in a horizontal bar. The bar stays fixed to the top as you scroll.
- **Narrow screens (700px and below):** the links collapse behind a hamburger button. The button turns into an X when the menu is open.
- **Menu behavior:** the menu closes when you pick a link, press Escape, or widen the window.
- **Accessibility:** the button sets `aria-expanded` and `aria-controls`. Its hidden label switches between "Menu" and "Close menu", and keyboard focus is visible.
- **Sections:** each link jumps to a short placeholder section with smooth scrolling. The link for the section you're viewing is highlighted.

It's one self-contained file with no dependencies. The brand name "Restaurant" is a placeholder you can change.
```
</details>
<details><summary>Run 1: final answer with EVA</summary>

```
The navigation is built, but I haven't run anything. This session had no shell tool, so I couldn't run `eva context`, `node --test` or open the page in a browser.

On screens narrower than 48rem, the links sit behind a "Menu" button. The button sets `aria-expanded`. The menu also closes when you click a link, press Escape (focus returns to the button), or widen the window past 48rem. On wide screens the links show in a row and the button is hidden. The five placeholder sections have short real copy.

I added no extras beyond that. The only logic worth testing is the open/close state function, so I tested just that. The DOM wiring has no test.

**Files created**
- `index.html`: header, `<nav>`, toggle button and five sections inside `<main>`
- `styles.css`: layout, focus outlines and the 48rem breakpoint
- `nav-toggle.js`: the state function plus the event listeners
- `nav-toggle.test.js`: 5 checks (toggle both ways, close, unknown action throws)
- `README.md`
- `.gitignore`

**Run:** open `index.html` in a browser.
**Test:** `node --test` (Node 18 or later, no install).
```
</details>

- Pooled over all pairs:
- tokensAllModels: paired difference (without - with) -11,244.0000, relative savings -67.8% (95% CI -203.2% to 67.5%), n=2
- timeMs: paired difference (without - with) -15,887.0000, relative savings -93.2% (95% CI -500.6% to 314.3%), n=2
- costUsd: paired difference (without - with) -0.0491, relative savings -125.2% (95% CI -526.3% to 275.9%), n=2
- totalLines: paired difference (without - with) -122.0000, relative savings -98.1% (95% CI -141.2% to -54.9%), n=2
- filesCreated: paired difference (without - with) -5.0000, relative savings -500.0% (95% CI -500.0% to -500.0%), n=2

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
