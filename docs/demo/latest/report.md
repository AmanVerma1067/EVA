# EVA vs no EVA

Repo `/Users/aman/Major/EVA`, model `claude default`, generated 2026-11-29T18:41:34.984Z. Machines: offline only, no live runs.

## Headline numbers

| Metric | Value | Basis | Detail |
|---|---|---|---|
| Measured comparison | **No measured comparison yet: run `eva demo --live`** | MEASURED | offline report: only exact counts below |
| EVA prep time | **43 to 155 ms** | MEASURED | wall time to build the pack, per task |
| EVA pack size (characters) | **19,704 to 26,501** | EXACT COUNT | 426 to 601 lines, from 6 to 20 files; per task |
| Repo source size (characters) | **1,308,774** | EXACT COUNT | 32,765 lines in 163 indexed source files |
| Deletable dead code | **24 LOC** | EXACT COUNT | 328 findings in 104 files |
| Duplicated code | **888 LOC** | EXACT COUNT | 83 duplicate blocks |
| Average review score (EVA rubric) | **86.9/100** | MEASURED | 104 source files, EVA's own AST-based rubric |
| Quality gate | **PASS** | MEASURED | tests not run (use --tests) |

## Exact counts per task

| Task | EVA prep time | Pack characters (exact) | Pack lines (exact) | Pack files | Pack tokens (exact, measured) |
|---|---|---|---|---|---|
| explain-audit-chain | 155 ms | 19,704 | 426 | 6 | - |
| bugfix-sensitive-approval | 59 ms | 26,501 | 599 | 20 | - |
| feature-docker-ps-tool | 44 ms | 23,693 | 510 | 10 | - |
| feature-date-picker | 43 ms | 24,490 | 601 | 10 | - |
| improve-policy-risk | 44 ms | 22,399 | 583 | 7 | - |

## YAGNI decisions

| Task | Rung | Decision |
|---|---|---|
| Add a READ-risk tool that lists running docker containers | CODEBASE_REUSE | REUSE |
| Add a reminder date picker to the web UI | NATIVE_PLATFORM | PLATFORM |

## Repo-level

- dead code (exact count): 24 deletable LOC (imports 3, locals 11, params 0, unused exports 10)
- duplicates (exact count): 888 LOC in 83 blocks
- review score (EVA's own rubric): avg 86.9/100 over 104 files; worst: core/planner/AgentBrain.ts 10, src/index.ts 40, core/context/ASTSymbolParser.ts 45, src/cli.ts 45, core/orchestrator/EnvironmentInspector.ts 46
- quality gate: PASS (typecheck ok, code-review ok, secret-scan ok, dead-code ok, duplicates ok)

## Method

- Source of truth: Claude Code's own usage reports (Claude's real tokenizer). No token count in this report is calculated from characters, and no baseline agent is simulated.
- Flags, identical for every run on both sides and both machines: `claude -p <prompt> --output-format stream-json --verbose --no-session-persistence --restricted --strict-mcp-config --tools Read,Grep,Glob [--model <m>]`. cwd = the repo, stdin closed, prompt passed as an argument, per-run timeout 5 min. --restricted ignores user/project settings (no hooks or plugins), --strict-mcp-config loads no MCP servers.
- WITHOUT EVA prompt = the task prompt alone. WITH EVA prompt = the task prompt + blank line + the EVA context pack. The two prompts differ only by the pack.
- Per run: inputTotal = usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens (from result.usage; total input tokens processed across all turns, independent of caching).
- Per run: tokensTotal = inputTotal + usage.output_tokens.
- Per run: peakContext = max over unique assistant messages of (input_tokens + cache_creation_input_tokens + cache_read_input_tokens), the largest context window occupancy in any single turn. Assistant events are deduplicated by message.id (last usage kept). If modelUsage[model].contextWindow is reported, peakContextPct = peakContext / contextWindow x 100.
- Per run: firstTurnInput = the same sum for the first unique assistant message. costUsd = total_cost_usd, timeMs = duration_ms, turns = num_turns, toolCalls = count of tool_use blocks across unique assistant messages.
- A run is valid only if is_error is false and inputTotal > 0. Invalid runs are listed and excluded from every statistic (with their pair partner).
- Exact pack size in tokens: for a pair whose two prompts differ ONLY by the EVA context block, packTokensExact = firstTurnInput(with EVA) - firstTurnInput(without EVA). Reported per pair, with mean and range per task.
- Pairing: pair r of task i = run r without EVA and run r with EVA. On a single machine the side that runs first alternates every run (run 1 without first), recorded per pair.
- Statistics (core/evaluation/Stats.ts), per metric: difference d_r = without_r - with_r; savings p_r = (1 - with_r / without_r) x 100 per pair; ratio-of-sums savings = (1 - sum(with) / sum(without)) x 100. Mean, sample standard deviation (n - 1 denominator), standard error = SD / sqrt(n), 95% confidence interval = mean +/- t(0.975, n - 1) x SE, with t from the standard Student-t table (between table rows the next lower df is used: slightly wider, conservative). Significant = the 95% CI excludes 0. With n = 1 the value is shown with "no confidence interval". Overall rows pool all valid pairs across tasks (savings % is scale-free; the pooled means are dominated by larger tasks).
- Exact counts: characters = JavaScript string length of the text; lines = newline-separated lines (a trailing newline adds none). EVA pack files = distinct files with code in the pack (repo-map lines excluded). Repo source = indexed source files (ts/js/py/go/java/rb, up to 300KB each). EVA prep time is wall-clock milliseconds.
- Answer quality is NOT scored automatically. Compare the saved answers side by side in the HTML report and judge them yourself.
- Repo-level: dead code = TypeScript unused diagnostics plus unimported exports; duplicates = repeated code blocks; review score = EVA's own AST-based CodeReviewAuditor rubric over non-test files (not an external standard); quality gate = EVA QualityGate (tests only with --tests).
