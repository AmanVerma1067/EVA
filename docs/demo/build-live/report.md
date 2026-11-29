# EVA build comparison

## calculator

Task: Build a simple calculator web page with an on-screen keypad: a display, digits 0-9, a decimal point, the operators + - * /, equals, and clear. It must also work from the keyboard and show an error instead of crashing on division by zero.

- Routed model: claude-sonnet-5-5 (tier medium); reasons: medium keyword(s): build
- Refined prompt: 8254 chars, 130 lines; instructions: unslop (always), pragmatic-coding (always), context-management (always), repo-maintenance (always), testing (always), project-scaffolding (keyword "build"), web-ui (keyword "page")

- Models served: without EVA claude-fable-5-2; with EVA claude-sonnet-5-5
- NOTE: with-EVA side used the routed model claude-sonnet-5-5; baseline used Claude Code's default claude-fable-5-2; per-token comparison mixes prompt and model effects; rerun with --model <id> to isolate

| Metric | Without EVA | With EVA | Delta | Savings |
|---|---|---|---|---|
| Tokens, all models (Claude Code, headline metric) | 28,998 | 28,776 | -222 | 0.8% |
| Tokens, main model only (result.usage) | 28,998 | 28,776 | -222 | 0.8% |
| Tokens, claude-haiku (background calls) | 0 | 0 | 0 | n/a |
| Tokens per model (input + cache read + cache write + output) | claude-fable-5-2 28,998 | claude-sonnet-5-5 28,776 |  |  |
| Token source | modelUsage | modelUsage |  |  |
| Cross-check inputTotal == inputSumOfTurns | MATCH (21,699) | MATCH (23,422) |  |  |
| Input tokens (main model) | 21,699 | 23,422 | +1,723 | -7.9% |
| Output tokens | 7,299 | 5,354 | -1,945 | 26.6% |
| Peak context | 14,368 | 14,670 | +302 | -2.1% |
| Cost (USD, Claude Code report) | 0.4243 | 0.0982 | -0.3260 | 76.8% |
| Time (ms, Claude Code report) | 68,717 | 36,208 | -32,509 | 47.3% |
| Turns | 2.0 | 9.0 | +7.0 | -350.0% |
| Tool calls | 1.0 | 8.0 | +7.0 | -700.0% |
| Files created | 1.0 | 8.0 | +7.0 | -700.0% |
| Total lines (text files) | 376.0 | 257.0 | -119.0 | 31.6% |
| Total characters | 10,393.0 | 6,940.0 | -3,453.0 | 33.2% |
| Lines per extension | .html 376 | (none) 4, .md 27, .js 121, .html 35, .json 9, .css 61 |  |  |
| External URLs (http/https in html/js/css) | 0.0 | 0.0 | 0.0 | n/a |
| CDN-like URLs | none | none |  |  |
| Dependencies declared | 0.0 | 0.0 | 0.0 | n/a |
| README present | no | yes |  |  |
| .gitignore present | no | yes |  |  |
| Test file present | no | yes |  |  |
| Inline event handlers (html) | 0.0 | 0.0 | 0.0 | n/a |
| Semantic elements (nav, main, button, label) | 19.0 | 18.0 | -1.0 | 5.3% |
| Slop findings | 0.0 | 0.0 | 0.0 | n/a |
| Slop locations | none | none |  |  |
| Avg review score (.js/.ts/.mjs) | n/a | 97.3 | n/a | n/a |
| Prompt chars | 237 | 8,254 | +8,017 | -3382.7% |
| Prompt lines | 1 | 130 | +129 | -12900.0% |
| node --test (executes generated code; Claude had no shell during the build, so it could not run tests itself) | not run | PASS: tests 10, pass 10, fail 0, exit 0 |  |  |

- tokensAllModels: paired difference (without - with) 222.0000, relative savings 0.8% (n=1: no confidence interval), n=1
- timeMs: paired difference (without - with) 32,509.0000, relative savings 47.3% (n=1: no confidence interval), n=1
- costUsd: paired difference (without - with) 0.3260, relative savings 76.8% (n=1: no confidence interval), n=1
- totalLines: paired difference (without - with) 119.0000, relative savings 31.6% (n=1: no confidence interval), n=1
- filesCreated: paired difference (without - with) -7.0000, relative savings -700.0% (n=1: no confidence interval), n=1

### Generated files

Run 1 without EVA:

```
  index.html
```

Run 1 with EVA:

```
  .gitignore
  README.md
  app.js
  calculator.js
  calculator.test.js
  index.html
  package.json
  style.css
```

<details><summary>Run 1: final answer without EVA</summary>

```
The calculator is built as a single self-contained file, `index.html` in the working directory; open it in any browser to use it. I have not run it in a browser, so it is untested beyond my own read-through of the logic.

- **Keypad:** display, digits 0–9, decimal point, `+ − × ÷`, equals and clear.
- **Keyboard:** `0`–`9`, `.`, `+`, `-`, `*`, `/`, `Enter` or `=` for equals, and `Esc`, `Delete` or `C` to clear.
- **Division by zero:** the display shows "Cannot divide by zero" in red. Typing a digit or pressing clear starts a fresh calculation.

It evaluates as you go, like a pocket calculator, so `2 + 3 * 4` gives 20 rather than 14 — there is no operator precedence.

Beyond what you asked for, I added:
- a backspace key (on screen and `Backspace`)
- a small line above the display showing the calculation in progress
- `x` as an alias for multiply and `,` for the decimal point
- a "Number too large" error on overflow
- rounding to 12 significant digits, so `0.1 + 0.2` shows `0.3`
```
</details>
<details><summary>Run 1: final answer with EVA</summary>

```
The calculator is written, but I haven't run it or its tests. This session has no shell tool, so `node --test` was not executed, and I didn't run `eva context` or open the page in a browser either.

Two things differ from what you specified:
- **No `<nav>`:** a calculator keypad isn't navigation, so the page uses `<main>`, `<section aria-label="Keypad">` and `<button>`.
- **Left to right:** chained operations evaluate left to right, so `2+3*4` gives 20.

Not built, since you didn't ask for them: negative number entry, backspace and percent.

Files created, all in the working directory:
- `index.html`: page structure, display and keypad.
- `style.css`: layout, visible focus, narrow-screen sizing.
- `app.js`: connects button clicks and key presses to the logic.
- `calculator.js`: calculator logic, including the division-by-zero "Error" state.
- `calculator.test.js`: checks for the logic in `calculator.js`.
- `package.json`: sets `"type": "module"` and the `npm test` script.
- `.gitignore`
- `README.md`

To run it, serve the folder with `python3 -m http.server 8000` and open http://localhost:8000. A plain `file://` open won't work because the page loads ES modules. To check the logic, run `node --test`.
```
</details>

## restaurant-menu

Task: Create a responsive navigation menu for a restaurant website with links to Home, Menu, About, Reservations and Contact. On narrow screens it collapses behind a menu toggle button. Build only the navigation plus one short placeholder section per link; no other site content.

- Routed model: claude-sonnet-5-5 (tier medium); reasons: medium keyword(s): build, create
- Refined prompt: 8295 chars, 130 lines; instructions: unslop (always), pragmatic-coding (always), context-management (always), repo-maintenance (always), testing (always), project-scaffolding (keyword "create"), web-ui (keyword "menu")

- Models served: without EVA claude-fable-5-2; with EVA claude-sonnet-5-5
- NOTE: with-EVA side used the routed model claude-sonnet-5-5; baseline used Claude Code's default claude-fable-5-2; per-token comparison mixes prompt and model effects; rerun with --model <id> to isolate

| Metric | Without EVA | With EVA | Delta | Savings |
|---|---|---|---|---|
| Tokens, all models (Claude Code, headline metric) | 29,136 | 40,037 | +10,901 | -37.4% |
| Tokens, main model only (result.usage) | 29,136 | 40,037 | +10,901 | -37.4% |
| Tokens, claude-haiku (background calls) | 0 | 0 | 0 | n/a |
| Tokens per model (input + cache read + cache write + output) | claude-fable-5-2 29,136 | claude-sonnet-5-5 40,037 |  |  |
| Token source | modelUsage | modelUsage |  |  |
| Cross-check inputTotal == inputSumOfTurns | MATCH (21,796) | MATCH (35,615) |  |  |
| Input tokens (main model) | 21,796 | 35,615 | +13,819 | -63.4% |
| Output tokens | 7,340 | 4,422 | -2,918 | 39.8% |
| Peak context | 14,456 | 13,667 | -789 | 5.5% |
| Cost (USD, Claude Code report) | 0.4273 | 0.0822 | -0.3451 | 80.8% |
| Time (ms, Claude Code report) | 63,080 | 30,793 | -32,287 | 51.2% |
| Turns | 2.0 | 8.0 | +6.0 | -300.0% |
| Tool calls | 1.0 | 7.0 | +6.0 | -600.0% |
| Files created | 1.0 | 6.0 | +5.0 | -500.0% |
| Total lines (text files) | 447.0 | 202.0 | -245.0 | 54.8% |
| Total characters | 12,927.0 | 5,010.0 | -7,917.0 | 61.2% |
| Lines per extension | .html 447 | (none) 4, .md 19, .html 47, .js 47, .css 85 |  |  |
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
| node --test (executes generated code; Claude had no shell during the build, so it could not run tests itself) | not run | PASS: tests 4, pass 4, fail 0, exit 0 |  |  |

- tokensAllModels: paired difference (without - with) -10,901.0000, relative savings -37.4% (n=1: no confidence interval), n=1
- timeMs: paired difference (without - with) 32,287.0000, relative savings 51.2% (n=1: no confidence interval), n=1
- costUsd: paired difference (without - with) 0.3451, relative savings 80.8% (n=1: no confidence interval), n=1
- totalLines: paired difference (without - with) 245.0000, relative savings 54.8% (n=1: no confidence interval), n=1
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
  nav.js
  nav.test.js
  styles.css
```

<details><summary>Run 1: final answer without EVA</summary>

```
The navigation is built as a single self-contained file, `index.html`, with no dependencies — open it in a browser to try it. I haven't loaded it in a browser myself, so it is untested.

- **Wide screens:** a sticky header bar with the five links in a row; Reservations is styled as a highlighted button.
- **Narrow screens (below 768px):** the links collapse behind a "Menu" toggle button that opens a dropdown panel. The panel closes when you pick a link, press Escape, or click outside it.
- **Current section:** the link for the section in view is highlighted as you scroll.
- **Placeholder sections:** Home, Menu, About, Reservations and Contact each have a heading and one line of placeholder text.
- **Without JavaScript:** the links stay visible, stacked under the brand name, instead of being hidden behind a toggle that can't open.

The restaurant name "Olive & Ember" is a placeholder I made up; swap it in the `<title>`, the header brand link and the Home heading.
```
</details>
<details><summary>Run 1: final answer with EVA</summary>

```
The navigation and its five placeholder sections are built, but I haven't run `node --test` or opened the page in a browser. I had no shell in this session, so the tests are unrun. For the same reason I couldn't run `eva context` first. The directory was empty, so there was nothing to search.

Below 48rem the links sit behind a "Menu" button. The button sets `aria-expanded`, and CSS shows or hides the list from that. Clicking a link or pressing Escape closes the menu, and Escape returns focus to the button. With JavaScript off, the menu stays collapsed on narrow screens.

I skipped everything else, such as a booking form, menu items and images.

Files created:
- `index.html`: header, nav, and one short section each for Home, Menu, About, Reservations and Contact.
- `styles.css`: layout with flex and a media query, plus a visible focus outline.
- `nav.js`: the toggle, close-on-link and Escape handling.
- `nav.test.js`: checks the five links are in order, every link has a matching section, section ids are unique, and the button controls the list.
- `README.md`
- `.gitignore`

To run it, open `index.html` in a browser. To run the checks, use `node --test` in that directory. It needs Node 18 or later and no install.
```
</details>

- Pooled over all pairs:
- tokensAllModels: paired difference (without - with) -5,339.5000, relative savings -18.3% (95% CI -260.9% to 224.2%), n=2
- timeMs: paired difference (without - with) 32,398.0000, relative savings 49.2% (95% CI 24.6% to 73.9%), n=2
- costUsd: paired difference (without - with) 0.3356, relative savings 78.8% (95% CI 53.9% to 103.7%), n=2
- totalLines: paired difference (without - with) 182.0000, relative savings 43.2% (95% CI -103.9% to 190.4%), n=2
- filesCreated: paired difference (without - with) -6.0000, relative savings -600.0% (95% CI -1870.6% to 670.6%), n=2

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
