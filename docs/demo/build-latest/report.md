# EVA build comparison

## calculator

Task: Build a simple calculator web page with an on-screen keypad: a display, digits 0-9, a decimal point, the operators + - * /, equals, and clear. It must also work from the keyboard and show an error instead of crashing on division by zero.

- Routed model: claude-sonnet-5-5 (tier medium); reasons: medium keyword(s): build
- Refined prompt: 8254 chars, 130 lines; instructions: unslop (always), pragmatic-coding (always), context-management (always), repo-maintenance (always), testing (always), project-scaffolding (keyword "build"), web-ui (keyword "page")

No measured comparison yet: run eva build --live

## restaurant-menu

Task: Create a responsive navigation menu for a restaurant website with links to Home, Menu, About, Reservations and Contact. On narrow screens it collapses behind a menu toggle button. Build only the navigation plus one short placeholder section per link; no other site content.

- Routed model: claude-sonnet-5-5 (tier medium); reasons: medium keyword(s): build, create
- Refined prompt: 8295 chars, 130 lines; instructions: unslop (always), pragmatic-coding (always), context-management (always), repo-maintenance (always), testing (always), project-scaffolding (keyword "create"), web-ui (keyword "menu")

No measured comparison yet: run eva build --live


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
