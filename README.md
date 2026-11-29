# EVA — Executive Voice Assistant

**EVA** is a private, permission-driven AI operating layer for macOS and Linux developers. It combines natural voice/CLI orchestration, deterministic 4-tier security enforcement, AST-based token optimization, pragmatic YAGNI code auditing, autonomous self-healing refactors, an RFC 6455 WebSocket companion gateway, local offline LLM inference (Ollama), and an academic evaluation benchmark suite.

---

## 1. Current Codespace Directory & File Structure

```text
EVA/
├── package.json                  # Project manifest, scripts (build, test, cli, doctor, voice)
├── package-lock.json             # Dependency lockfile
├── tsconfig.json                 # Strict TypeScript compiler configuration
├── vitest.config.ts              # Vitest test runner configuration
├── .gitignore                    # Git ignore rules (.eva/, dist/, node_modules/, compiled binaries)
├── README.md                     # Single source of documentation for this workspace
│
├── bin/                          # CLI binary launcher & native macOS Objective-C sources
│   ├── eva                       # Executable CLI launcher script
│   ├── eva-vision.m              # Native macOS Apple Vision OCR source (VNRecognizeTextRequest)
│   └── eva-voice-capture.m       # Native macOS Speech & AVFoundation Push-to-Talk capture source
│
├── src/                          # Application entrypoints
│   ├── index.ts                  # Runtime factory (createEvaRuntime), tool registration (37 tools) & shell
│   ├── cli.ts                    # Unified CLI command dispatcher (runCli)
│   └── server.ts                 # HTTP voice server & WebSocket gateway host
│
├── core/                         # Core architecture subsystems
│   ├── companion/                # Mobile companion RFC 6455 WebSocket gateway & reference client
│   │   ├── WebSocketGateway.ts   # Zero-dependency RFC 6455 WS server, HMAC auth & biometric approvals
│   │   └── EvaMobileClient.ts    # RFC 6455 reference client & test harness
│   ├── config/
│   │   └── Config.ts             # Zod-validated runtime configuration loader
│   ├── context/                  # AST context analysis & token budget management
│   │   ├── ASTSymbolParser.ts    # Symbol & structural outline parser (TS/JS/Py)
│   │   ├── ContextPruner.ts      # Semantic compaction & diff slicing
│   │   └── TokenBudgetRadar.ts   # Live token usage gauges & multi-provider cost tracking
│   ├── conversation/
│   │   └── EmailDraftCoordinator.ts # Multi-turn email composition state coordinator
│   ├── distribution/             # Workspace isolation, platform guards, updates & packaging
│   │   ├── DistributionService.ts # Artifact inspection & workspace cache cleanup
│   │   ├── EvaHomeManager.ts     # Private ~/.eva / XDG directory & 0700 permission manager
│   │   ├── PlatformGuard.ts      # macOS/Linux enforcement (blocks unsupported platforms)
│   │   ├── ReleaseVerifier.ts    # Cryptographic manifest & SHA-256 artifact verifier
│   │   └── UpdateManager.ts      # Release verification & atomic update staging
│   ├── errors/
│   │   └── EvaError.ts           # Typed error hierarchy & severity classification
│   ├── evaluation/
│   │   └── AcademicBenchmarkSuite.ts # Intent, token compression, latency & security benchmark runner
│   ├── health/
│   │   └── EvaDoctor.ts          # 11-point system & environment diagnostic engine
│   ├── inference/
│   │   └── LocalInferenceEngine.ts # Local Ollama / Llama / DeepSeek streaming client & offline fallback
│   ├── logger/
│   │   └── Logger.ts             # Structured JSON logger with automatic secret scrubbing
│   ├── memory/
│   │   └── MemoryStore.ts        # Persistent session & project execution memory store
│   ├── orchestrator/             # 15-stage deterministic NLU & multi-agent orchestration pipeline
│   │   ├── CapabilityResolver.ts
│   │   ├── ContextManager.ts
│   │   ├── EntityResolver.ts
│   │   ├── EnvironmentInspector.ts
│   │   ├── ExecutionEngine.ts
│   │   ├── IntentResolver.ts
│   │   ├── ObservationEngine.ts
│   │   ├── OrchestratorPipeline.ts
│   │   ├── PlanEvaluator.ts
│   │   ├── PlannerOrchestrator.ts
│   │   ├── RecoveryEngine.ts
│   │   ├── ResponseGenerator.ts
│   │   ├── RoleManager.ts
│   │   ├── SpeechNormalizer.ts
│   │   ├── TaskStatus.ts
│   │   ├── VerificationEngine.ts
│   │   └── types.ts
│   ├── planner/
│   │   ├── AgentBrain.ts         # High-level goal planner, safety gate wiring & tool execution loop
│   │   └── PromptEnhancer.ts     # Conversational prompt cleanup & command normalization
│   ├── pragmatic/                # Anti-over-engineering & static code review subsystem
│   │   ├── CodeReviewAuditor.ts  # Quality scoring, secret leak detection, eval/hollow-test checks
│   │   └── YagniDecisionLadder.ts # 7-step YAGNI decision ladder & lite/full/ultra/off modes
│   ├── providers/
│   │   ├── AIRouter.ts           # Dynamic model selector & ONLINE/DEGRADED/OFFLINE mode manager
│   │   └── ModelRegistry.ts      # Multi-provider metadata catalog (Anthropic, Ollama, local vision)
│   ├── refactor/
│   │   ├── DiffEngine.ts         # Unified diff parser & atomic multi-file patch engine
│   │   └── SelfHealingLoop.ts    # Snapshot -> YAGNI -> patch -> audit -> Vitest loop with auto-rollback
│   ├── session/
│   │   └── SessionManager.ts     # Device registration & TTL-bound session lifecycle
│   └── tools/
│       ├── ToolContract.ts       # Core tool interface, RiskLevel, VerificationResult & context contracts
│       ├── ToolRegistry.ts       # Tool registration & manifest store
│       └── ToolRouter.ts         # Schema validation, policy gate, execution & verification router
│
├── security/                     # Zero-trust policy, pairing, permissions & audit logging
│   ├── audit/
│   │   └── AuditLogger.ts        # Tamper-evident SHA-256 hash-chained audit trail
│   ├── pairing/
│   │   └── DevicePairingManager.ts # 6-digit pairing codes, HMAC-SHA256 tokens & device revocation
│   ├── permissions/
│   │   └── CapabilityPermissions.ts # 12 fine-grained capability permission gates
│   └── policy/
│       └── PolicyEngine.ts       # Deterministic risk-tier evaluator & destructive command blocker
│
├── tools/                        # 37 registered system, desktop, developer & analysis tools
│   ├── application/              # AppLaunchTool.ts, AppStatusTool.ts
│   ├── browser/                  # BrowserTool.ts (open, read_page)
│   ├── claude/                   # ClaudeCodeTool.ts (review_project, complete_task), ClaudeStatusTool.ts
│   ├── developer/                # BenchmarkTools.ts, CompanionTools.ts, ContextTools.ts,
│   │                             # GitTool.ts, PragmaticTools.ts, RefactorTools.ts, VSCodeTool.ts
│   ├── filesystem/               # FileReadTool.ts, FileSearchTool.ts, FileWriteTool.ts
│   ├── macos/                    # KeyboardTool.ts, MouseTool.ts, WindowTool.ts
│   ├── messaging/                # WhatsAppTool.ts (send_message, call, video_call)
│   ├── screen/                   # ScreenCaptureTool.ts, ScreenVisionTool.ts
│   ├── system/                   # MacSystemStatusTool.ts, RemindersTool.ts
│   └── terminal/                 # TerminalExecTool.ts, TerminalOutputTool.ts
│
├── voice/                        # Voice capture & speech synthesis
│   ├── TerminalVoiceListener.ts  # Native macOS Push-to-Talk wrapper with headless/Linux CLI fallback
│   └── VoiceSystem.ts            # Speech output engine (macOS `say` / silent fallback)
│
└── tests/                        # 44 Vitest test suites (267 passing tests)
    ├── security/                 # adversarial_attacks, malicious_commands, path_traversal
    └── unit/                     # companion, context, core, distribution, evaluation, inference,
                                  # orchestrator, pragmatic, refactor, security, tools, voice
```

---

## 2. Registered Tools (37 Tools)

Every tool implements `ToolContract` (`core/tools/ToolContract.ts`) with Zod input/output schemas, explicit risk levels, execution timeouts, and post-execution verification.

| Category | Tool Name | Risk Level | Source File |
|---|---|---|---|
| **Applications** | `app.launch` | `NORMAL` | `tools/application/AppLaunchTool.ts` |
| | `app.status` | `READ` | `tools/application/AppStatusTool.ts` |
| **Terminal** | `terminal.exec` | `NORMAL` | `tools/terminal/TerminalExecTool.ts` |
| | `terminal.output` | `READ` | `tools/terminal/TerminalOutputTool.ts` |
| **Filesystem** | `fs.read` | `READ` | `tools/filesystem/FileReadTool.ts` |
| | `fs.write` | `NORMAL` | `tools/filesystem/FileWriteTool.ts` |
| | `fs.search` | `READ` | `tools/filesystem/FileSearchTool.ts` |
| **Desktop & Input** | `window.list` | `READ` | `tools/macos/WindowTool.ts` |
| | `window.focus` | `NORMAL` | `tools/macos/WindowTool.ts` |
| | `window.close` | `NORMAL` | `tools/macos/WindowTool.ts` |
| | `keyboard.type` | `NORMAL` | `tools/macos/KeyboardTool.ts` |
| | `keyboard.shortcut` | `NORMAL` | `tools/macos/KeyboardTool.ts` |
| | `mouse.click` | `NORMAL` | `tools/macos/MouseTool.ts` |
| **Screen & Vision** | `screen.capture` | `READ` | `tools/screen/ScreenCaptureTool.ts` |
| | `screen.inspect` | `READ` | `tools/screen/ScreenVisionTool.ts` |
| **Browser** | `browser.open` | `NORMAL` | `tools/browser/BrowserTool.ts` |
| | `browser.read_page` | `READ` | `tools/browser/BrowserTool.ts` |
| **Messaging** | `whatsapp.send_message` | `NORMAL` | `tools/messaging/WhatsAppTool.ts` |
| | `whatsapp.call` | `NORMAL` | `tools/messaging/WhatsAppTool.ts` |
| | `whatsapp.video_call` | `NORMAL` | `tools/messaging/WhatsAppTool.ts` |
| **System** | `reminders.add` | `NORMAL` | `tools/system/RemindersTool.ts` |
| | `system.mac_status` | `READ` | `tools/system/MacSystemStatusTool.ts` |
| **Developer & Git** | `vscode.open` | `NORMAL` | `tools/developer/VSCodeTool.ts` |
| | `claude.review_project` | `NORMAL` | `tools/claude/ClaudeCodeTool.ts` |
| | `claude.complete_task` | `NORMAL` | `tools/claude/ClaudeCodeTool.ts` |
| | `claude.status` | `READ` | `tools/claude/ClaudeStatusTool.ts` |
| | `git.status` | `READ` | `tools/developer/GitTool.ts` |
| | `git.commit` | `SENSITIVE` | `tools/developer/GitTool.ts` |
| **Context Engine** | `context.analyze` | `READ` | `tools/developer/ContextTools.ts` |
| | `context.budget` | `READ` | `tools/developer/ContextTools.ts` |
| **Pragmatic / YAGNI** | `pragmatic.yagni_eval` | `READ` | `tools/developer/PragmaticTools.ts` |
| | `code.review` | `READ` | `tools/developer/PragmaticTools.ts` |
| **Self-Healing Refactor** | `dev.self_healing_refactor` | `SENSITIVE` | `tools/developer/RefactorTools.ts` |
| **Companion Gateway** | `companion.gateway_status` | `READ` | `tools/developer/CompanionTools.ts` |
| | `companion.remote_approve` | `SENSITIVE` | `tools/developer/CompanionTools.ts` |
| **Benchmarks & Local AI** | `benchmark.run` | `READ` | `tools/developer/BenchmarkTools.ts` |
| | `inference.local_status` | `READ` | `tools/developer/BenchmarkTools.ts` |

---

## 3. CLI Commands (`src/cli.ts`)

Run via `npx tsx src/cli.ts <command>` or `./bin/eva <command>` (after building):

```bash
# Core Runtime & Agent Commands
eva [shell]                                   # Interactive voice & text shell
eva setup                                     # Initialize private EVA workspace (~/.eva)
eva doctor                                    # Run system, tool & security diagnostics
eva status                                    # Workspace storage, AI mode & active gates
eva ask "<prompt>"                            # Execute a natural-language goal
eva plan "<goal>"                             # Non-mutating execution plan preview
eva run <toolName> [paramsJson]               # Invoke any registered tool directly

# Context & Token Optimization (core/context/)
eva tokens status                             # Live token usage radar & gauges
eva tokens budget <limit>                     # Configure token budget ceiling
eva tokens analyze <file>                     # AST symbol outline & compression estimate
eva tokens prune <file> [symbol]              # Extract targeted semantic slice

# Pragmatic Coding & Self-Healing Refactor (core/pragmatic/, core/refactor/)
eva mode [lite|full|ultra|off]                # Inspect/set YAGNI enforcement mode
eva review <file|diff>                        # Quality score, secret-leak & anti-bloat audit
eva yagni "<task>"                            # Evaluate proposal against 7-step YAGNI ladder
eva refactor <file> [patch|--dry-run|--goal]  # Atomic refactor + test loop with auto-rollback

# Companion Gateway & Local AI / Benchmarks (core/companion/, core/inference/, core/evaluation/)
eva companion [status|pair|serve|revoke]      # RFC 6455 gateway, pairing & remote approvals
eva ollama [status|models]                    # Local Ollama / DeepSeek / Llama status
eva benchmark [all|intent|context|latency|security] # Quantitative evaluation & LaTeX table

# Security, Models & Maintenance
eva permissions [list|grant|deny|revoke]      # Manage 12 capability gates
eva models [list|test]                        # Inspect model registry & dynamic routing
eva devices [list|revoke <id>]                # Manage paired devices
eva logs [--tail <n> | clear]                 # Inspect audit & runtime logs
eva config [show|get|set]                     # View/update config in ~/.eva/config/settings.json
eva update [--check|verify|stage]             # Check updates or verify/stage release bundles
eva uninstall [--purge]                       # Safe uninstall with optional data purge
```

---

## 4. Quickstart & Verification

### Prerequisites
- **OS**: macOS (Apple Silicon / Intel) or Linux (x64 / ARM64)
- **Runtime**: Node.js `>= 20.0.0`

### Build & Run Tests
```bash
# Compile TypeScript -> dist/
npm run build

# Type-check without emitting build artifacts
npm run typecheck

# Run full automated suite (44 test files, 267 tests)
npm test

# Run security & adversarial suites only
npm run test:security
```

### Live Demo Commands
```bash
npx tsx src/cli.ts doctor
npx tsx src/cli.ts plan "open D2S in VS Code and review with Claude Code"
npx tsx src/cli.ts ask "what is the git status?"
npx tsx src/cli.ts tokens analyze core/companion/WebSocketGateway.ts
npx tsx src/cli.ts yagni "build a custom WebSocket server factory with Redis caching just in case"
npx tsx src/cli.ts review core/companion/WebSocketGateway.ts
npx tsx src/cli.ts companion pair "Aman's iPhone"
npx tsx src/cli.ts ollama status
npx tsx src/cli.ts benchmark all
```
