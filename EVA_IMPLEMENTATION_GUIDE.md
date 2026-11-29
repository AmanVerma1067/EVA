# EVA Implementation Guide

This guide explains what EVA does, how it is built, how to run it on a Mac, how to use it on real work, how to run the with-EVA versus without-EVA demos, and how to defend every number.

Every number below is an exact count, a measurement, or exact arithmetic on measurements. Each one names its source file or command and its date (2026-11-29 or 2026-11-30), or is marked "example". Counts that depend on the working tree (dead code, duplicates, gate) change with every edit; re-run the command before you quote them.

## Contents

1. [What EVA is](#1-what-eva-is)
2. [Install and setup](#2-install-and-setup)
3. [Architecture](#3-architecture)
4. [Command reference](#4-command-reference)
5. [The instructions folder](#5-the-instructions-folder)
6. [Prompt refinement and eva prompt test](#6-prompt-refinement-and-eva-prompt-test)
7. [Model routing](#7-model-routing)
8. [Context engine](#8-context-engine)
9. [Code quality](#9-code-quality)
10. [Workflows](#10-workflows)
    - [10.1 Design a new project](#101-design-a-new-project)
    - [10.2 Find nonsense and redundant code](#102-find-nonsense-and-redundant-code)
    - [10.3 Restructure the repo safely](#103-restructure-the-repo-safely)
    - [10.4 Weekly review](#104-weekly-review)
    - [10.5 Status report reference](#105-status-report-reference)
11. [Security model](#11-security-model)
12. [The demo](#12-the-demo)
    - [12.1 eva build: generation comparison](#121-eva-build-generation-comparison)
    - [12.2 eva demo: context-pack comparison](#122-eva-demo-context-pack-comparison)
    - [12.3 Ten-minute talk track](#123-ten-minute-talk-track)
    - [12.4 Offline fallback](#124-offline-fallback)
13. [How every number is computed](#13-how-every-number-is-computed)
14. [Testing](#14-testing)
15. [Troubleshooting](#15-troubleshooting)
16. [Known limitations and next steps](#16-known-limitations-and-next-steps)

---

## 1. What EVA is

EVA is a local-only, permission-driven AI layer for developers on macOS. It sits between you and a coding agent (Claude Code, or a local Ollama model) and does three jobs:

1. **Context.** It builds a small, ranked slice of your repo for a task, so the agent does not read whole files.
2. **Quality.** It reviews code, finds dead and duplicated code, runs a YAGNI check before anyone writes new code, and turns a short request into a checkable prompt. It blocks commits that make the code worse.
3. **Safety.** Every action goes through a policy engine. Risky actions need a human yes. Everything is written to a tamper-evident audit log.

### The problems

| Problem | What happens without EVA | What EVA does |
|---|---|---|
| Context tax | The agent greps, then reads whole files. Most of those tokens are irrelevant. | Index the repo with the TypeScript compiler, rank symbols for the task, send only the top symbols plus signatures of what they depend on. |
| Over-engineering | Agents add helpers, abstractions, files and dependencies for things that already exist or were not asked for. | YAGNI ladder and a refined prompt with constraints, acceptance criteria and an out-of-scope list. |
| Unsafe agents | An agent runs shell commands or edits files with no human check and no record. | Four risk tiers, human approval for SENSITIVE and CRITICAL tools, hash-chained audit log. |

### The local-only principle

EVA runs on one laptop, for one user. The security design depends on that:

- The web server and the WebSocket gateway bind to `127.0.0.1` only. Config rejects any other host.
- They also reject any request whose `Host` or `Origin` header is not loopback. This blocks DNS rebinding and cross-site requests from a browser.
- Nothing is sent to any EVA cloud service. The only network traffic is what you start yourself: Claude Code (your own login) and an optional local Ollama on `127.0.0.1:11434`.

Because nothing listens on a network interface, there is no remote attacker to authenticate against. Section 11 lists what this does and does not protect.

### Current status

| Kind | What | Value and source |
|---|---|---|
| Measured live, once | Generation comparison (`eva build --live --runs 1`, 2 tasks, both sides), recorded in `docs/demo/build-latest/report.md` (live run 2026-11-29, re-rendered 2026-11-29T19:17Z from saved raw streams) | All-model tokens: calculator EVA +22.9% (more), menu EVA -25.3% (fewer). Pooled +1.2%, 95% interval -305% to +307.5%, n=2: **not statistically established.** Section 12.1. |
| Measured live, once | Cost and time of the same run | Calculator $0.2693 vs $0.0732, menu $0.5157 vs $0.0742. Mixes the prompt effect and the model effect (sides ran different models). Section 12.1. |
| Exact count | What each side generated: files, lines, characters, README, .gitignore, tests | Same report. Generated tests pass: 6/6 and 4/4 (run with `--run-tests`). |
| Exact count | Repo quality figures, 2026-11-30 | 25 deletable dead-code LOC in 377 findings (`eva deadcode`); 870 duplicated LOC in 83 blocks (`eva dupes`); `core/planner/AgentBrain.ts` scores 10/100 (`eva review`); gate PASS (`eva gate`). Section 10.2. |
| Exact count | Test suite | 61 files, 435 tests pass, gate passes (2026-11-30, run by the project owner). Section 14. |
| Not yet measured | Context-pack comparison (`eva demo --live`) | Never run live. `docs/demo/latest/` is the offline report of 2026-11-29. |
| Not yet measured | Same-model prompt effect (Run B), repeated runs for intervals (`--runs 3`) | Section 12.1 gives the commands. |
| Not yet measured | Answer quality scoring | Only code-shape counts are automatic. A human compares the outputs. |
| Not built | Structure map, code-smell detection beyond dead code and duplicates, written design step | Section 16. |

---

## 2. Install and setup

### Requirements

- macOS (Apple Silicon or Intel).
- Node.js 22. Check with `node -v`. (The dev Mac runs v22.23.2.)
- Xcode Command Line Tools, so `clang` can compile the voice and OCR binaries: `xcode-select --install`.
- Git.
- Claude Code CLI, logged in (for `--live` runs, `eva tokens measure` and the LLM planner).
- Optional: Ollama, for a fully local planner.

### Steps

```bash
git clone https://github.com/AmanVerma1067/EVA.git
cd EVA
npm ci
npm run build
npm run cli -- setup
npm run doctor
```

`npm run build` compiles TypeScript to `dist/`. `setup` creates the private workspace at `~/Library/Application Support/EVA/` with mode 700. `doctor` runs 11 checks. Run every npm command from the EVA folder (`~/Major/EVA`), not from its parent; see section 15.

Real `eva doctor` summary, 2026-11-30: `Summary: 11 passed, 0 warnings, 0 failed.` On this Mac it also reports "Capability Permissions 1/12 capabilities active" and "Claude Code CLI: available; Ollama: NOT RUNNING".

`doctor` shows that the Claude Code binary exists. It does not prove the login is valid.

### Optional: the `eva` command

```bash
npm link
eva help
```

Without `npm link`, use `npx tsx src/cli.ts <command>` (runs from source) or `npm run -s cli -- <command>` everywhere this guide says `eva <command>`. The `eva` binary (`bin/eva`) needs `dist/`, so run `npm run build` first.

### Claude Code login

```bash
claude
# inside the Claude Code prompt:
/login
```

Do this on every laptop that will run Claude Code. Confirm with `claude -p "say ok"`.

**Cost warning.** If you log in with an API key or API billing, every `--live` command and `eva tokens measure` spends real money. The one live `eva build --live --runs 1` run on 2026-11-29 cost about $0.93 in total (arithmetic in section 12.1). Commands without `--live` make no Claude calls.

### Optional: Ollama

```bash
brew install ollama
ollama serve &
ollama pull llama3.2     # any model you like
eva ollama status
```

Set `EVA_OLLAMA_MODEL` to choose the model for the planner. Ollama is not needed for the demos.

---

## 3. Architecture

### Request flow

```mermaid
flowchart TD
    In[Input: typed text, voice, eva ask, eva run] --> Plan{Planner}
    Plan -->|rules match| Steps[Plan: list of tool steps]
    Plan -->|clause not understood| LLM[Local LLM: Claude Code CLI or Ollama]
    LLM --> Val[Validate against the tool zod schema]
    Val --> Steps
    Steps --> Router[ToolRouter.dispatch]
    Router --> Schema[Input schema validation]
    Schema --> Policy[PolicyEngine.evaluate]
    Policy -->|DENY| Rej[Rejected and audited]
    Policy -->|READ or NORMAL| Tool
    Policy -->|SENSITIVE or CRITICAL| Appr[Human approval y/N in the shell]
    Appr -->|no| Rej
    Appr -->|yes: one-time token| Tool[Tool.execute]
    Tool --> Ver[Tool.verify]
    Ver --> Audit[AuditLogger: hash-chained record]
    Rej --> Audit
```

Key points:

- The planner uses rules first. Compound goals are split into clauses. Only a clause the rules cannot parse goes to a local LLM.
- Every LLM-proposed step is validated against the target tool's zod schema. Then it still goes through the PolicyEngine. The LLM cannot bypass policy.
- The ToolRouter writes an audit record at each state: REQUESTED, REJECTED, and later states for execution and verification.
- `verify()` is a separate check after `execute()`. It looks for evidence that the action really happened.

### Context engine pipeline

```mermaid
flowchart LR
    Repo[git ls-files] --> Parse[Parse: TS compiler AST for ts/js, regex for py/go/java/rb]
    Parse --> Cache[(Index cache keyed by mtime and size)]
    Cache --> Rank[tf-idf rank symbols against the task]
    Rank --> Pack[Pack: full source of top symbols]
    Pack --> Sigs[Signatures of dependencies]
    Sigs --> Map[Repo map]
    Map --> Out[Context pack under a token budget]
```

### Main modules

| Area | Path | What it does |
|---|---|---|
| CLI | `src/cli.ts`, `bin/eva` | All `eva` commands. `bin/eva` runs the compiled `dist/src/cli.js`. |
| Runtime and shell | `src/index.ts` | `createEvaRuntime`, tool registration, interactive shell, `askOperatorApproval`. |
| Web server | `src/server.ts` | Local web UI. Loopback only. |
| Tool contract | `core/tools/ToolContract.ts` | Interface every tool implements. |
| Tool registry and router | `core/tools/ToolRegistry.ts`, `core/tools/ToolRouter.ts` | Lookup, schema validation, policy, execution, audit. |
| Policy | `security/policy/PolicyEngine.ts` | Risk tiers, forbidden command patterns, approval tokens. |
| Loopback guard | `security/policy/LoopbackGuard.ts` | Host and Origin checks, bind check. |
| Audit log | `security/audit/AuditLogger.ts` | Hash-chained JSONL log, `verifyAuditFile`. |
| Capability gates | `security/permissions/CapabilityPermissions.ts` | 12 named capabilities, grant and revoke, TTL. |
| Pairing | `security/pairing/DevicePairingManager.ts` | Device pairing codes and tokens for the companion gateway. |
| Planner | `core/planner/AgentBrain.ts`, `core/planner/LLMPlanner.ts` | Rules plus LLM fallback, approval handling, execution loop. |
| Providers and routing | `core/providers/ProviderProbe.ts`, `AIRouter.ts`, `ModelRegistry.ts`, `ModelRouting.ts`, `RoutingCli.ts` | Real probes for Claude Code CLI and Ollama; task-to-model routing (section 7). |
| Context engine | `core/context/RepoContextEngine.ts`, `ASTSymbolParser.ts`, `RepoIndexer.ts`, `RepoDiffContext.ts` | Index, rank, pack, diff mode. |
| Token budget | `core/context/TokenBudgetRadar.ts`, `ContextPruner.ts` | Daily budget gauge, single-file symbol slices. |
| Instructions | `core/instructions/*`, `instructions/*.md` | Loader, front matter, prompt refiner, prompt tests, unslop, skill CLI (sections 5 and 6). |
| Pragmatic | `core/pragmatic/CodeReviewAuditor.ts`, `YagniDecisionLadder.ts`, `DeadCodeFinder.ts`, `DuplicateFinder.ts`, `QualityGate.ts` | Reviewer (0-100), YAGNI ladder, dead code, duplicates, quality gate (section 9). |
| Refactor | `core/refactor/SelfHealingLoop.ts`, `DiffEngine.ts` | Applies a unified-diff patch you supply, runs tests, rolls back on failure. |
| Reports | `core/reports/StatusReport.ts` | `eva skill status-report` (section 10.5). |
| Stream parser | `core/evaluation/ClaudeStream.ts` | Parses Claude Code `stream-json` output into tokens, cost, time, turns, per-model usage. Also holds the controlled flags (`buildClaudeArgs`). |
| Statistics | `core/evaluation/Stats.ts` | Paired differences, relative savings, 95% intervals. |
| Context-pack demo | `core/evaluation/DemoComparison.ts`, `DemoCli.ts`, `DemoRenderers.ts` | `eva compare` and `eva demo`, report writers. |
| Generation demo | `core/evaluation/BuildComparison.ts`, `BuildCli.ts`, `BuildMeasure.ts`, `BuildRows.ts`, `BuildRender.ts` | `eva build`: run both sides, measure generated folders, render the table. |
| Baseline script | `scripts/baseline_without_eva.mjs` | Laptop B script for `eva demo`, zero dependencies. |
| Demo tasks | `docs/demo/tasks.json` (5 context tasks), `docs/demo/build-tasks.json` (2 build tasks) | Inputs to `eva demo` and `eva build`. |
| Tools | `tools/*/` | 39 registered tools (macOS, terminal, files, git, Claude Code, context, quality). |
| Companion | `core/companion/WebSocketGateway.ts`, `EvaMobileClient.ts` | Loopback WebSocket gateway and client class. |
| Health | `core/health/EvaDoctor.ts` | `eva doctor`, 11 checks. |

### Extending EVA

#### Adding a new tool

Every tool implements `ToolContract` (`core/tools/ToolContract.ts`): `name`, `version`, `description`, `riskLevel`, `timeoutMs`, `inputSchema`, `outputSchema`, `execute`, `verify`.

Minimal example. Save as `tools/developer/DockerPsTool.ts`:

```ts
import { z } from 'zod';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ToolContract, ToolResult, ExecutionContext, VerificationResult, RiskLevel } from '../../core/tools/ToolContract.js';

const run = promisify(execFile);

const Input = z.object({}).strict();
const Output = z.object({ containers: z.array(z.string()) });
type In = z.infer<typeof Input>;
type Out = z.infer<typeof Output>;

export class DockerPsTool implements ToolContract<In, Out> {
  public readonly name = 'docker.ps';
  public readonly version = '1.0.0';
  public readonly description = 'Lists running docker containers';
  public readonly riskLevel: RiskLevel = 'READ'; // read-only, no side effects
  public readonly timeoutMs = 10000;
  public readonly inputSchema = Input;
  public readonly outputSchema = Output;

  public async execute(_p: In, _ctx: ExecutionContext): Promise<ToolResult<Out>> {
    const start = Date.now();
    try {
      const { stdout } = await run('docker', ['ps', '--format', '{{.Names}}'], { timeout: this.timeoutMs });
      return { success: true, data: { containers: stdout.split('\n').filter(Boolean) }, metrics: { durationMs: Date.now() - start, timestamp: start } };
    } catch (e) {
      return { success: false, error: { code: 'DOCKER_FAILED', message: String(e), category: 'recoverable' }, metrics: { durationMs: Date.now() - start, timestamp: start } };
    }
  }

  public async verify(_p: In, r: ToolResult<Out>): Promise<VerificationResult> {
    return r.success
      ? { verified: true, status: 'CONFIRMED', evidence: `${r.data!.containers.length} container(s) listed` }
      : { verified: false, status: 'FAILED', evidence: r.error?.message ?? 'docker ps failed' };
  }
}
```

Register it in `src/index.ts` inside `createEvaRuntime`, next to the other `registry.register(...)` lines:

```ts
import { DockerPsTool } from '../tools/developer/DockerPsTool.js';
// ...
registry.register(new DockerPsTool());
```

(Check the existing import style at the top of `src/index.ts` for the exact relative path.)

Choosing the risk level:

| Your tool... | Use |
|---|---|
| Only reads, no side effects | `READ` |
| Changes local state in a small, reversible way | `NORMAL` |
| Runs commands, writes data outside the app's own state, sends messages, changes git history, or is hard to undo | `SENSITIVE` |
| Touches credentials, security config or external distribution | `CRITICAL` |

When unsure, choose the higher tier. A new tool should be SENSITIVE until you have a reason otherwise. Then check:

```bash
npm run typecheck
eva run docker.ps '{}'
eva gate
```

The YAGNI check for this exact task found existing tools to copy from. That is the intended workflow.

#### Embedding the runtime

```ts
import { createEvaRuntime } from './dist/src/index.js';

const rt = createEvaRuntime({ voiceEnabled: false });

const out = await rt.router.dispatch({
  toolName: 'git.status',
  parameters: {},
  sessionId: 'my-session',
  deviceId: 'my-device',
  taskId: 'task-1',
  workspaceRoot: process.cwd(),
});
// out.success, out.data, out.error
```

For SENSITIVE tools, `dispatch` returns an error with code `HUMAN_APPROVAL_REQUIRED` and the request id. Your host must decide whether a human approved, call `rt.policyEngine.approve(requestId)` to get a one-time token, and call `dispatch` again with `approvalToken`. Never auto-approve in an embedding. The interactive shell's `askOperatorApproval` is the model to copy. See `core/tools/ToolRouter.ts` and `core/planner/AgentBrain.ts` for the exact shape.

Register your own tools on `rt.registry` before dispatching. Keep any server bound to `127.0.0.1` and reuse `checkLoopbackRequest`.

#### The LLM planner

`EVA_LLM_PLANNER` selects the fallback planner for clauses the rules cannot parse:

| Value | Meaning |
|---|---|
| `off` | Rules only. Unknown clauses are reported as not understood. |
| `claude` | Use the Claude Code CLI. |
| `ollama` | Use local Ollama (`EVA_OLLAMA_MODEL` picks the model). |
| `auto` | Default. Try what is available. |

```bash
EVA_LLM_PLANNER=off eva plan "open github.com in chrome and check my battery"
EVA_LLM_PLANNER=ollama EVA_OLLAMA_MODEL=llama3.2 eva plan "<a goal the rules do not know>"
```

Under tests (`VITEST` set) the planner is forced `off` unless a test injects a runner, so tests never call a real model. Each plan step shows its origin (`[rules]` or the LLM backend). LLM steps are checked against the tool's zod schema and then pass through PolicyEngine like any other step.

---

## 4. Command reference

Grouped as in `eva help` (checked 2026-11-30). Examples were run on this repo unless noted. `eva help` does not list `--work` or `--rerender`; they exist in `core/evaluation/BuildCli.ts` and `DemoCli.ts` and are listed below.

### Context and tokens

| Command | Purpose | Example |
|---|---|---|
| `eva context "<task>" [--budget N] [--out file]` | Ranked context pack on stdout. Pipe it into any agent. | `eva context "Explain how the audit log hash chain is verified"` |
| `eva tokens analyze "<task>"` | Exact characters, lines and files: EVA pack vs repo source. No token estimate. | `eva tokens analyze "Explain how the audit log hash chain is verified"` |
| `eva tokens measure "<task>" [--model m]` | Exact pack size in Claude tokens: two single-turn Claude Code calls. Needs a login; costs money on API billing. | `eva tokens measure "Explain how the audit log hash chain is verified"` |
| `eva tokens diff [--failing <file>]` | Context pack for the git diff, plus failing test output. | `eva tokens diff --failing out.txt` |
| `eva tokens [status \| budget <limit> \| prune <file> [symbol]]` | Token budget gauge, daily limit, one-symbol slices. | `eva tokens budget 500000` |
| `eva compare "<task>" [--live] [--runs N] [--model m] [--budget N]` | One task, with vs without the context pack. `--live` runs Claude Code twice per run. | `eva compare "Where is risk tier decided?"` |
| `eva demo [--live] [--runs N] [--only ids] [--tests] [--tasks f] [--baseline f] [--out dir] [--rerender]` | Context-pack report as HTML, Markdown, JSON. Offline: exact counts. `--live`: measured tokens. `--rerender`: re-parse saved raw streams, no Claude call. | `eva demo` |

`eva tokens analyze`, run 2026-11-30 on "Explain how the audit log hash chain is verified":

```text
EVA pack:          16,519 chars         369 lines  from 5 files  132 ms
Repo source:    1,472,864 chars      35,849 lines  in 187 files
Pack / repo characters: 1.12% (16519 / 1472864)
Exact tokens (Claude tokenizer): run `eva tokens measure "<task>"`.
```

### Generation demo

| Command | Purpose | Example |
|---|---|---|
| `eva build [--live] [--runs N] [--only ids] [--model m] [--run-tests] [--work dir] [--out dir] [--tasks f] [--rerender]` | Generate the calculator and the restaurant navigation menu with and without EVA; exact tokens, time, files, LOC, quality. Section 12.1. | `eva build --rerender --run-tests` (no Claude call) |

### Instructions, prompts, skills, routing

| Command | Purpose | Example |
|---|---|---|
| `eva instructions [list \| show <name> \| check]` | List, print or lint the instruction files (section 5). | `eva instructions list` |
| `eva prompt "<task>" [--no-context] [--out f]` | Refined prompt from the selected instructions (section 6). Summary on stderr, prompt on stdout. | `eva prompt "build a simple calculator web page" --no-context` |
| `eva prompt test` | Check the refiner against `instructions/prompt-tests.json`. | `eva prompt test` |
| `eva unslop [path...]` | Banned phrases in docs and code comments (section 6). | `eva unslop README.md instructions core` |
| `eva skill [list \| <name> ...]` | Run a skill (section 10.5). | `eva skill status-report --since 7d` |
| `eva route "<task>" [--role orchestrator\|worker] [--files N]` | Model tier, model and reasons (section 7). | `eva route "fix a typo in the README"` |

### Code quality and LOC

| Command | Purpose | Example |
|---|---|---|
| `eva yagni "<task>"` | YAGNI verdict (rung and decision) and reuse matches. No LOC numbers. | `eva yagni "add a CSV export of the status report"` |
| `eva deadcode` | Unused imports, locals, parameters and exports. | `eva deadcode \| head` |
| `eva dupes` | Duplicated code blocks. | `eva dupes \| head` |
| `eva gate [--tests]` | Quality gate: typecheck, review, secrets, dead code, duplicates, optional tests. | `eva gate --tests` |
| `eva review <file\|diff>` | Code review with score, complexity and secret scan. | `eva review core/planner/AgentBrain.ts` |
| `eva refactor <file> [patchFile \| --dry-run \| --goal "<label>"]` | Apply a unified-diff patch you supply, run the related tests, roll back on failure. It does not write the patch itself. | `eva refactor src/util.ts fix.patch` |
| `eva structure` | **Being added.** Module dependency graph, import cycles, orphan files, oversized modules, layering violations, split suggestions, mermaid output. Section 9. | not available until it ships |
| `eva nonsense` | **Being added.** Commented-out code, TODO/FIXME, unreachable code, constant conditions, stub functions, leftover console.log. Also a gate check. Section 9. | not available until it ships |
| `eva mode [lite\|full\|ultra\|off]` | Show or set the anti-over-engineering mode. | `eva mode full` |

### Agent

| Command | Purpose | Example |
|---|---|---|
| `eva` (or `eva shell`) | Interactive voice and text shell. Asks y/N before SENSITIVE and CRITICAL tools. | `eva` |
| `eva ask <prompt>` | One-shot goal. | `eva ask "how is my mac doing?"` |
| `eva plan "<goal>"` | Show the plan without running it. | `eva plan "open github.com in chrome and check my battery"` |
| `eva run <tool> [paramsJson]` | Run one registered tool directly. | `eva run git.status '{}'` |
| `eva models [list\|test]` | List models, probe providers. | `eva models test` |
| `eva ollama [status]` | Local Ollama status and models. | `eva ollama status` |
| `eva companion [status\|pair\|serve]` | Companion gateway. Serves on 127.0.0.1 only. | `eva companion status` |
| `eva benchmark [all\|intent\|context\|latency\|security]` | Evaluation benchmark suite. | `eva benchmark security` |

Real output of `eva plan` (the `[rules]` tag means the rule planner made the step, not an LLM):

```text
Goal: "open github.com in chrome and check my battery"
Steps:
  1. [rules] app.launch - Ensuring Google Chrome is launched for web navigation.
  2. [rules] browser.open - Opening "https://github.com" in Google Chrome.
  3. [rules] system.mac_status - Inspecting real-time macOS system health, battery, thermals, and active applications.
```

### System

| Command | Purpose | Example |
|---|---|---|
| `eva setup` | Create the private workspace. | `eva setup` |
| `eva doctor` | Environment, tool, provider and security diagnostics. | `eva doctor` |
| `eva status` | Storage, AI connection mode, authorized capabilities. | `eva status` |
| `eva permissions [list\|grant\|deny\|revoke] [CAPABILITY]` | The 12 capability gates. | `eva permissions grant FILESYSTEM_READ` |
| `eva devices [list\|revoke <id>]` | Paired devices. | `eva devices list` |
| `eva logs [--tail <n> \| clear \| verify]` | View the audit trail, clear it, verify the hash chain. | `eva logs verify` |
| `eva config [show\|get\|set]` | Inspect or update settings. | `eva config show` |
| `eva update [--check \| verify \| stage]` | Check updates, verify or stage signed packages. | `eva update --check` |
| `eva uninstall [--purge]` | Remove EVA and optionally its workspace. | `eva uninstall` |

Flag: `--verbose` shows internal logs. By default logs go to stderr, so `eva context ... | claude -p ...` pipes clean output.

---

## 5. The instructions folder

Code: `core/instructions/*`. Files: `instructions/*.md`, plus `instructions/README.md` (the format contract; the loader skips it) and `instructions/prompt-tests.json`.

An instruction file is a Markdown file with front matter:

```text
---
name: <kebab-case, same as the filename without .md>
title: <short title>
kind: guideline            # or: skill
applies: always            # or: keywords
keywords: [word, word]     # required when applies: keywords; lowercase
priority: <1-100, lower = placed earlier in the prompt>
summary: <one sentence>
command: <only for kind: skill, the built-in routine name>
---
## Rules        (5 to 15 one-line bullets)
## Checklist    (- [ ] yes/no checks)
## Examples     (optional)
```

- Only `## Rules` is inserted into prompts. It stands alone and stays under about 1,200 characters.
- `## Checklist` items become acceptance criteria in the refined prompt.
- Other sections are for humans and `eva instructions show <name>`.
- `applies: always` instructions go into every prompt. `applies: keywords` ones go in only when a keyword appears in the task as a whole word.
- `unslop` also carries a `## Banned phrases` section (section 6).

`eva instructions list`, run 2026-11-30:

```text
name                 kind       applies   priority  source  chars  lines
unslop               guideline  always    5         eva     2279   88
pragmatic-coding     guideline  always    10        eva     1557   36
context-management   guideline  always    15        eva     1346   33
repo-maintenance     guideline  always    20        eva     1261   33
testing              guideline  always    25        eva     1227   32
security             guideline  keywords  30        eva     1438   35
project-scaffolding  guideline  keywords  35        eva     1616   35
web-ui               guideline  keywords  40        eva     1410   35
code-review          guideline  keywords  45        eva     1189   33
prompt-refinement    guideline  keywords  50        eva     1258   33
model-routing        guideline  keywords  55        eva     1335   34
status-report        skill      keywords  90        eva     1301   36

12 instructions
```

| Name | Kind | Applies | Summary |
|---|---|---|---|
| unslop | guideline | always | No filler, hype or generic text; includes the banned phrase list. |
| pragmatic-coding | guideline | always | Build the least code that works (YAGNI ladder). |
| context-management | guideline | always | Keep AI context small and high-signal. |
| repo-maintenance | guideline | always | README, .gitignore, clean commits, pinned dependencies. |
| testing | guideline | always | One runnable check per non-trivial logic, built-in runner. |
| security | guideline | keywords | Validate input, protect secrets, escape output. |
| project-scaffolding | guideline | keywords | Smallest structure that fits the project size. |
| web-ui | guideline | keywords | Semantic, accessible HTML with CSS layout and small JS. |
| code-review | guideline | keywords | Correctness, then security, then simplicity. |
| prompt-refinement | guideline | keywords | How a request becomes a checkable prompt, and how it is tested. |
| model-routing | guideline | keywords | Match tasks to model size; escalate failures. |
| status-report | skill | keywords | Exact-count report of changes in a period and their effect. |

**Override or add per project.** A target project puts files in its own `instructions/` folder. A file with the same `name` replaces the EVA one; a new `name` is added.

---

## 6. Prompt refinement and eva prompt test

`eva prompt "<task>"` builds a deterministic prompt from the task and the selected instructions. No model is called; the same task and repo give the same prompt. The summary goes to stderr and the prompt to stdout, so it pipes cleanly:

```bash
eva prompt "build a simple calculator web page" | claude -p
```

Sections: Task, Working directory, Constraints, Acceptance criteria, Out of scope, Expected output, and Repository context when the repo has source. `--no-context` drops the repository context (use it in demos on an empty folder or to show only what the instructions add). `--out f` writes to a file.

Selection: an instruction is included if it is `always`, or if one of its keywords is a whole word of the task. The unslop banned phrases are appended as one constraint line.

Real run, 2026-11-30, `eva prompt "build a simple calculator web page" --no-context`. Stderr summary:

```text
Selected 7 instructions:
  unslop  (always)
  pragmatic-coding  (always)
  context-management  (always)
  repo-maintenance  (always)
  testing  (always)
  project-scaffolding  (keyword "build")
  web-ui  (keyword "page")
Sections: Task, Working directory, Constraints, Acceptance criteria, Out of scope, Expected output
Prompt: 7962 chars, 130 lines
```

First lines of stdout (the working directory and file count depend on where you run it; a line was cut at 200 characters):

```text
# Task
build a simple calculator web page

# Working directory
/Users/aman/Major/EVA
It has 187 source files.

# Constraints
## Unslop
- Delete comments that restate the code; comment only the why, a limit, or a non-obvious constraint.
- Write plain facts. No hype or marketing words; see the banned phrase list in the full file.
- Start with the point. No intro sentences, no "here is what I did" openers.
```

`eva prompt test` checks the refiner against `instructions/prompt-tests.json`. Run 2026-11-30:

```text
PASS calculator-web-page
PASS restaurant-navigation-menu
PASS login-form-password
PASS csv-to-json
PASS review-payment-module
5 passed, 0 failed
```

### Unslop and instruction lint

`eva unslop [paths]` searches for banned phrases (the list is the `## Banned phrases` section of `instructions/unslop.md`). It checks docs (Markdown, with fenced code blocks skipped) and code comments only, never code strings or identifiers. Run 2026-11-30 on `README.md EVA_IMPLEMENTATION_GUIDE.md instructions core`:

```text
0 findings in 95 files (48 banned phrases)
```

`eva instructions check` lints the instruction files against the format in section 5. Run 2026-11-30: `12 instructions checked, 0 findings`.

---

## 7. Model routing

Code: `core/providers/ModelRouting.ts`. Commands: `eva route`, `eva models test`.

| Tier | Model |
|---|---|
| small | `claude-haiku-5-5` |
| medium | `claude-sonnet-5-5` |
| heavy | `claude-opus-5-5` |
| orchestrator (the LLM planner that splits goals into tool steps) | `claude-opus-5-5`, the best widely available |

Keyword lists, copied from the code:

- Heavy (word prefix, so "refactoring" matches): `refactor`, `architecture`, `migrate`, `security audit`, `multi-file`, `redesign`, `debug race`, `race condition`, `deadlock`, `memory leak`, `concurrency`, `performance`, `rewrite`.
- Small scope (whole words): `typo`, `spelling`, `reformat`, `what is`, `where is`.
- Medium verbs (whole words): `build`, `create`, `generate`, `implement`, `add`, `fix`.
- Small verbs (whole words): `explain`, `summarize`, `describe`, `rename`, `format`, `status`, `list`, `count`.

Precedence: heavy keywords, then small-scope words, then medium verbs, then small verbs, then default medium. Escalation: more than 8 files in scope, or more than 60,000 characters of context, escalates the task to heavy.

Overrides: env vars `EVA_MODEL_ORCHESTRATOR`, `EVA_MODEL_HEAVY`, `EVA_MODEL_MEDIUM`, `EVA_MODEL_SMALL`. A user's `--model` always wins. On a model-unavailable error the call falls down the chain (for example heavy, medium, small); an auth error never triggers a fallback. The served model is read from Claude Code's own output, not assumed.

It is wired into the LLM planner and the `claude.review_project` and `claude.complete_task` tools. Those tools now read Claude's `stream-json` output (answer, errors, usage, served model).

`eva route`, run 2026-11-30:

```text
$ eva route "build a simple calculator web page"
tier:      medium
model:     claude-sonnet-5-5
fallbacks: claude-haiku-5-5
reasons:
  - medium keyword(s): build

$ eva route "fix a typo in the README"
tier:      small
model:     claude-haiku-5-5
fallbacks: -
reasons:
  - small scope keyword(s): typo

$ eva route "refactor the entire security architecture across all modules"
tier:      heavy
model:     claude-opus-5-5
fallbacks: claude-sonnet-5-5 > claude-haiku-5-5
reasons:
  - heavy keyword(s): refactor, architecture
```

Routing is keyword-based. Run 2026-11-30: `eva route "split core/planner/AgentBrain.ts into smaller modules"` returns tier medium, reason "no keyword matched: default medium", although the task is a restructure. Include a heavy keyword such as `refactor` in the task text, or pass `--model`, when you want the heavy model.

Routing table at the end of `eva models test`, run 2026-11-30:

```text
Task routing for Claude Code runs (small -> haiku, medium -> sonnet, heavy/orchestrator -> opus):
  • small  claude-haiku-5-5   explain how the audit log works  (small keyword(s): explain)
  • medium claude-sonnet-5-5  build a simple calculator web page  (medium keyword(s): build)
  • heavy  claude-opus-5-5    refactor the policy engine and migrate all tools  (heavy keyword(s): refactor, migrate)
  • orchestrator claude-opus-5-5  (planner that splits goals into steps)
```

---

## 8. Context engine

Code: `core/context/RepoContextEngine.ts`.

### Step by step

1. **File list.** `git ls-files --cached --others --exclude-standard`. This respects `.gitignore`. It skips `node_modules`, `dist`, `build`, `.git`, `coverage`, `.next`, `.venv`, `__pycache__` and files over 300 KB.
2. **Index.** For each file, extract symbols: name, kind, exported or not, line range, signature, the identifiers its body references, and top body terms. TypeScript and JavaScript use the TypeScript compiler API (a real AST). Python, Go, Java and Ruby use regex.
3. **Cache.** The index is stored in the EVA workspace cache directory. An entry is reused when the file's mtime and size are unchanged. Unchanged files are not re-parsed. The result reports cache hits and misses.
4. **Rank.** Split the task into terms. Score every symbol by tf-idf against its name terms and body terms. Name matches count more than body matches.
5. **Pack.** In this order, under an internal token budget (default 8,000, a heuristic used only to cut the pack, never reported as a result):
   - Full source of the top symbols, up to 55% of the budget. At most 12 symbols, and only those scoring at least 30% of the top score. A very large class degrades to an outline.
   - Signatures of symbols defined elsewhere that the top symbols reference, up to 80% of the budget.
   - A compact repo map (path: top-level symbols), files with relevant symbols first, using the rest of the budget.
6. **Output.** Plain Markdown. Each item shows `path:startLine-endLine symbol`.

Real start of a pack:

```text
# EVA context pack
Query: Explain how the audit log hash chain is verified

### security/audit/AuditLogger.ts:171-185 `AuditLogger.verifyChainIntegrity`
```ts
  public verifyChainIntegrity(): boolean {
    let prev = 'GENESIS_BLOCK';
    for (const rec of this.inMemoryRecords) {
    ...
```
```

### Diff mode

`eva tokens diff` builds a pack from `git diff`, the functions that enclose the changed lines, and, with `--failing <file>`, the failing test output. Use it when you are fixing a bug or a test, not exploring.

It prints exact characters and lines of the diff pack. For its size in Claude's tokens use `eva tokens measure` on a task.

### Measuring the pack

`eva tokens analyze "<task>"` prints exact counts: pack characters, lines, files and prep time, versus repo source characters, lines and files, plus pack characters as a percentage of repo characters (exact arithmetic). `eva tokens measure "<task>"` makes two single-turn Claude Code calls (`--tools ""`) whose prompts differ only by the pack, and prints `packTokensExact = firstTurnInput(with) - firstTurnInput(without)`, the pack's exact size in Claude's tokenizer. It needs a `claude` login. In the offline report of 2026-11-29 (`docs/demo/latest/report.md`) the packs are 19,704 to 26,501 characters (426 to 601 lines, 6 to 20 files) and the repo source was 1,308,774 characters (32,765 lines, 163 files). The repo has grown since: on 2026-11-30 it is 1,472,864 characters, 35,849 lines, 187 files, and the pack for the audit-chain task is 16,519 characters (369 lines, 5 files, 1.12% of repo characters).

### Daily use

```bash
# Ask Claude Code with a ranked pack instead of letting it read files
eva context "why does login fail for expired tokens" | claude -p "why does login fail for expired tokens"

# Bigger budget for a wider task
eva context "refactor the payment flow" --budget 16000 --out pack.md

# After a failing test run
npm test > out.txt 2>&1
eva tokens diff --failing out.txt | claude -p "fix the failing test"
```

Run these from the root of the repo you are working on. See section 10.1.

### What the pack does not do

It is retrieval by keyword statistics. If the task words do not appear in the relevant code (a vague task, or code that uses different vocabulary), the pack can miss the right symbol. Raise `--budget` or add the right names to the task text.

---

## 9. Code quality

Code: `core/pragmatic/`.

### Reviewer score

`CodeReviewAuditor` parses each file with the TypeScript compiler and starts at 100. It subtracts itemised deductions, each with a rule name, a count, points (capped per rule) and a reason (see `deductions` in `core/pragmatic/CodeReviewAuditor.ts` for the rule list). Every deduction is listed, so a score can be explained. Secret scanning is separate and blocks on a hit.

The worst files are real: on this repo `core/planner/AgentBrain.ts` scores 10 out of 100.

### YAGNI ladder

`eva yagni "<task>"` walks the ladder and stops at the first rung that holds:

| Rung | Question | Result |
|---|---|---|
| 1. Necessity | Does this need to exist at all? | SKIP |
| 2. Codebase reuse | Is there already a helper or tool that does it? Search the repo. | REUSE |
| 3. Standard library | Does Node stdlib cover it? (lookup table) | STDLIB |
| 4. Native platform | Does a macOS tool cover it? (lookup table) | PLATFORM |
| 5. Installed dependency | Is a package already in `package.json` that covers it? (lookup table) | uses the installed dependency |
| 6 and 7. Minimal implementation | Otherwise, write the minimum. | MINIMAL_IMPLEMENTATION |

The output is the decision, the ladder step, the rationale, a suggested approach and the reuse matches (`file:line name`, real search hits in your repo). It prints no estimate of lines saved. The `LOC Budget` line is a guideline cap (a rule), not a measurement. From the offline report of 2026-11-29: "Add a READ-risk tool that lists running docker containers" gives rung CODEBASE_REUSE, decision REUSE; "Add a reminder date picker to the web UI" gives rung NATIVE_PLATFORM, decision PLATFORM. An earlier version also printed an estimated "lines avoided"; it was a per-category guess and was removed.

### Dead code and duplicates

- `eva deadcode`: TypeScript's own unused diagnostics (imports, locals, parameters) plus exports that no file imports. Deletable LOC counts imports, locals and exports. Unused parameters are reported but counted as 0 deletable lines.
- `eva dupes`: repeated code blocks across files, with every location listed. Informational. It does not block the gate.

Exact counts, run 2026-11-30: `eva deadcode` reports 25 deletable LOC in 377 findings across 121 files (imports 8 findings/3 LOC, locals 18/11, parameters 44/0, exports 307/11). `eva dupes` reports 870 duplicated LOC in 83 blocks across 121 files. The earlier offline report (`docs/demo/latest/report.md`, 2026-11-29T18:41:34Z) had 24 LOC / 328 findings and 888 LOC; the tree changed in between. `eva gate` prints its own dead-code line (258 findings, 10 deletable LOC on 2026-11-30) because it scans a different file set; quote the number from the command you name.

### eva structure

Placeholder: this command is being added. It reads the import graph and reports module dependencies, import cycles, files nothing imports, oversized modules, layering violations and suggested splits, with mermaid output.

Output examples are added after the first run on this repo.

### eva nonsense

Placeholder: this command is being added. It finds commented-out code, TODO/FIXME piles, unreachable code, constant conditions, stub functions that return constants and leftover `console.log`. A matching gate check blocks newly introduced commented-out or unreachable code.

Output examples are added after the first run on this repo.

### Quality gate

`eva gate` runs: typecheck, code review, secret scan, dead code, duplicates, and with `--tests` your test command.

It follows "clean as you code": it compares against `HEAD` and blocks only on problems this change introduced. Old debt is listed as "pre-existing (not blocking)". Exit code is 0 on pass and non-zero on fail, so it works in hooks and CI.

Run 2026-11-30:

```text
✓ typecheck            tsc --noEmit clean
✓ code-review          76 file(s), avg score 88/100, worst core/planner/AgentBrain.ts 10/100; pre-existing debt (not blocking): 16 file(s)
✓ secret-scan          136 file(s) scanned (test fixtures excluded), none found
✓ dead-code            258 finding(s), 10 deletable LOC (imports 0, locals 8, params 30, unused exports 220)
✓ duplicates           83 duplicate block(s), 870 duplicated LOC (informational)
✓ PASSED
```

The result depends on the working tree. Run `eva gate` before presenting. A failing gate on a tree with new problems is a normal result; it shows the gate works.

### Pre-commit hook

Save as `.git/hooks/pre-commit` and run `chmod +x .git/hooks/pre-commit`:

```bash
#!/bin/sh
# Block commits that introduce quality problems. Needs `eva` on PATH (npm link).
eva gate || {
  echo "eva gate failed. Fix the problems above or commit with --no-verify." >&2
  exit 1
}
```

### GitHub Actions step

EVA is a local tool. In CI, check out EVA next to your repo and point the gate at your code. Example (not tested in this repo):

```yaml
name: quality-gate
on: [pull_request]
jobs:
  gate:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }        # the gate compares against HEAD
      - uses: actions/checkout@v4
        with: { repository: AmanVerma1067/EVA, path: .eva-tool }
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm ci && npm ci --prefix .eva-tool && npm run build --prefix .eva-tool
      - run: node .eva-tool/bin/eva gate --tests
```
---

## 10. Workflows

Four routines, each a concrete command sequence. Figures come from this repo on 2026-11-30 unless marked "example". Run from the root of the repo you are working on.

### 10.1 Design a new project

Goal: decide what to build before building it, then build only that.

```bash
# 1. For each feature you plan, ask the YAGNI ladder first (example feature on this repo)
eva yagni "add a CSV export of the status report"
# 2. Turn the surviving request into a checkable prompt
eva prompt "build a CSV export for the status report" --out prompt.md
# 3a. Hand it to Claude Code yourself
eva prompt "<request>" | claude -p
# 3b. or let EVA run both sides and measure (costs money, section 12.1)
eva build --live --runs 1 --only calculator
# 4. Check which model the task goes to, and why
eva route "<request>"
```

What step 1 returned on 2026-11-30: decision REUSE at rung CODEBASE_REUSE, with three existing functions to build on (`core/reports/StatusReport.ts:376 buildStatusReport`, `:480 renderStatusReport`, `:500 runStatusReportCli`). The LOC budget line (15) is a guideline, not a measurement.

Write the request as a feature list. The generation demo showed why (section 12.1): "Build a simple calculator web page" produced a 19-button keypad on one side and a two-number form on the other. A request that names the features gets comparable results. `docs/demo/build-tasks.json` now uses such lists.

`eva prompt` is deterministic and calls no model. A written design step (a reviewable design document before code) is not built; see section 16.

### 10.2 Find nonsense and redundant code

```bash
eva deadcode          # unused imports, locals, parameters, exports
eva dupes             # repeated blocks
eva review core/planner/AgentBrain.ts
eva unslop README.md docs core
eva gate
```

Results on this repo, run 2026-11-30:

| Command | Result |
|---|---|
| `eva deadcode` | 25 deletable LOC in 377 findings (121 files). Most findings are exports no other file imports (307, worth 11 LOC). |
| `eva dupes` | 870 duplicated LOC in 83 blocks. The top block is the same 6-line tool error boilerplate, copied 15 times (`tools/claude/ClaudeCodeTool.ts:240-245` and 14 other places across `tools/`). A shared helper would remove most of it. |
| `eva review core/planner/AgentBrain.ts` | FAIL, 10/100. 1,703 lines (1,466 code, 97 comments), 38 functions, max cyclomatic complexity 257, 15 `any`, 3 empty `catch` blocks. |
| `eva unslop README.md instructions core` | 0 findings in 95 files (48 banned phrases). |
| `eva gate` | PASSED. AgentBrain's low score is old debt, listed as "pre-existing (not blocking)". |

Read these honestly. `dupes` and `deadcode` are counts of what a tool matched, not a judgment that deleting is safe: an unused export may be a public API. The gate passes while `AgentBrain.ts` scores 10, because the gate blocks only what a change introduces.

Commented-out code, TODO/FIXME piles, unreachable code and stub functions are the job of `eva nonsense` (section 9), which is being added.

### 10.3 Restructure the repo safely

```bash
# 1. Measure the size of the problem and what the agent would see
eva review core/planner/AgentBrain.ts
eva tokens analyze "split core/planner/AgentBrain.ts into smaller modules"
# 2. Ask an agent for a patch, giving it the ranked context, not the whole repo
eva context "refactor core/planner/AgentBrain.ts: extract handleDialogueQuery" | claude -p "write a unified diff for this; output only the diff" > fix.patch
# 3. Apply it. EVA runs the related tests and rolls back if they fail
eva refactor core/planner/AgentBrain.ts fix.patch --goal "extract handleDialogueQuery"
# 4. Check nothing new was introduced
eva gate --tests
# 5. Report what changed and how it is verified
eva skill status-report --since today
```

What is verified on 2026-11-30: step 1 gives a pack of 17,466 characters, 1.19% of the repo's 1,472,864 characters (`eva tokens analyze`). The routing note in section 7 applies: the phrase "refactor" sends the task to the heavy model, "split" does not.

`eva refactor` does not write the patch. `--goal` is a label. With no patch file, `eva refactor core/planner/AgentBrain.ts --dry-run` returns `Status: REJECTED`, "No patches or Search/Replace edits provided" (run 2026-11-30). With a patch, it snapshots the file, applies the unified diff, runs the related vitest files (or the whole suite when none are related) and restores the snapshot on failure (`core/refactor/SelfHealingLoop.ts`). Step 2 is an example: that prompt sends the pack to Claude and costs money on API billing. Review the patch before step 3.

`eva structure` (section 9), being added, is meant to suggest the splits that step 1 now leaves to you.

### 10.4 Weekly review

```bash
eva skill status-report --since 7d
eva skill status-report --since 7d --tests --out weekly.md
eva gate --tests
eva logs verify
```

Read the "How changes are verified" section first. It lists vitest file and test counts, `tsc`, the gate checks, and which test files import each changed file, so changed source with no covering test is visible. Run with `--tests`, or it says "not run". The summary block, run 2026-11-30 (generated 2026-11-29T19:00Z, uncommitted tree):

```text
- 156 file(s) changed incl. uncommitted: +14029 -1675 (98 added, 58 modified, 0 deleted, 0 renamed)
- typecheck PASS (0 error(s)); quality gate PASS (5/5 checks passed)
- tests: not run (pass --tests); 61 test file(s), 422 it( call(s) in repo
- risk flags raised: 4/5; 15 changed source file(s) have no test importing them
```

These describe that working tree at that moment. The `it(` count is a text count and differs from the vitest count (section 14); quote the vitest number.

### 10.5 Status report reference

A skill is an instruction file with `kind: skill` and a `command:` field. `eva skill` dispatches to the built-in routine named by `command` (`core/instructions/SkillCli.ts`). `eva skill list`, run 2026-11-30:

```text
status-report        status-report    Report the changes in a period and their effect on the project, using exact counts from git and tool runs.
1 skill(s). Run: eva skill <name> [args]
```

#### Usage

Reports what changed in a period and what that did to the project. Code: `core/reports/StatusReport.ts`.

Date phrases (`resolveDatePhrase`):

| Phrase | Meaning |
|---|---|
| `last sunday`, `sunday` | The most recent Sunday strictly before today, at local midnight. On a Sunday that is 7 days ago. |
| `today`, `yesterday`, `7d`, `2w`, `N days ago`, `YYYY-MM-DD` | Local midnight of that day. |
| anything else | Passed to git unchanged. |

Contents:

- Commits in the period.
- Files changed with exact +/- counts, grouped by module. Uncommitted and untracked work is included and marked.
- Dependency diff (`package.json`).
- Risk flags.
- Effect: typecheck result, gate result, review score before and after per changed file, source LOC delta, current dead code.
- How changes are verified: vitest file and test counts, `tsc`, gate checks, the test guard, audit-log verification, and which test files import each changed file.

Flags: `--tests` runs vitest (otherwise it reports "not run"), `--json`, `--out <file>`.

Example summary output is in section 10.4.

---

## 11. Security model

### Local-only enforcement

| Layer | Where | What it does |
|---|---|---|
| Bind check | `security/policy/LoopbackGuard.ts` (`assertLoopbackBind`), `core/config/Config.ts` | Config refuses any host other than `localhost`, `127.0.0.1`, `[::1]`. |
| Host header check | `LoopbackGuard.checkLoopbackRequest`, used by `src/server.ts` and `core/companion/WebSocketGateway.ts` | Rejects non-loopback `Host`. Defeats DNS rebinding. |
| Origin check | same | State-changing requests and WebSocket upgrades must carry a loopback `Origin` if they carry one. Defeats a malicious web page talking to EVA. |

### Four risk tiers

| Tier | Policy result | Examples (from the code) |
|---|---|---|
| READ | Allowed automatically | `fs.read`, `fs.search`, `git.status`, `code.review`, `quality.gate`, `screen.capture`, `system.mac_status` |
| NORMAL | Allowed automatically, audited | `app.launch`, `browser.open`, `vscode.open`, `window.focus`, `reminders.add` |
| SENSITIVE | Needs human approval | `terminal.exec`, `fs.write`, `git.commit`, `keyboard.type`, `keyboard.shortcut`, `mouse.click`, `window.close`, `claude.review_project`, `claude.complete_task`, `whatsapp.send_message`, `whatsapp.call`, `whatsapp.video_call`, `dev.self_healing_refactor`, `companion.remote_approve` |
| CRITICAL | Needs human approval; the fail-closed default for unknown tiers | none registered today |

Notes you should know before someone asks:

- `terminal.exec` and the WhatsApp tools are SENSITIVE. Sending and calling always ask y/N.
- **Messaging rule.** WhatsApp tools run only when the user's own words name WhatsApp (`mentionsWhatsApp` in `core/planner/PromptEnhancer.ts`). "call mom", "send X to Y" and "facetime" no longer touch WhatsApp. The rule applies in the rule planner, in the prompt enhancer, and in the LLM planner, which rejects `whatsapp.*` steps when the goal does not name WhatsApp.
- `fs.write`, `keyboard.*`, `mouse.click`, `window.close` and the two Claude Code task tools are SENSITIVE too, so anything that writes files, types, clicks, closes windows or runs an autonomous coding agent asks first.
- The PolicyEngine also hard-denies commands that match destructive patterns (`rm -rf /`, `mkfs`, `dd if=`, `curl ... | sh`, fork bombs, reading `/etc/passwd`, and similar) even if a human would approve. This is a pattern list, not a sandbox. It can be evaded by a determined user.

### Approvals

For SENSITIVE and CRITICAL tools the PolicyEngine returns `REQUIRE_APPROVAL` and a request id. In the interactive shell, `askOperatorApproval` (`src/index.ts`) prints:

```text
Approve 'terminal.exec' (SENSITIVE) with params {...}? [y/N]
```

Only `y` or `yes` approves. Anything else denies. With no interactive terminal (a pipe, a script) it denies. On approval the engine issues a one-time token bound to the tool name. The token is consumed when used.

Earlier versions auto-approved in the shell, and the approval path in `AgentBrain` checked the wrong error code, so it never fired. Both are fixed.

### Capability gates

`eva permissions` manages 12 named capabilities: `SYSTEM_INFO`, `APPLICATION_CONTROL`, `TERMINAL_EXECUTION`, `FILESYSTEM_READ`, `FILESYSTEM_WRITE`, `SCREEN_CAPTURE`, `INPUT_CONTROL`, `BROWSER_CONTROL`, `NETWORK_ACCESS`, `AI_PROVIDER_ACCESS`, `CREDENTIAL_ACCESS`, `EXTERNAL_COMMUNICATION`. Only `SYSTEM_INFO` is granted by default (`doctor` shows "1/12 capabilities active"). Grants can be temporary with a TTL.

How they are enforced: `ToolRouter.dispatch` maps each tool to the capability it needs (`capabilityForTool` in `security/permissions/CapabilityPermissions.ts`: `terminal.*` → `TERMINAL_EXECUTION`, `fs.write` → `FILESYSTEM_WRITE`, `whatsapp.*` → `EXTERNAL_COMMUNICATION`, and so on). If that capability is DENIED or REVOKED, the call is rejected with `CAPABILITY_DENIED` before any approval prompt, and the rejection is audited. Undecided capabilities (the default REQUESTED state) are not blocked; they fall through to the risk tiers, the forbidden-command list, per-tool path checks and operator approval. Demo: `eva permissions deny TERMINAL_EXECUTION`, then any plan that needs `terminal.exec` is refused; `eva permissions grant TERMINAL_EXECUTION` restores it.

### Audit log

- File: `~/Library/Application Support/EVA/audit/audit.log` (JSON lines).
- Each record stores `previousHash` and `recordHash`, a SHA-256 of the record's contents. The first record chains from `GENESIS_BLOCK`.
- On startup the logger reads the last line and continues the chain. Before the fix, every restart restarted from `GENESIS_BLOCK` and broke the chain.
- `eva logs verify` re-reads the whole file and checks every link. Output:

```text
✓ Audit log VALID (0 entries, hash chain intact)
```

A broken file prints the line number where the chain breaks.
- Tool parameters are written to the log. Do not pass secrets as tool parameters.
- Logs from the runtime go to stderr, never into the audit file or your pipes.

### What is NOT protected

Be direct about this when asked.

- **A local user with shell access.** Anyone who can run commands as you can run `eva run`, edit `~/Library/Application Support/EVA/`, read the audit log, grant capabilities, or just run the same commands without EVA. EVA is not a defence against the machine's owner or against malware that already runs as you.
- **The audit log is tamper-evident, not tamper-proof.** Someone with write access can truncate it, or delete it and start a new chain. Verification catches edits and reordering of existing lines. It cannot detect that the whole file was replaced by a consistent forgery, or that the tail was cut off. There is no off-machine anchor for the head hash.
- **Mutual TLS or WSS and HMAC sequence signing are not implemented.** The threat model (`docs/threat-model.md`) describes them for network transport. They are not needed while the gateway accepts only loopback connections, and they are not built. If EVA were ever exposed beyond loopback, they would be required first.
- **Replay protection** described in the threat model (sequence IDs, 30 second window) is a design, not a verified implementation.
- **Capability gates block only explicit DENIED/REVOKED states**; they don't require a grant first (see above).
- **The forbidden-command list is a denylist** and can be bypassed with obfuscation. SENSITIVE approval for `terminal.exec` is the real control.
- **Prompt injection.** `browser.read_page` tags page text as untrusted content, but a model can still be misled by it. Planned steps from an LLM are schema-validated and policy-gated, which limits the damage to what policy allows.
- **Claude Code itself** is a separate tool with its own permissions. `eva demo` runs it read-only (`--tools Read,Grep,Glob`). `eva build` gives it `Read,Write,Edit,Glob,Grep` with `--permission-mode acceptEdits` and no shell, and `--restricted` confines the file tools to the work folder. `eva build --run-tests` then runs generated code on your machine, outside Claude Code's control; that is your decision when you pass the flag.

---

## 12. The demo

Two demos, two questions:

| Demo | Question | Status |
|---|---|---|
| `eva build` (12.1) | Given a short request, what does Claude Code produce with and without EVA's refined prompt and routing? | Measured live once, 2026-11-29. |
| `eva demo` (12.2) | Given a question about this repo, does adding EVA's context pack change tokens? | Never run live. Offline counts only. |

### 12.1 eva build: generation comparison

Code: `core/evaluation/Build*.ts`. Tasks: `docs/demo/build-tasks.json`.

For each task and run, EVA makes two fresh empty folders and runs Claude Code in each:

| Side | Prompt | Model |
|---|---|---|
| WITHOUT | the task text alone | Claude Code's default model |
| WITH | the `eva prompt` output (no repo context) | the routed model (section 7), or `--model` |

Both sides use identical flags (`core/evaluation/BuildComparison.ts:91-96`, based on `buildClaudeArgs` in `ClaudeStream.ts:53`): `-p <prompt> --output-format stream-json --verbose --no-session-persistence --restricted --strict-mcp-config --disable-slash-commands --tools Read,Write,Edit,Glob,Grep --permission-mode acceptEdits [--model m]`. There is no Bash tool, so nothing runs during the build and Claude cannot run tests itself. `--restricted` confines file tools to the folder. Stdin is closed; each run has a 10-minute timeout (`BuildComparison.ts:128`). Sides run in sequence and the first side alternates per run.

`--restricted` does not stop the user's managed plugins from loading (5 to 6 plugins, 20 skills on this Mac). `--disable-slash-commands` is added to keep the system prompt the same on both sides. The `init` event in each raw stream under `raw/` records exactly what loaded.

#### The live run

The project owner ran `eva build --live --runs 1` on 2026-11-29 with API billing. The report was re-rendered from the saved raw streams on 2026-11-29T19:17:40Z (`docs/demo/build-latest/report.md`; the original run time was not stored, and the report file was last modified 2026-11-29T19:09:11Z). Models: without EVA `claude-fable-5-2` (Claude Code's default), with EVA `claude-sonnet-5-5` (routed, tier medium). Tasks used the older short wording: "Build a simple calculator web page" and "Create a navigation menu for a restaurant website".

| Metric | Calculator without | Calculator with | Menu without | Menu with |
|---|---|---|---|---|
| Tokens, all models (headline) | 24,309 | 29,874 (EVA +22.9%) | 41,013 | 30,632 (EVA -25.3%) |
| Main-model tokens | 23,120 | 25,867 | 39,814 | 26,611 |
| Claude Code background haiku tokens | 1,189 | 4,007 | 1,199 | 4,021 |
| Cost, USD (Claude Code report) | 0.2693 | 0.0732 | 0.5157 | 0.0742 |
| Time, ms | 28,610 | 22,708 | 64,494 | 24,254 |
| Turns | 2 | 7 | 3 | 9 |
| Files | 1 | 6 | 1 | 8 |
| Lines / characters | 277 / 7,676 | 176 / 4,375 | 519 / 17,440 | 125 / 4,413 |
| README / .gitignore / test file | no / no / no | yes / yes / yes | no / no / no | yes / yes / yes |
| Generated tests (`--run-tests`) | none | 6 of 6 pass | none | 4 of 4 pass |
| CDN links / inline handlers / slop findings | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

Pooled over both tasks (`report.md`, "Pooled over all pairs"): relative token savings +1.2%, 95% interval -305.0% to +307.5%, n=2. **That interval contains zero by a wide margin. The report does not establish that EVA saved or cost tokens.** Cost savings pooled: 79.2%, interval -2.2% to 160.6%; time 41.5%, interval -223.8% to 306.8%; lines 56.2%, interval -194.5% to 306.8%. With n=2 the t value is 12.706 (`Stats.ts:8`), so every interval is wide.

Total cost of this run, both tasks, both sides: 0.2693 + 0.0732 + 0.5157 + 0.0742 = $0.9324, about $0.93. This is one measurement; it scales with `--runs`.

Cross-checks made on all 4 runs: `inputTotal` equalled `inputSumOfTurns` (the main model's reported total equals the sum of its per-turn usage), confirming `result.usage` is the cumulative main-model total. `modelUsage` carried `contextWindow`; peak context was 1.15% to 1.56% of the window in all runs (orchestrator check of the raw streams, 2026-11-30). Nothing here came close to a context limit.

#### What the numbers do and do not say

1. **The sides ran different models.** Without EVA: Fable 5.2, at $8 / $40 per million input / output tokens. With EVA: Sonnet 5.5, at $2 / $10. The cost gap (72.8% and 85.6%) and part of the time gap mix the prompt effect with the model effect and cannot be assigned to the prompt. The report prints this as a NOTE.
2. **Tokens went up for the calculator and down for the menu.** The refined prompt is about 8,000 characters (8,010 and 8,030 for these tasks), which every run pays for. EVA's side also took more turns (7 and 9 against 2 and 3) because it writes more files. Tokens are not a saving that this run supports.
3. **The two sides built different products** (the scope lesson). With the short wording, the calculator baseline built a 19-button keypad; EVA built a two-number form with an operation dropdown. For "navigation menu", the baseline built a whole restaurant site (hero, menu, story, events, gallery, hours, reservations); EVA built only the navigation, because the YAGNI rule says build what is asked. So the line and character reductions (36.5% and 75.9%) partly reflect scope, not equal functionality. Fewer lines are not a win when the product does less.
4. **What clearly differs, by exact count:** EVA's side shipped a README, a `.gitignore` and a test file in both tasks, and the generated tests passed (6 of 6, 4 of 4). The baseline shipped one HTML file with no tests. Neither side had a CDN link, inline handler or slop finding.
5. **Why EVA's side had more background haiku tokens (4,007 and 4,021 against 1,189 and 1,199).** Claude Code makes its own background `claude-haiku-5-5` calls that are not in `result.usage`. The EVA side did more turns and tool calls, which is consistent with more background calls, but the stream does not say why, so treat that as a likely cause, not a finding.

#### The fix for scope

`docs/demo/build-tasks.json` now holds precise feature lists, so future runs compare like for like:

- calculator: "Build a simple calculator web page with an on-screen keypad: a display, digits 0-9, a decimal point, the operators + - * /, equals, and clear. It must also work from the keyboard and show an error instead of crashing on division by zero."
- restaurant-menu: "Create a responsive navigation menu for a restaurant website with links to Home, Menu, About, Reservations and Contact. On narrow screens it collapses behind a menu toggle button. Build only the navigation plus one short placeholder section per link; no other site content."

Offline `eva build`, 2026-11-30, with the new tasks: both route to `claude-sonnet-5-5` (medium); refined prompts are 8,254 and 8,295 characters. No result exists for the new wording yet.

#### Work directory bug, fixed

The generated calculator test first failed when it ran inside the EVA repo: Node picked up EVA's own `package.json` (`"type": "module"`) and read the generated CommonJS test as ESM. Generated projects now go under `<os.tmpdir()>/eva-build/<run stamp>/<task>/run<r>/<side>` by default (`BuildComparison.ts:106`). `--work <dir>` overrides it, and a warning is printed if an ancestor of the work dir has a `package.json` (`BuildComparison.ts:201`). `--rerender --run-tests` copies each folder to a temp dir before testing (`BuildComparison.ts:220`). The saved folders under `docs/demo/build-latest/work/` are inside the repo; do not run their tests in place.

#### Flags

| Flag | Effect |
|---|---|
| `--live` | Call Claude Code. Needs a login. Costs money on API billing. Without it, the command is offline and prints the routed model and prompt size per task. |
| `--runs N` | Runs per task (default 1). Cost scales linearly with it. |
| `--only ids` | Select tasks by id. |
| `--model m` | Force one model on both sides. |
| `--run-tests` | Run `node --test` on generated code (60 s timeout, only when a test file exists). It executes generated code. |
| `--work dir` | Root for the generated folders. |
| `--out dir` | Report folder (default `docs/demo/build-latest`). |
| `--tasks f` | Your own task file. |
| `--rerender` | Re-parse the saved raw streams and re-measure the saved folders. No Claude call, no cost. |

Output: `report.html`, `report.md`, `report.json`, `raw/` (raw streams) and `work/` (generated folders), both git-ignored.

#### Two-run protocol

A single run mixes the prompt and the model. Run both, in this order:

```bash
# Run A: "as a developer experiences it" (Claude Code default model vs EVA routed model)
eva build --live --runs 1 --run-tests
# Run B: controlled, same model on both sides, isolates the prompt effect
eva build --live --runs 1 --run-tests --model claude-sonnet-5-5 --out docs/demo/build-same-model
```

Run A shows the combined effect of the prompt plus routing. Run B shows the prompt alone. Neither is complete without the other. For confidence intervals use `--runs 3` (n=3 gives t=4.303, still wide), as budget allows; 12 Claude Code runs cost about three times as much as 4. The cost of Run A with the old tasks was about $0.93 (measured once). Run B has not been run or priced; its without side should cost less than Run A's because Sonnet 5.5 is priced at a quarter of Fable 5.2 per token (expectation from the prices above, not a measurement). Neither run is part of this guide's numbers until it exists.

Before the talk: run `eva build --rerender --run-tests` (free) to confirm the saved report still renders, and open both generated pages from `docs/demo/build-latest/work/<task>/run1/{without,with}` in a browser.

### 12.2 eva demo: context-pack comparison

The same 5 tasks twice with the real Claude Code CLI: without EVA (the task prompt alone) and with EVA (the task prompt plus the context pack). It reports what Claude Code itself reports. Method and formulas: section 13. **No live result exists.** The only report in the repo, `docs/demo/latest/`, is offline (2026-11-29T18:41:34Z). Do not present a savings figure from this demo until it has produced one.

Claude Code runs = tasks x runs x 2. With 5 tasks and `--runs 3`: 30 runs, all billed. Each run has a 5-minute timeout. Cost and time per run are not measured for this demo; the report prints the real `total_cost_usd` and `duration_ms` of each run.

Night before, on both laptops:

```bash
claude            # then /login ; confirm with: claude -p "say ok"
```

On laptop A:

```bash
git pull
npm ci && npm run build
eva doctor                    # expect 11 passed
eva logs verify               # expect: Audit log VALID
eva gate                      # know the result before you show it
```

Small live test (1 task, 1 run, 2 Claude Code runs): `eva demo --live --runs 1 --only explain-audit-chain`. A live run overwrites `docs/demo/latest/`; use `--out dir` to keep the offline report. With one run there is no confidence interval.

Two-machine mode. Laptop B needs only Node 18 or newer, Git and the logged-in Claude Code CLI:

```bash
git clone https://github.com/AmanVerma1067/EVA.git && cd EVA
git checkout <same commit as laptop A>
node scripts/baseline_without_eva.mjs --runs 3 --out baseline.json
```

It runs each task with plain `claude -p <task prompt>` under the same flags and saves the raw stream text. It computes nothing. Copy `baseline.json` to laptop A (same commit; compare `git rev-parse HEAD`), then:

```bash
eva demo --live --runs 3 --baseline baseline.json
open docs/demo/latest/report.html
```

With `--baseline`, laptop A runs only the WITH side and parses B's raw streams with the same parser. It warns if the model, Claude Code version or flags differ. Tokens are comparable across machines; time is not. `eva demo --rerender` re-parses the saved raw streams without a new call.

Offline numbers, `docs/demo/latest/report.md` (2026-11-29T18:41:34Z; the repo has changed since, see section 8): EVA prep time 43 to 155 ms; packs of 19,704 to 26,501 characters, 426 to 601 lines, 6 to 20 files; repo source 1,308,774 characters, 32,765 lines, 163 files; average review score 86.9/100 (EVA's own rubric); gate PASS.

What to expect live: it could be small or negative on small tasks. Claude Code's own system prompt is a fixed overhead on both sides, and a real agent may open only one or two files, so the pack can be larger than what the agent would have read. Report what the run shows, with its interval.

### 12.3 Ten-minute talk track

Prepare: run `eva doctor`, `eva gate`, `eva logs verify` and `eva build --rerender` beforehand and know their output. All of these are offline.

| Min | Show | Say |
|---|---|---|
| 0-1 | Terminal | The problem: agents read too much, over-build and act without a check. EVA runs only on this laptop. |
| 1-2 | `eva prompt "build a simple calculator web page" --no-context` (stderr and head of stdout) | What EVA adds to a bare request: constraints, acceptance criteria, out of scope, banned phrases. Deterministic; no model call. |
| 2-3 | `eva route "build a simple calculator web page"` | Which model it goes to and why. Routing is keyword-based; say so. |
| 3-6 | `docs/demo/build-latest/report.md` (or `eva build --rerender`) and the two generated folders | The measured table. Lead with the honest result: tokens went up for one task and down for the other, n=2, not established. Then the exact differences: README, .gitignore and passing tests on the EVA side. Then the scope lesson and the precise tasks. |
| 6-7 | `eva dupes \| head -3`, `eva review core/planner/AgentBrain.ts` | EVA applied to itself: 870 duplicated LOC, the 15-fold error boilerplate, a 10/100 file. Say the debt is known. |
| 7-8 | `eva gate` | Blocks what a change introduces, not old debt. |
| 8-9 | `eva` shell: ask for a harmless SENSITIVE action, answer n | Human approval. Then `eva logs verify`. |
| 9-10 | Section 16 of this guide | What is not measured and not built. Take questions (section 13). |

Do not run `--live` during the talk unless the evaluators ask and you accept the cost.

### 12.4 Offline fallback

No Wi-Fi, no login, or no budget:

1. `eva build --rerender` re-renders the saved live report (no Claude call). `eva build` without `--live` shows routed model and prompt size per task.
2. `eva demo` (no `--live`) writes `docs/demo/latest/report.{html,md,json}` with exact counts only and states "No measured comparison yet".
3. These need no network or login: `eva context`, `eva tokens analyze`, `eva yagni`, `eva deadcode`, `eva dupes`, `eva review`, `eva gate`, `eva logs verify`, `eva instructions list`, `eva prompt --no-context`, `eva route`, `eva unslop`, `eva skill status-report`.
4. Make no savings claim from offline output.
5. If live mode reports "Claude Code login expired", run `claude`, then `/login`. A live run that fails on its first call stops and says why.

---

## 13. How every number is computed

The rule: every number in a report is an exact count, a measurement, or exact arithmetic on measurements. Earlier versions of the docs and report had a character-based token estimate, an invented "naive agent" baseline, estimated cost and estimated lines avoided. They were removed because they were not measurements.

### What is measured and what is an exact count

| Number | Kind | Source |
|---|---|---|
| Tokens, cost, time, turns, tool calls | Measured, live only | Claude Code's own `stream-json` output, Claude's tokenizer. |
| Pack size in tokens | Measured | `packTokensExact`, below. |
| Pack characters, lines, files; repo characters, lines, files | Exact count | Counted on the text and the indexed files. |
| EVA prep time | Measured | Wall-clock milliseconds to build the pack. |
| Generated files, lines, characters, URLs, handlers, semantic elements, dependencies, README/.gitignore/test presence | Exact count | `core/evaluation/BuildMeasure.ts` over the generated folder. |
| Generated test result | Measured | `node --test --test-reporter=tap`, summary lines `# tests`, `# pass`, `# fail`. Only with `--run-tests`. |
| Slop findings | Exact count | `eva unslop` banned phrases on the generated folder. |
| Dead code, duplicates | Exact count | TypeScript diagnostics and block matching. |
| Review score | Measured, EVA's own rubric | Not an external standard. |
| YAGNI | Decision only | Rung and decision. No line counts. |

The internal token budget that cuts a pack (default 8,000) is a heuristic and is never reported as a result.

### Formulas (core/evaluation/ClaudeStream.ts)

Per run:

```ts
inputOf(u)  = input_tokens + cache_creation_input_tokens + cache_read_input_tokens   // :64
inputTotal  = inputOf(result.usage)                                                   // :144
tokensTotal = inputTotal + output_tokens                                              // :157, main model only
```

- **Headline metric, `tokensAllModels`** (`:158`, per model at `breakdownOf`, `:115-123`) = Σ over `result.modelUsage` of (input + cache read + cache creation + output). It includes Claude Code's own background calls, such as `claude-haiku-5-5`, which are not in `result.usage`. If `modelUsage` is missing it falls back to `tokensTotal` and the report says so.
- `inputSumOfTurns` (`:161`) = Σ over unique assistant messages (deduplicated by `message.id`) of `inputOf`. It must equal `inputTotal`; the report prints MATCH or MISMATCH. It matched on all 4 runs of the live build.
- `peakContext` (`:146`) = the largest per-turn input. `peakContextPct = peakContext / contextWindow x 100` (`:163`) when `modelUsage` reports `contextWindow`.
- `firstTurnInput` (`:164`) = per-turn input of the first unique assistant message.
- `costUsd` = `total_cost_usd`; `timeMs` = `duration_ms`; `turns` = `num_turns`; `toolCalls` = count of `tool_use` blocks. All are Claude Code's own report.
- A run is valid when `is_error` is false and `inputTotal > 0` (`:126-133`). An invalid run is listed and dropped with its pair partner.
- `packTokensExact = firstTurnInput(with) - firstTurnInput(without)` (`DemoComparison.ts:295`), exact because the two prompts differ only by the pack. Used by `eva demo`, not by `eva build`.

### Statistics (core/evaluation/Stats.ts)

- Pair r = run r without EVA against run r with EVA, same task.
- Paired difference `d_r = without_r - with_r`; positive means EVA used less (`pairedComparison`, `:71`).
- Per-pair relative savings `(1 - with_r / without_r) x 100` (`:76`). It is never clamped, so negative means EVA used more.
- Mean, sample standard deviation with n-1 (`:28`), `SE = sd / sqrt(n)`, 95% interval `mean +/- t(0.975, n-1) x SE` (`meanCi95`, `:48-55`). The t table starts at `:8`; between rows the next lower df is used, which is slightly wider (`:15`).
- "Significant" means the interval excludes 0 (`:55`). With n=1 there is no interval.
- Ratio of sums: `(1 - sum(with) / sum(without)) x 100` (`:85`).
- Pooled rows combine the relative savings of all valid pairs across tasks.
- Worked check from the live build: relative token savings were -22.9% and +25.3%; mean +1.2%; sd 34.0; SE 24.1; t(0.975, 1) = 12.706; interval = 1.2 +/- 12.706 x 24.1 = -305% to +307.5%.

### Questions you will be asked

**Did EVA save tokens?**
Mixed, and not established. In the one live build run, the calculator used 22.9% more tokens with EVA and the menu used 25.3% fewer; pooled +1.2% with an interval of -305% to +307.5% (n=2). Where EVA clearly differs is in what was built: README, .gitignore and passing tests included, and (for the menu) far fewer lines. Cost was lower with EVA, but that mixes two effects: the prompt and the model (Fable 5.2 at $8/$40 per MTok against Sonnet 5.5 at $2/$10). Run B (section 12.1) isolates the prompt and has not been run.

**Why are there haiku tokens?**
Claude Code makes background calls to `claude-haiku-5-5` for its own purposes. They are not in `result.usage`, so the headline metric sums `modelUsage` over all models. The EVA side had about 4,000 haiku tokens against about 1,200 on the baseline, on both tasks. That side also had more turns; the stream does not state the cause.

**Why do the two products differ?**
With the short task wording, each side chose its own scope: a 19-button keypad against a two-number form; a whole restaurant site against a navigation only. Line counts partly measure scope. `docs/demo/build-tasks.json` now lists the features, so a rerun compares like for like.

**How do you verify AI-made changes?**
Four layers. (1) `eva skill status-report --since <when>` lists every changed file with exact +/- and a "how changes are verified" section: vitest counts, `tsc`, gate checks, and which test files import each changed file, so uncovered files are visible (section 10.5). (2) The tests (section 14). (3) `eva gate`: typecheck, review, secrets, dead code, duplicates, blocking only what the change introduced. (4) The test guard, which stops tests from calling real Claude, opening apps or typing, and `eva logs verify` for the audit chain. In `eva build`, generated tests run with `--run-tests`; Claude has no shell during the build, so it cannot run them itself.

**How do you measure savings?**
Real Claude Code runs the same task under identical flags, and the numbers are its own usage reports in Claude's tokenizer. See the formulas above.

**Why not compare against an estimated baseline or estimate tokens from characters?**
A modeled baseline is not a measurement, and a character ratio is not a tokenizer count. Both were removed.

**Does caching distort the total?**
`inputTotal` sums input, cache creation and cache read, so it does not depend on what was served from cache. The first side alternates per run, and `inputSumOfTurns` is an independent cross-check.

**Is the difference real or noise?**
Read the 95% interval. Significant means it excludes 0. At n=2 it almost never will.

**Did you cherry-pick tasks?**
`eva build` has two tasks, `eva demo` has five (1 explain, 2 bug or improvement, 2 feature), all in `docs/demo/`. `--tasks` runs your own.

**Is the generated code good?**
Counts and generated tests only. Whether it is a better product is for a human to judge by opening both folders. The review score is EVA's own rubric.

**Are two machines comparable?**
Tokens are; time is not. EVA warns on model, version or flag mismatch.

### Limits (say these out loud)

- One live build run, n=2 pairs, one model pairing. A demonstration, not a statistical study.
- Cost and time mix the prompt and the model until Run B exists.
- No live context-pack result exists.
- Answer quality is not scored by a machine.
- Claude Code's own system prompt and background calls are overhead on both sides.
- The managed plugins on this Mac load on both sides; the raw streams record which.

---

## 14. Testing

```bash
npm run typecheck     # tsc --noEmit
npm test              # vitest run
npm run test:security # security tests only
eva gate --tests      # gate plus your tests
```

Result, 2026-11-30 (run by the project owner; not re-run for this edit): 61 test files, 435 tests pass, and the gate passes. `eva skill status-report` shows a different `it(` text count (430 on 2026-11-30); quote the vitest number.

Test isolation: `vitest.config.ts` loads `tests/setup/no-side-effects.ts` before every test file. It points `EVA_HOME` at a fresh temp directory, so tests never touch the real audit log, token radar, permissions or memory. It also blocks `open`, `osascript`, `code` and `claude` in every test: a blocked call fails with code `EVA_TEST_GUARD` and prints a line to stderr. So tests never open WhatsApp or other apps, never call the real Claude, and never type or click. A test that needs one of these injects a runner. Messaging tools run only when the user's own words name WhatsApp (section 11), and tests for the other phrases confirm no messaging tool is planned. The one voice test still uses `say`.

Warning: `npm test` runs a voice test that speaks aloud and uses the speech recognizer. Mute the Mac, or run `npm run test:security` when others are around.

For CI, run `npm ci`, `npm run typecheck`, `npm test` on a macOS runner (the voice and OCR tests need macOS).

---

## 15. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `npm error ENOENT ... package.json` | You ran `npm run ...` from `~/Major` instead of `~/Major/EVA`. | `cd ~/Major/EVA` first. |
| Live command reports "Claude Code login expired" | Session expired. `doctor` still shows the binary as found. | `claude`, then `/login`. Test with `claude -p "say ok"`. |
| Unexpected charges | `--live` and `eva tokens measure` use your login's billing; API billing costs money. | Check the cost line in the report. One `eva build --live --runs 1` cost about $0.93 (section 12.1). Use `--rerender` to look at saved results for free. |
| Generated test fails inside the repo with an ESM error | Node picked up EVA's `package.json` (`"type": "module"`). | Use the default work dir under `os.tmpdir()`, or `--work <dir>` outside any package tree. `--rerender --run-tests` copies to a temp dir. |
| `eva tokens status` shows usage you did not generate | Leftover from test runs before tests used a temp `EVA_HOME`. | `mv "$HOME/Library/Application Support/EVA/state/token_radar_state.json" "$HOME/Library/Application Support/EVA/state/token_radar_state.old.json"`. EVA recreates it. |
| `eva logs verify` says BROKEN | Entries written before the chain fix, or the file was edited. The pre-fix file was moved to `~/Library/Application Support/EVA/audit/audit.pre-chainfix-2026-11-29.log`. | Move the current file aside (`mv ~/Library/Application\ Support/EVA/audit/audit.log ~/Library/Application\ Support/EVA/audit/audit.$(date +%F).log`), run `eva setup`. A new chain starts at `GENESIS_BLOCK`. Keep the old file. Verified 2026-11-30: `Audit log VALID (4 entries, hash chain intact)`. |
| `eva logs verify` was fine, then a test run added entries | Older test runs wrote to the real log. | Entries stay (it is an audit log). Move it aside as above for a clean demo chain. |
| `eva ollama status` says NOT RUNNING | Daemon not started or no model pulled. | `ollama serve`, then `ollama pull <model>`. Optional. |
| Typing, mouse or window tools fail with error 1002 | macOS Accessibility permission missing. | System Settings, Privacy and Security, Accessibility: enable your terminal. Restart it. |
| Screen capture returns black | Screen Recording permission missing. | Enable your terminal in Screen Recording. |
| `eva: EVA executable binary not compiled` | No `dist/`. | `npm run build`. |
| `eva: command not found` | Not linked. | `npm link`, or `npx tsx src/cli.ts <command>`. |
| OCR (`screen.inspect`) fails | `bin/eva-vision` missing. EVA compiles it from `bin/eva-vision.m`. | `xcode-select --install`. Manual: `clang -framework Foundation -framework Vision bin/eva-vision.m -o bin/eva-vision` (add `-framework AppKit` if the link fails). |
| Voice capture fails | `bin/eva-voice-capture` missing, or Microphone or Speech Recognition permission missing. | Same Xcode tools fix, then grant both to your terminal. The shell falls back to text. |
| `EVA is local-only: refusing to bind to non-loopback host` | `EVA_HOST` or config set to a non-loopback address. | Unset it or use `127.0.0.1`. Intended. |
| Browser shows "Forbidden: non-loopback Host" | UI opened through a LAN IP or hostname. | Use `http://127.0.0.1:8765` or `http://localhost:8765`. |
| `eva gate` fails on code you did not touch | It should not. | Look for "introduced by this change". Make sure the repo has git history and `HEAD` is the base. |
| Context pack misses the right file | Task wording does not match the code's vocabulary. | Name the function, file or class. Raise `--budget`. |

---

## 16. Known limitations and next steps

Limitations:

- **The generation result is inconclusive.** One run, two pairs, different models on the two sides, tasks with different scope. See section 12.1.
- **No live context-pack result.** `eva demo --live` has not been run.
- **Live statistics are small-sample.** With n=1 there is no interval; n=2 has t=12.706; n=3 has t=4.303.
- **Not a hardened sandbox.** Local-only removes the network attacker. It does not stop a local user or malware (section 11).
- **Capability gates block only explicit DENIED/REVOKED states.** Undecided capabilities rely on risk-tier approval.
- **Audit log has no external anchor.** Truncation or full replacement is not detected.
- **Mutual TLS, WSS and HMAC sequence signing are unimplemented.** Not needed for loopback.
- **No iOS companion app.** The gateway and `EvaMobileClient` class exist.
- **Context engine is keyword retrieval.** It can miss code when the vocabulary differs. Only TS and JS use a real AST.
- **Routing is keyword-based.** "split ... into smaller modules" routes medium (section 7).
- **`eva refactor` needs a patch.** It applies and verifies a patch you supply; it does not write one.
- **Answer quality is not auto-scored.** Only code shape counts and generated-test results are.
- **The reviewer rubric is custom.** `AgentBrain.ts` scores 10/100 and is the main refactor candidate.
- **The quality gate is working-tree dependent.** It passed on 2026-11-30; earlier runs on a dirtier tree failed on `code-review`. Run it before presenting.
- **Intent benchmark is small.** 15 hand-written phrases graded by the same rules; a regression check, not a measure of accuracy.
- **Linux is untested.** Most tools target macOS.

Status of the three analysis items requested for the next version:

| Item | Status |
|---|---|
| Structure map: dependency graph, import cycles, orphan files, oversized modules, layering violations, split suggestions, mermaid output (`eva structure`) | Being added. Placeholder in section 9. |
| Nonsense detection: commented-out code, TODO/FIXME, unreachable code, constant conditions, stub functions, leftover console.log, plus a gate check on new commented-out or unreachable code (`eva nonsense`) | Being added. Placeholder in section 9. |
| A written design step that produces a reviewable design document before code | Not built. |

Next steps:

1. Run Run B (same model on both sides) and `--runs 3` with the precise tasks.
2. Run `eva demo --live` once, with a small budget, to get a first context-pack result.
3. Add a model-graded or test-graded answer-quality score.
4. Make capability gates an allow-list once a first-run flow grants sensible defaults.
5. Anchor the audit head hash off the log file.
6. Refactor `core/planner/AgentBrain.ts`; extract the 15-fold tool error boilerplate (section 10.2).
7. Tree-sitter parsing for non-TypeScript languages.
8. Run the demos on more repos and tasks, with repeats, and report mean and spread.

---
