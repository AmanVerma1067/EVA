# EVA — Private AI Operating Layer & Autonomous Developer Copilot

> **EVA** (Executive Voice Assistant) is a local-only, permission-driven AI layer for developers on macOS. It builds small ranked context packs for coding agents (whether this saves tokens is measured by the live demo, see below), checks code quality before and after changes, and puts every agent action behind a policy engine with a tamper-evident audit log. It works with Claude Code and an optional local Ollama model. Windows is not supported.
>
> EVA runs on one laptop and listens on loopback only. For setup, commands, the demo runbook and how the numbers are computed, see the **[Implementation Guide](EVA_IMPLEMENTATION_GUIDE.md)**.

---

## Table of Contents

- [1. Executive Summary](#1-executive-summary)
- [2. What EVA Can Do Right Now (Current Capabilities)](#2-what-eva-can-do-right-now-current-capabilities)
  - [2.1 Core Agent Brain & Intent Engine](#21-core-agent-brain--intent-engine)
  - [2.2 39 Registered System & Developer Tools](#22-39-registered-system--developer-tools)
  - [2.3 Real-Time Push-to-Talk Voice System](#23-real-time-push-to-talk-voice-system)
  - [2.4 Screen Vision & OCR Inspection](#24-screen-vision--ocr-inspection)
  - [2.5 Developer & Claude Code Orchestration](#25-developer--claude-code-orchestration)
  - [2.6 macOS Desktop Computer Control & TCC Resilience](#26-macos-desktop-computer-control--tcc-resilience)
  - [2.7 Multi-Model AI Routing & Offline Modes](#27-multi-model-ai-routing--offline-modes)
  - [2.8 4-Tier Security Policy & Tamper-Evident Audit](#28-4-tier-security-policy--tamper-evident-audit)
  - [2.9 Executable CLI Command Family](#29-executable-cli-command-family)
- [3. Current Progress & Verification Matrix](#3-current-progress--verification-matrix)
  - [3.1 What Is Done](#31-what-is-done)
  - [3.2 Audited Runtime Bug Fixes](#32-audited-runtime-bug-fixes)
  - [3.3 Diagnostics & Test Pass Rate](#33-diagnostics--test-pass-rate)
- [Instructions, prompts, skills, routing and build](#instructions-prompts-skills-routing-and-build)
- [Demo: with vs without EVA](#demo-with-vs-without-eva)
- [4. Architecture: Context & Token Engine (Phase 18)](#4-architecture-context--token-engine-phase-18)
  - [4.1 The Context Tax & Token Bloat Problem](#41-the-context-tax--token-bloat-problem)
  - [4.2 How the context engine works](#42-how-the-context-engine-works)
  - [4.3 Token budget gauge](#43-token-budget-gauge)
  - [4.4 Limits](#44-limits)
- [5. Pragmatic AI Architecture: YAGNI Ladder & Code Review (Phase 19)](#5-pragmatic-ai-architecture-yagni-ladder--code-review-phase-19)
  - [5.1 The YAGNI Decision Ladder](#51-the-yagni-decision-ladder)
  - [5.2 Anti-Over-Engineering Modes (Lite / Full / Ultra)](#52-anti-over-engineering-modes-lite--full--ultra)
  - [5.3 Code review, dead code, duplicates, quality gate](#53-code-review-dead-code-duplicates-quality-gate)
  - [5.4 Loopback WebSocket gateway and client class (Phase 21)](#54-loopback-websocket-gateway-and-client-class-phase-21)
  - [5.5 Optional local inference and benchmarks (Phase 22)](#55-optional-local-inference-and-benchmarks-phase-22)
- [6. Known Limitations & Next Steps](#6-known-limitations--next-steps)
- [7. Quickstart & Installation](#7-quickstart--installation)

---

## 1. Executive Summary

Modern AI coding and operating assistants frequently suffer from two critical failures:
1. **Unchecked Token Bloat & Context Tax**: Raw file dumps consume context windows, drive up API costs, dilute reasoning, and trigger weekly usage limits without warning.
2. **AI Over-Engineering & Literal Interpretation**: Models generate unnecessary files, invent redundant abstractions, add unneeded dependencies, or interpret natural commands literally without environmental awareness.

EVA solves this by operating as a **disciplined, senior AI operator**:
- **Environmental Awareness**: Before running any action, EVA inspects system health, processes, files, and installed tools.
- **Strict YAGNI Ladder**: Prefers reusing existing code, standard libraries, and native macOS CLI utilities before generating new code.
- **Deterministic Security**: Tool calls go through the policy engine. SENSITIVE and CRITICAL operations require an explicit y/N from the operator.
- **Local-only**: The web server and WebSocket gateway accept loopback Host and Origin headers only, and config rejects non-loopback hosts.
- **Multi-Modal Native Loop**: Combines push-to-talk Apple Speech STT, human TTS voice output, native Apple Vision OCR, and Claude Code terminal integration.

---

## 2. What EVA Can Do Right Now (Current Capabilities)

### 2.1 Core Agent Brain & Intent Engine
- **Rules first, local LLM second**: Rules plan the request. Compound goals are split into clauses. Only a clause the rules cannot parse goes to a local LLM (Claude Code CLI or Ollama, `EVA_LLM_PLANNER=off|claude|ollama|auto`). Every LLM step is validated against the tool's zod schema and still passes the policy engine.
- **Messaging rule**: WhatsApp tools run only when your own words name WhatsApp. "call mom", "send X to Y" and "facetime" do not touch WhatsApp (rule planner, prompt enhancer and LLM planner). Sending and calling are SENSITIVE (y/N).
- **Non-Literal Intent Resolution**: Accurately disambiguates conversational phrasing (e.g. *"open antigravity over here"* launches `Antigravity`, not `"Antigravity over here"`).
- **Compound Pipeline Decomposition**: Automatically splits multi-step natural voice requests into structured multi-tool execution plans (e.g. *"open D2S in VS Code and review with Claude Code"*).
- **Zero-Hardcoding App & Browser Normalization**: Handles application aliases, web search vs. direct URL dispatching, and developer project directory discovery.
- **Dialogue Continuity Across Restarts**: Preserves session state and execution memory in persistent storage (`~/Library/Application Support/EVA/memory/`), allowing contextual follow-up questions without re-running actions.

### 2.2 39 Registered System & Developer Tools

| Tool Name | Risk Level | Description |
|-----------|------------|-------------|
| `app.launch` | NORMAL | Launches macOS applications with bundle resolution and aliases |
| `app.status` | READ | Checks if an application process is active and running |
| `terminal.exec` | SENSITIVE | Executes shell commands (forbidden-pattern denylist, approval required) with timeout and cancellation |
| `terminal.output` | READ | Retrieves execution logs and stdout/stderr from active processes |
| `fs.read` | READ | Reads workspace files with path traversal security boundaries |
| `fs.write` | SENSITIVE | Writes or modifies files inside the workspace root |
| `fs.search` | READ | Searches directories and workspace files via ripgrep/fd patterns |
| `screen.capture` | READ | Captures desktop displays using native `screencapture` |
| `screen.inspect` | READ | Apple Vision Framework OCR extracting UI text and coordinates |
| `vscode.open` | NORMAL | Opens projects in VS Code and starts Claude in integrated terminal |
| `claude.review_project` | SENSITIVE | Codebase architecture and security reviews via Claude Code |
| `claude.complete_task` | SENSITIVE | Task implementation and refactoring via Claude Code |
| `claude.status` | READ | Inspects Claude Code CLI availability and rate limits |
| `whatsapp.send_message` | SENSITIVE | Sends WhatsApp messages via UI automation or native URL scheme |
| `whatsapp.call` | SENSITIVE | Initiates WhatsApp desktop voice calls |
| `whatsapp.video_call` | SENSITIVE | Initiates WhatsApp desktop video calls |
| `window.list` | READ | Lists active macOS windows, positions, and owning processes |
| `window.focus` | NORMAL | Brings specified application windows to the foreground |
| `window.close` | SENSITIVE | Gracefully closes application windows |
| `keyboard.type` | SENSITIVE | Injects keystroke events via macOS System Events |
| `keyboard.shortcut` | SENSITIVE | Triggers system keyboard shortcuts (Cmd+Tab, Cmd+N, etc.) |
| `mouse.click` | SENSITIVE | Emulates native mouse clicks and UI coordinate interactions |
| `browser.open` | NORMAL | Opens URLs in Google Chrome, Safari, Brave, Edge, or Arc |
| `browser.read_page` | READ | Extracts web content with `UNTRUSTED_CONTENT` injection tags |
| `git.status` | READ | Inspects git working trees and active branches cleanly |
| `git.commit` | SENSITIVE | Stages modified files and commits with verified hashes |
| `reminders.add` | NORMAL | Creates macOS Reminders items via EventKit/AppleScript |
| `system.mac_status` | READ | Real-time Apple Silicon battery, thermals, power, and app health |
| `context.analyze` | READ | AST symbol parsing, structural outlines, and token reduction analysis |
| `context.budget` | READ | Live token consumption radar, quota limits, and pricing tracker |
| `pragmatic.yagni_eval` | READ | YAGNI decision ladder with reuse search (decision and matches, no LOC numbers) |
| `code.dead_code` | READ | Unused imports, locals, parameters and never-imported exports |
| `quality.gate` | READ | Typecheck, code review, secret scan, dead code, duplicates (optional tests) |
| `code.review` | READ | Static code review, quality scoring, secret leak detection & audit |
| `dev.self_healing_refactor` | SENSITIVE | Test-driven refactor loop with automatic rollback |
| `companion.gateway_status` | READ | Inspects the loopback WebSocket gateway status, active connections, and paired devices |
| `companion.remote_approve` | SENSITIVE | Out-of-band remote capability approval resolution for mobile companion |
| `benchmark.run` | READ | Runs the benchmark suites (intent, context, latency, security) and states each method |
| `inference.local_status` | READ | Inspects local offline inference server (Ollama) health, installed models, and privacy mode |

### 2.3 Real-Time Push-to-Talk Voice System
- **Push-to-Talk (PTT)**: Spacebar hold-to-speak in the macOS terminal, eliminating background audio leakage and unnecessary API streaming.
- **Native Apple Speech Recognition**: Uses compiled native Objective-C binary (`bin/eva-voice-capture`) binding Apple Speech and AVFoundation for high-speed, local STT.
- **Natural Human Voice TTS**: Speaks via natural human voice **Tara** with instant speech interruption on user input, replacing robotic Samantha voices.

### 2.4 Screen Vision & OCR Inspection
- **Native Apple Vision OCR**: Uses compiled native binary (`bin/eva-vision`) binding Apple's `VNRecognizeTextRequest` framework.
- **Zero Cloud Leakage**: Extracts on-screen text, buttons, and coordinates entirely on-device with zero cloud API dependencies.
- **Secure File Isolation**: Captures temporary vision frames into isolated OS temp directories (`os.tmpdir()`), automatically cleaning up artifacts after analysis.

### 2.5 Developer & Claude Code Orchestration
- **VS Code Integrated Terminal**: Launches projects in Visual Studio Code and can trigger Claude Code directly in the built-in terminal.
- **Automated Architectural Code Review**: Invokes Claude Code in headless non-interactive mode with stdin closed (`</dev/null`), capturing review findings cleanly.
- **Weekly & Daily Limit Detection**: Parses Claude Code usage limits (e.g., *"You've hit your weekly limit · resets Sep 13 at 9:30pm"*) and reports exact reset times via voice and text, preventing unhandled agent freezes.
- **Dialogue Query Isolation**: Prevents dialogue leakage; asking *"what did Claude Code say?"* strictly checks Claude execution history and never reports unrelated tool outputs.

### 2.6 macOS Desktop Computer Control & TCC Resilience
- **macOS Accessibility (TCC) Awareness**: Proactively catches macOS Accessibility error 1002 (`osascript is not allowed to send keystrokes`).
- **URL Scheme Fallback**: When keystroke automation is blocked by permissions, `whatsapp.send_message` falls back to native `whatsapp://send?text=...` URL scheme, ensuring messages open cleanly rather than crashing.
- **Actionable Remediation Guidance**: Translates cryptic AppleScript errors into clear, natural voice feedback instructing the user to grant permissions in *System Settings -> Privacy & Security -> Accessibility*.

### 2.7 Multi-Model AI Routing & Offline Modes
- **Model registry**: Lists models across six profiles (`fast`, `reasoning`, `coding`, `vision`, `local`, `agent`). The registry is a catalog. EVA only calls the Claude Code CLI and Ollama.
- **Honest provider probes**: `ProviderProbe` runs the Claude Code CLI and queries Ollama on `127.0.0.1:11434`. The connection mode reflects what actually answered. Nothing reports ONLINE without a probe.
- **Ollama is optional**: Local inference works only when Ollama is installed and running. Ollama simulation is off by default and labeled SIMULATED when on.

### 2.8 4-Tier Security Policy & Tamper-Evident Audit
- **4 Deterministic Risk Tiers**:
  - `READ`: Non-mutating read operations allowed automatically.
  - `NORMAL`: Local actions allowed with audit (launching apps, `browser.open`, `vscode.open`, reminders).
  - `SENSITIVE`: Needs a y/N from the operator: `terminal.exec`, `fs.write`, `git.commit`, keyboard and mouse tools, `window.close`, the Claude Code task tools, WhatsApp send and calls, self-healing refactor, remote approve.
  - `CRITICAL`: Same approval as SENSITIVE and the fail-closed default for unknown tiers. No registered tool uses it today.
- **Local-only**: `LoopbackGuard` rejects any non-loopback Host or Origin on the web server and WebSocket gateway.
- **Real approvals**: The interactive shell asks `[y/N]` before SENSITIVE and CRITICAL tools. With no terminal it denies.
- **12 Capability Gates**: Fine-grained permissions (`eva permissions`). `ToolRouter` maps each tool to a capability and blocks it at dispatch when that capability is DENIED or REVOKED; undecided capabilities fall through to the risk-tier approval (`SYSTEM_INFO`, `APPLICATION_CONTROL`, `TERMINAL_EXECUTION`, `FILESYSTEM_READ`, `FILESYSTEM_WRITE`, `SCREEN_CAPTURE`, `INPUT_CONTROL`, `BROWSER_CONTROL`, `NETWORK_ACCESS`, `AI_PROVIDER_ACCESS`, `CREDENTIAL_ACCESS`, `EXTERNAL_COMMUNICATION`).
- **Tamper-Evident Hash Chain**: Tool requests, decisions and results are logged to `~/Library/Application Support/EVA/audit/audit.log` as a SHA-256 hash chain. The chain continues across restarts. `eva logs verify` checks it. Editing or reordering existing lines is detected. Truncating or replacing the whole file is not.
- **Device Pairing**: 6-digit one-time pairing codes and device tokens for the companion gateway.
- **Not protected**: A local user with shell access. Mutual TLS/WSS and HMAC sequence signing are not implemented, because the gateway is loopback-only. See the guide, section 11.

### 2.9 Executable CLI Command Family

```bash
# Context & tokens
eva context "<task>" [--budget N] [--out f]  # Ranked context pack on stdout (pipe into any agent)
eva tokens analyze "<task>"                  # Exact characters/lines: EVA pack vs repo source
eva tokens measure "<task>"                  # Exact pack tokens (2 tiny Claude Code calls, needs login)
eva tokens diff [--failing <file>]           # Context pack for git diff + failing test output
eva tokens [status|budget <limit>|prune <file> [symbol]]
eva compare "<task>" [--live]                # One task with vs without EVA
eva demo [--live] [--tests] [--tasks f] [--baseline f] [--out dir] [--rerender]  # Full report (HTML/MD/JSON)

# Instructions, prompts & skills
eva instructions [list|show <name>|check]    # The 12 instruction files EVA feeds into prompts
eva prompt "<task>" [--no-context] [--out f] # Refined prompt (pipe into claude -p)
eva prompt test                              # Check the refiner against instructions/prompt-tests.json
eva unslop [path...]                         # Banned AI-slop phrases in docs and code comments
eva skill [list|<name> ...]                  # e.g. skill status-report --since 7d [--tests]
eva route "<task>" [--role r] [--files N]    # Which model a task routes to, and why
eva build [--live] [--runs N] [--only ids] [--model m] [--run-tests] [--work dir] [--rerender]  # Generation demo, with vs without EVA

# Code quality & LOC
eva yagni "<task>"                           # YAGNI verdict and reuse matches
eva deadcode                                 # Unused imports, locals, parameters, exports
eva dupes                                    # Duplicated code blocks
eva gate [--tests]                           # Quality gate (blocks on problems introduced vs HEAD)
eva review <file|diff>                       # Code review: score with itemised deductions
eva refactor <file> [patch|--dry-run]        # Self-healing refactor loop with rollback
eva mode [lite|full|ultra|off]               # Anti-over-engineering mode

# Agent
eva [shell]                                  # Interactive voice & text shell
eva ask "<goal>"                             # Single-shot goal
eva plan "<goal>"                            # Show the plan (rules or LLM) without running it
eva run <tool> [paramsJson]                  # Run one tool directly
eva models [list|test]                       # List models, probe providers
eva ollama [status]                          # Local Ollama status
eva companion [status|pair|serve]            # Companion gateway (127.0.0.1 only)
eva benchmark [all|intent|context|latency|security]

# System
eva setup | doctor | status                  # Workspace, 11-point diagnostics, storage and gates
eva permissions [list|grant|deny|revoke] [CAPABILITY]
eva devices [list|revoke <id>]
eva logs [--tail <n> | clear | verify]       # Audit trail; verify checks the hash chain
eva config [show|get|set]
eva update [--check|verify|stage]
eva uninstall [--purge]
```

---

## 3. Current Progress & Verification Matrix

### 3.1 What Is Done

```
Phase 0  [✓] Product Definition & Threat Model
Phase 1  [✓] Development Environment & Foundations (Zod, Scrubbed Logger, Typed Errors)
Phase 2  [✓] Mac Agent Core & Policy Router (4 risk tiers; 39 tools registered today)
Phase 3  [✓] Device pairing (6-digit code, device tokens) for the loopback gateway
Phase 4  [✓] Voice System (Apple Speech STT + natural human Tara TTS + interruption)
Phase 5  [✓] Desktop Control (Window management, keyboard typing/shortcuts, mouse click)
Phase 6  [✓] Claude Code Integration (Automated review, headless runner, limit detection)
Phase 7  [✓] Autonomous Agent Brain (Goal enhancement, multi-step planning, verification)
Phase 8  [✓] Structured Memory Engine (Persistent project context, dialogue state)
Phase 9  [✓] Screen Vision Inspection (Native Apple Vision VNRecognizeTextRequest OCR)
Phase 10 [✓] Browser & Web Automation (Chrome/Safari control, UNTRUSTED_CONTENT tags)
Phase 11 [✓] Developer Integrations (Git status/commit, Reminders, Mac system status)
Phase 12 [✓] Security Hardening (8 adversarial attack vectors mitigated)
Phase 13 [✓] Capability Permissions (12 gates, TTL expiry, 0700 file modes)
Phase 14 [✓] Multi-Model AI Router (Dynamic selection, ONLINE/DEGRADED/OFFLINE)
Phase 15 [✓] Health Diagnostics & EvaDoctor (11-point automated diagnostic engine)
Phase 16 [✓] CLI Command Family & Binary Launcher (14 standalone CLI commands)
Phase 17 [✓] Packaging & Distribution (Package tarball, SHA256 checksums, SBOM)
Phase 18 [✓] Repo context engine (TS compiler AST, tf-idf ranking, token budget, diff mode, measured baselines)
Phase 19 [✓] Pragmatic coding system (YAGNI ladder, AST code reviewer, dead code, duplicates, quality gate)
Phase 20 [✓] Autonomous Self-Healing Refactor Loop (DiffEngine, Vitest Loop, Auto-Rollback Guarantee)
Phase 21 [✓] Loopback WebSocket gateway and client class (no iOS app exists)
Phase 22 [✓] Optional Ollama integration and benchmark suite (methods stated)
Phase 23 [✓] Local-only hardening, real approvals, audit chain verify, demo harness (`eva demo`)
```

### 3.2 Audited Runtime Bug Fixes

Runtime bugs found during verification, root-caused and fixed:
1. **Claude Dialogue Query Leakage**: Fixed in `AgentBrain.ts`; Claude queries no longer fall back to unrelated tool outputs.
2. **VS Code Terminal Keystrokes**: Fixed in `VSCodeTool.ts`; catches error 1002 and warns the user about Accessibility permissions.
3. **WhatsApp Keystroke Error 1002**: Added `isAccessibilityError()` and automatic URL scheme fallback (`whatsapp://send?text=...`).
4. **Actionable Failure Explanations**: Switched from opaque *"Action failed."* to descriptive explanations while filtering raw stack traces to prevent droning voice output.
5. **Package-Root Native Binary Resolution**: `TerminalVoiceListener`, `ScreenVisionTool`, and `EvaDoctor` resolve `bin/` via `import.meta.url`, making `eva` executable from any working directory.
6. **Session Context Hydration**: Constructor of `AgentBrain` hydrates `lastExecution` from `MemoryStore`, preserving state across restarts.
7. **Git Repository Boundary Handling**: Returns structured `NOT_A_GIT_REPOSITORY` errors when executed outside git trees.
8. **Shell approvals**: The shell used to auto-approve SENSITIVE tools, and `AgentBrain` checked the wrong error code so approval never fired. It now asks `[y/N]`.
9. **Audit chain across restarts**: The hash chain restarted at genesis on every launch. It now continues, and `eva logs verify` checks it.
10. **Shell injection** in Claude Code launches fixed (`shellQuote`).

### 3.3 Diagnostics & Test Pass Rate

2026-11-30 (project owner's run; one voice test speaks aloud): 61 test files, 435 tests pass. `eva doctor` (2026-11-30): 11 passed, 0 warnings, 0 failed. `eva gate` (2026-11-30): PASSED. The gate depends on the working tree, so run it before you quote it. Known debt it does not block: `core/planner/AgentBrain.ts` scores 10/100.

---

## Instructions, prompts, skills, routing and build

- **Instructions folder.** `instructions/` holds 12 rule files (unslop, pragmatic-coding, testing, web-ui, ...) with a format contract in `instructions/README.md`. A project overrides or adds files with its own `instructions/` folder; the same `name` wins. `eva instructions list|show|check`. [Guide, section 5](EVA_IMPLEMENTATION_GUIDE.md#5-the-instructions-folder).
- **Refined prompt.** `eva prompt "<task>"` builds a deterministic prompt (Task, Working directory, Constraints, Acceptance criteria, Out of scope, Expected output, repository context) from the instructions selected for the task. `eva prompt "<task>" | claude -p`. [Section 6](EVA_IMPLEMENTATION_GUIDE.md#6-prompt-refinement-and-eva-prompt-test).
- **Unslop.** `eva unslop` finds banned phrases in docs and code comments. [Section 6](EVA_IMPLEMENTATION_GUIDE.md#6-prompt-refinement-and-eva-prompt-test).
- **Skills.** `eva skill status-report --since 7d` reports what changed in a period, its effect on the project (typecheck, gate, review score, LOC) and how the changes are verified. [Section 10.5](EVA_IMPLEMENTATION_GUIDE.md#105-status-report-reference).
- **Model routing.** `eva route "<task>"`: small tasks go to `claude-haiku-5-5`, medium to `claude-sonnet-5-5`, heavy and the planner to `claude-opus-5-5`; `--model` always wins. [Section 7](EVA_IMPLEMENTATION_GUIDE.md#7-model-routing).
- **Generation demo.** `eva build --live --runs 1` has Claude Code generate a calculator page and a restaurant menu in empty folders, once from the bare task and once from the EVA prompt, and reports measured tokens, time and cost plus exact file, line and quality counts in `docs/demo/build-latest/report.html`. One live run exists (2026-11-29); its result is inconclusive on tokens, see the demo section below. [Guide, section 12.1](EVA_IMPLEMENTATION_GUIDE.md#121-eva-build-generation-comparison).

---

## Demo: with vs without EVA

How savings are measured: only live runs measure tokens. `eva demo --live [--runs N] [--only ids]` runs the real Claude Code CLI per task, WITHOUT EVA (the task prompt alone) and WITH EVA (the task prompt plus the EVA context pack), with identical controlled flags (`--restricted --strict-mcp-config --tools Read,Grep,Glob`). The numbers are Claude Code's own usage reports in Claude's tokenizer. Per run: `inputTotal = input_tokens + cache_creation_input_tokens + cache_read_input_tokens`. Per pair of runs the report shows the difference, a 95% confidence interval and whether it excludes 0. Raw streams are saved to `docs/demo/latest/raw/`. There is no estimated baseline and no character-based token estimate. The formulas, statistics and expected questions are in [the guide, section 13](EVA_IMPLEMENTATION_GUIDE.md#13-how-every-number-is-computed).

**Generation demo (`eva build`): one live run, 2026-11-29.** `eva build --live --runs 1` on API billing; the without side used Claude Code's default model (`claude-fable-5-2`), the with-EVA side the routed `claude-sonnet-5-5`. Source: `docs/demo/build-latest/report.md`.

| Metric | Calculator without / with EVA | Menu without / with EVA |
|---|---|---|
| Tokens, all models | 24,309 / 29,874 (EVA +22.9%) | 41,013 / 30,632 (EVA -25.3%) |
| Cost, USD | 0.2693 / 0.0732 | 0.5157 / 0.0742 |
| Time, ms | 28,610 / 22,708 | 64,494 / 24,254 |
| Files, lines | 1, 277 / 6, 176 | 1, 519 / 8, 125 |
| README, .gitignore, tests | no / yes, passing (6 of 6) | no / yes, passing (4 of 4) |

Pooled token savings: +1.2%, 95% interval -305% to +307.5%, n=2. **Not statistically established.** Cost and time mix the prompt effect with the model effect (Fable 5.2 against Sonnet 5.5). The two sides also built different products with the short task wording (a 19-button keypad against a two-number form; a whole restaurant site against a navigation only), so line counts partly reflect scope. `docs/demo/build-tasks.json` now lists the features precisely for future runs. What differs by exact count: the EVA side shipped a README, a `.gitignore` and passing tests. The whole run cost about $0.93. A same-model rerun (`--model claude-sonnet-5-5`) to isolate the prompt has not been run. Details, formulas and the two-run protocol: [guide, section 12.1](EVA_IMPLEMENTATION_GUIDE.md#121-eva-build-generation-comparison).

**Context-pack demo (`eva demo`): no live result.** The savings figure will come only from `eva demo --live`, and it can be small or negative on small tasks, because Claude Code's own system prompt is a fixed overhead and a real agent may open only one or two files. Answer quality is not scored automatically; compare the saved answers side by side.

Two laptops, same repo, same commit, same 5 tasks (`docs/demo/tasks.json`). Claude Code runs = tasks x runs x 2 (5 x 3 x 2 = 30 with 3 runs), and each uses your Claude quota:

```bash
# Laptop B (plain Claude Code, no EVA, no npm install needed): saves RAW streams
node scripts/baseline_without_eva.mjs --runs 3 --out baseline.json

# Laptop A: copy baseline.json over, then run only the WITH side
eva demo --live --runs 3 --baseline baseline.json
open docs/demo/latest/report.html
```

Tokens are comparable across machines; time is not. A small test first: `eva demo --live --runs 1 --only explain-audit-chain`.

No network or Claude login? `eva demo` builds an offline report with exact counts only (pack characters, lines and files, repo source size, EVA prep time, dead code, duplicates, review score, gate result, YAGNI decisions) and makes no savings claim. In the offline report of 2026-11-29T18:41:34Z the packs are 19,704 to 26,501 characters (426 to 601 lines, 6 to 20 files) against 1,308,774 characters of repo source (32,765 lines, 163 files); EVA prep time 43 to 155 ms; average review score 86.9/100 (EVA's own rubric); gate PASS (tests not run). On 2026-11-30 `eva deadcode` reports 25 deletable LOC in 377 findings and `eva dupes` 870 duplicated LOC in 83 blocks.

Demo order: `eva doctor`, `eva instructions list`, `eva prompt ... --no-context`, `eva route ...`, `eva build --rerender` (free, re-renders the saved live report) and open `docs/demo/build-latest/report.html`, `eva gate`, `eva skill status-report --since 7d`. `--live` runs need a Claude login and are billed on API billing.

Full runbook and talk track: [the guide, section 12](EVA_IMPLEMENTATION_GUIDE.md#12-the-demo) and the [workflows, section 10](EVA_IMPLEMENTATION_GUIDE.md#10-workflows).

---

## 4. Architecture: Context & Token Engine (Phase 18)

```mermaid
flowchart LR
    Repo[git ls-files] --> AST[TS compiler AST / regex for py go java rb]
    AST --> Cache[(Index cache: mtime + size)]
    Cache --> Rank[tf-idf rank symbols for the task]
    Rank --> Pack[Full source of top symbols + signatures of dependencies + repo map]
    Pack --> Budget[Token budget]
    Budget --> Model[Claude Code / any agent]
```

### 4.1 The Context Tax & Token Bloat Problem
AI agents frequently fail because they re-read entire repositories for every minor task. This creates a severe **"context tax"**:
- Excessive prompt tokens consume API quotas in minutes.
- Irrelevant files dilute model attention, leading to hallucinations and subtle regressions.
- Providers enforce weekly or daily rate limits that disrupt autonomous workflows.

### 4.2 How the context engine works
`core/context/RepoContextEngine.ts`:
- **Index**: Symbols per file (name, signature, line range, referenced identifiers). TypeScript and JavaScript use the TypeScript compiler API. Python, Go, Java and Ruby use regex.
- **Cache**: Keyed by file mtime and size. Unchanged files are not re-parsed.
- **Rank**: tf-idf of the task terms against symbol names and bodies.
- **Pack**: Full source of the top symbols (up to 55% of the budget), signatures of what they depend on (up to 80%), then a compact repo map. Default internal budget 8,000 (a heuristic used only to cut the pack, never reported as a result).
- **Diff mode** (`eva tokens diff`): git diff, the enclosing functions, and failing test output.
- **Measuring the pack**: `eva tokens analyze "<task>"` prints exact characters, lines and files of the pack versus the repo source. `eva tokens measure "<task>"` makes two single-turn Claude Code calls and prints `packTokensExact = firstTurnInput(with) - firstTurnInput(without)`, the pack's exact size in Claude's tokens. An earlier character-based estimate and an invented "naive agent" baseline were removed.

Daily use:

```bash
eva context "<task>" | claude -p "<task>"
eva tokens diff --failing out.txt
```

### 4.3 Token budget gauge
`eva tokens status` and `eva tokens budget <limit>` track a daily token budget. `eva tokens prune <file> [symbol]` prints one symbol slice instead of a whole file.

### 4.4 Limits
- Retrieval is keyword statistics. If the task words do not match the code's vocabulary, it can miss the right symbol.
- Only TypeScript and JavaScript have a real AST.

---

## 5. Pragmatic AI Architecture: YAGNI Ladder & Code Review (Phase 19)

```mermaid
flowchart TD
    Task[Coding Requirement] --> Q1{1. Is this feature strictly necessary?}
    Q1 -- No --> Skip[Skip / Reject (YAGNI)]
    Q1 -- Yes --> Q2{2. Does it already exist in the codebase?}
    Q2 -- Yes --> Reuse[Reuse existing code / helper]
    Q2 -- No --> Q3{3. Can Node / standard library solve it?}
    Q3 -- Yes --> StdLib[Use Standard Library (node:fs, node:crypto, etc.)]
    Q3 -- No --> Q4{4. Can native OS / platform utility do it?}
    Q4 -- Yes --> Platform[Use Native Platform Capability (osascript, pmset, clang)]
    Q4 -- No --> Q5{5. Can an installed dependency handle it?}
    Q5 -- Yes --> Dep[Use existing dependency (zero new npm installs)]
    Q5 -- No --> Q6{6. Can it be written in a clean one-liner?}
    Q6 -- Yes --> Simple[Implement simple one-liner / pure function]
    Q6 -- No --> Write[Write minimal, focused, strongly typed code]
```

### 5.1 The YAGNI Decision Ladder
AI coding assistants naturally default to over-engineering: creating new abstraction layers, inventing factory patterns, and installing third-party npm packages for simple tasks.

`eva yagni "<task>"` walks this ladder and reports the first rung that holds and the decision, with real reuse matches from your repo. It prints no line counts:
1. **Necessity**: Is this code explicitly requested or strictly necessary? If not, do not write it.
2. **Codebase Reuse**: Search the codebase for an existing helper or utility before creating a new one.
3. **Standard Library**: Check if `node:fs`, `node:path`, `node:crypto`, `node:os`, or ES2024 features solve the problem natively.
4. **Native Platform**: Check if a native macOS/Linux CLI command (`screencapture`, `osascript`, `pmset`) handles it directly.
5. **Installed Dependencies**: Check `package.json` to reuse existing packages; forbid installing new npm packages without user authorization.
6. **Minimal Complexity**: Can the solution be expressed in a single clean function or one-liner?
7. **Minimal Code Implementation**: Only if steps 1–6 are exhausted, write the minimum amount of code required to satisfy the contract.

### 5.2 Anti-Over-Engineering Modes (Lite / Full / Ultra)

| Mode | Behavior | Use Case |
|------|----------|----------|
| `lite` | Standard engineering guardrails; warns on duplicate abstractions | General development & scripting |
| `full` *(Default)* | Strictly enforces the 7-step YAGNI ladder; forbids new abstractions without approval | Production features & bug fixes |
| `ultra` | Aggressive code deletion; actively simplifies, inlines trivial functions, and removes dead code | Refactoring & codebase compression |
| `off` | Unrestricted generation | Exploratory prototyping |

### 5.3 Code review, dead code, duplicates, quality gate
- **Reviewer** (`eva review`): AST-based, score 0-100 with itemised, per-rule capped deductions. Secret scan included.
- **Dead code** (`eva deadcode`): TypeScript unused diagnostics plus exports no file imports.
- **Duplicates** (`eva dupes`): repeated code blocks, every location listed.
- **Quality gate** (`eva gate [--tests]`): typecheck, review, secret scan, dead code, duplicates. "Clean as you code": blocks on problems introduced versus HEAD. Old debt is reported but does not block. Works as a pre-commit hook or CI step (examples in the guide).
- **Self-healing refactor** (`eva refactor`): applies a change, runs tests, rolls back on failure.

### 5.4 Loopback WebSocket gateway and client class (Phase 21)
- **Zero-dependency RFC 6455 gateway** on `node:http`, `node:net` and `node:crypto`. It serves on `127.0.0.1` only and rejects non-loopback Host and Origin.
- **Pairing**: 6-digit one-time codes and device tokens.
- **Remote approvals**: the gateway can broadcast an approval request to a paired client.
- **No iOS app exists.** `core/companion/EvaMobileClient.ts` is a client class used for testing the protocol.
- Mutual TLS/WSS and HMAC sequence signing are not implemented. They are not needed while only loopback connections are accepted.

### 5.5 Optional local inference and benchmarks (Phase 22)
- **Ollama** is used only when it is installed and running (`eva ollama status`). Otherwise EVA says it is not running. Simulation is off by default and labeled SIMULATED when on.
- **Benchmark suite** (`eva benchmark`): each benchmark prints its method. The intent benchmark is 15 hand-written phrases graded by the same rules, so it is a regression check, not a measure of general accuracy. Earlier claims of 100% accuracy and 1.000 F1 came from that set and should not be read as a general result. Fabricated baselines were removed.

---

## 6. Known Limitations & Next Steps

- Capability gates block only explicit DENIED/REVOKED states. Undecided (REQUESTED) capabilities are allowed through to the risk-tier approval rather than requiring a grant first.
- `fs.write`, `keyboard.*`, `mouse.click`, `window.close` and the Claude Code task tools are SENSITIVE and ask y/N.
- The audit log is tamper-evident, not tamper-proof (no off-machine anchor). A local user with shell access is outside the threat model.
- The one live generation run (n=2) does not establish a token saving or cost. No live `eva demo` (context pack) result exists.
- `eva structure` and `eva nonsense` are being added; a written design step is not built.
- Answer quality is not scored automatically in the demo.
- WhatsApp tools run only when your own words name WhatsApp; sending and calling are SENSITIVE (y/N).
- Only TypeScript and JavaScript use a real AST.
- No iOS app.

Full list and next steps: [Implementation Guide, section 16](EVA_IMPLEMENTATION_GUIDE.md#16-known-limitations-and-next-steps).

---

## 7. Quickstart & Installation

### Prerequisites
- macOS (Apple Silicon or Intel). Most tools target macOS; Linux is not tested.
- Node.js 22
- Clang / Xcode Command Line Tools (on macOS for native STT and Vision binaries)

### 1. Installation
```bash
# Clone the repository
git clone https://github.com/AmanVerma1067/EVA.git
cd EVA

# Install dependencies
npm ci

# Compile native binaries and build TypeScript artifacts
npm run build
```

### 2. Diagnostics & System Setup
```bash
# Run first-run workspace initialization (~/Library/Application Support/EVA/)
npm run cli -- setup

# Run 11-point system diagnostics
npm run doctor
```

### 3. Running Tests
```bash
# Run the full test suite (61 files, 435 tests on 2026-11-30; one voice test speaks aloud).
# Tests use a temp EVA_HOME and block open/osascript/code/claude (EVA_TEST_GUARD).
npm test

# Run the security tests only
npm run test:security
```

### 4. Claude Code login (needed for live demo runs and the LLM planner)
```bash
claude
# then at the prompt:
/login
```

### 5. Interactive Voice & Terminal Shell
```bash
# Launch EVA voice & text agent
npm run voice

# Or invoke directly via binary (needs `npm run build`)
./bin/eva

# Optional: install the `eva` command
npm link
```

Speak or type naturally:
- `[Hold Spacebar / Type]`: *"how is my mac doing?"*
- `[Hold Spacebar / Type]`: *"open D2S in VS Code and start Claude"*
- `[Hold Spacebar / Type]`: *"send meeting at 5pm to Priya on WhatsApp"* (asks y/N first: SENSITIVE)
- `[Hold Spacebar / Type]`: *"what was the response of Claude Code?"*
