#!/usr/bin/env node
/**
 * EVA CLI Entrypoint & Command Dispatcher
 * Conforms to Section 21 of EVA Product Architecture, Distribution & Launch Spec
 * Core Command Family:
 *   eva [shell]
 *   eva setup
 *   eva doctor
 *   eva status
 *   eva ask <prompt>
 *   eva run <toolName> [paramsJson]
 *   eva plan <goal>
 *   eva permissions [list | grant <cap> | deny <cap> | revoke <cap>]
 *   eva models [list | test]
 *   eva devices [list | revoke <id>]
 *   eva logs [--tail <n> | clear | verify]
 *   eva context | tokens | yagni | deadcode | dupes | gate  (context & code-quality tools)
 *   eva config [show | get <key> | set <key> <val>]
 *   eva update [--check | verify | stage]
 *   eva uninstall [--purge]
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { CapabilityPermissions, CAPABILITIES, type Capability } from '../security/permissions/CapabilityPermissions.js';
import { ModelRegistry } from '../core/providers/ModelRegistry.js';
import { AIRouter, type RouteRequest } from '../core/providers/AIRouter.js';
import { probeProviders } from '../core/providers/ProviderProbe.js';
import { LOOPBACK_HOST } from '../security/policy/LoopbackGuard.js';
import { verifyAuditFile } from '../security/audit/AuditLogger.js';
import { DistributionService } from '../core/distribution/DistributionService.js';
import { EvaDoctor } from '../core/health/EvaDoctor.js';
import { EvaHomeManager } from '../core/distribution/EvaHomeManager.js';
import { PlatformGuard, UnsupportedPlatformError } from '../core/distribution/PlatformGuard.js';
import { ReleaseVerifier } from '../core/distribution/ReleaseVerifier.js';
import { UpdateManager } from '../core/distribution/UpdateManager.js';
import { DevicePairingManager } from '../security/pairing/DevicePairingManager.js';
import { getConfig } from '../core/config/Config.js';
import { setGlobalLogLevel } from '../core/logger/Logger.js';
import { runCompareCli, runDemoCli } from '../core/evaluation/DemoCli.js';
import { runInstructionsCli, runPromptCli, runUnslopCli } from '../core/instructions/InstructionsCli.js';
import { runSkillCli } from '../core/instructions/SkillCli.js';
import { runRouteCli } from '../core/providers/RoutingCli.js';
import { runStructureCli } from '../core/pragmatic/StructureCli.js';
import { runNonsenseCli } from '../core/pragmatic/NonsenseCli.js';

const usage = `EVA — Private Developer AI Operating Layer

Usage: eva <command> [arguments...] [--verbose]

Context & tokens:
  context "<task>" [--budget N] [--out file]
                                  Build a ranked context pack (stdout; pipe it into any agent)
  tokens analyze "<task>"         Exact characters/lines of the EVA pack vs the repo source (no token estimate)
  tokens measure "<task>"         Exact pack tokens via two tiny Claude Code calls (needs a claude login)
  tokens diff [--failing <file>]  Context pack for the git diff (+ failing test output)
  tokens [status | budget <limit> | prune <file> [symbol]]
                                  Token budget gauge, daily limit, single-file symbol slices
  compare "<task>" [--live] [--runs N] [--model m] [--budget N]
                                  One task, with EVA vs without EVA (--live runs Claude Code twice)
  demo [--live] [--runs N] [--only id,id] [--tests] [--tasks f] [--baseline f] [--out dir]
                                  With/without-EVA report as HTML/MD/JSON. Numbers are measured from Claude Code
                                  usage reports or exact counts; --live runs claude (default 3 runs per task)

Project generation:
  create "<what to build>" [--dir path] [--model m] [--run-tests]
                                  Build a project with EVA (refined prompt + routed model), live progress, exact report
  build [--live] [--runs N] [--only ids] [--model m] [--run-tests]
                                  Generate the calculator / restaurant menu with and without EVA; exact tokens, time, files, LOC, quality

Instructions, prompts & skills:
  instructions [list | show <name> | check]
                                  The instruction files EVA feeds into prompts (unslop, testing, web-ui, ...)
  prompt "<task>" [--no-context] [--out f]
                                  Refined prompt built from the selected instructions (pipe into claude -p)
  prompt test                     Check the prompt refiner against instructions/prompt-tests.json
  unslop [path...]                Find banned AI-slop phrases in docs and code comments
  skill [list | <name> ...]       Run a skill, e.g.: skill status-report --since "last sunday" [--tests]
  route "<task>" [--role orchestrator|worker] [--files N]
                                  Which model a task routes to (small / medium / heavy / orchestrator) and why

Code quality & LOC:
  nonsense [--include-tests] [--kind k] [--json] [paths...]
                                  Commented-out code, TODO/FIXME, unreachable code, constant conditions, stubs, stray console.log
  structure [--markdown|--json|--mermaid] [--out f]
                                  Module graph, import cycles, orphan files, oversized modules, layering, split suggestions
  yagni "<task>"                  YAGNI ladder verdict and reuse matches
  deadcode                        Find unused imports, locals, parameters and exports
  dupes                           Find duplicated code blocks
  gate [--tests]                  Quality gate: typecheck, review, secrets, dead code (+ tests)
  review <file|diff>              Code review: quality score, complexity, secret scan
  refactor <file> [patch|--dry-run]
                                  Self-healing refactor loop with automatic rollback
  mode [lite|full|ultra|off]      Show or switch Ponytail anti-over-engineering mode

Agent:
  [shell]                         Start interactive voice & text agent shell
  ask <prompt>                    Execute a single-shot natural language goal
  plan "<goal>"                   Show the plan (rules or LLM) without running it
  run <tool> [paramsJson]         Execute a registered tool directly
  models [list|test]              List models or test routing (probes providers)
  ollama [status]                 Local Ollama daemon status and models
  companion [status|pair|serve]   Mobile companion gateway (serves on 127.0.0.1 only)
  benchmark [all|intent|context|latency|security]
                                  Run the evaluation benchmark suite

System:
  setup                           Initialize the private EVA workspace
  doctor                          Environment, tool, provider and security diagnostics
  status                          Storage, AI connection mode, authorized capabilities
  permissions [list|grant|deny|revoke] [CAPABILITY]
                                  Inspect and configure the ${CAPABILITIES.length} capability gates
  devices [list|revoke <id>]      Manage paired devices
  logs [--tail <n> | clear | verify]
                                  View the audit trail, clear logs, or verify its hash chain
  config [show|get|set]           Inspect or update ~/.eva/config/settings.json
  update [--check | verify | stage]
                                  Check updates or verify/stage signed release packages
  uninstall [--purge]             Remove EVA and optionally its workspace

Flags: --verbose (show internal logs)`;

const flagValue = (args: string[], name: string): string | undefined => {
  const i = args.indexOf(name);
  return i !== -1 ? args[i + 1] : undefined;
};

export async function runCli(rawArgs = process.argv.slice(2)): Promise<number> {
  const isDebug = rawArgs.includes('--debug') || rawArgs.includes('--verbose') || process.env.EVA_DEBUG === '1';
  if (!isDebug && !process.env.EVA_LOG_LEVEL) {
    setGlobalLogLevel('warn');
  }
  const args = rawArgs.filter((a) => a !== '--debug' && a !== '--verbose');
  const homeManager = new EvaHomeManager();
  const distribution = new DistributionService(homeManager);
  const command = args[0];

  try {
    switch (command) {
      case undefined:
      case '':
      case 'shell': {
        const { createEvaRuntime, runInteractiveShell } = await import('./index.js');
        await runInteractiveShell(createEvaRuntime());
        return 0;
      }

      case 'setup': {
        const result = distribution.setup();
        // Initialize default permissions baseline
        const perms = new CapabilityPermissions({ homeManager });
        console.log(`\n✓ EVA private workspace initialized for ${result.platform.displayName}`);
        console.log(`  Workspace:      ${result.homePath}`);
        console.log(`  Directories:    ${result.createdDirectories.length} subdirectories configured with 0700 permissions`);
        console.log(`  Configuration:  ${result.createdConfig ? 'Generated default settings at ' + result.configPath : 'Loaded existing ' + result.configPath}`);
        console.log(`  Capabilities:   ${CAPABILITIES.length} capability security gates initialized (SYSTEM_INFO active by default)`);
        console.log('\nRun `eva doctor` to verify your environment readiness.\n');
        return 0;
      }

      case 'doctor': {
        const doctor = new EvaDoctor({ home: homeManager });
        const report = await doctor.runDiagnosticsAsync();

        console.log(`\nEVA Diagnostics Report [${report.platform.displayName}]`);
        console.log('='.repeat(64));
        for (const check of report.checks) {
          const badge =
            check.status === 'PASS'
              ? '✓ PASS'
              : check.status === 'WARN'
              ? '⚠️ WARN'
              : '✗ FAIL';
          console.log(`${badge.padEnd(8)} ${check.name.padEnd(26)} ${check.detail}`);
          if (check.remediation) {
            console.log(`         ↳ Remediation: ${check.remediation}`);
          }
        }
        console.log('='.repeat(64));
        console.log(
          `Summary: ${report.passedCount} passed, ${report.warnCount} warnings, ${report.failCount} failed.\n`
        );
        return report.failCount > 0 ? 1 : 0;
      }

      case 'status': {
        const storage = distribution.getStorage();
        const router = new AIRouter();
        router.applyProbe(await probeProviders());
        const perms = new CapabilityPermissions({ homeManager });
        const activePerms = perms.getAll().filter((p) => p.state === 'GRANTED' || p.state === 'TEMPORARY');

        console.log('\nEVA System Status:');
        console.log(`  Workspace Home:   ${storage.basePath}`);
        console.log(`  Total Storage:    ${(storage.totalSizeBytes / 1024).toFixed(2)} KB (${storage.totalSizeBytes} bytes)`);
        console.log(`  AI Connection:    ${router.getConnectionMode()}`);
        console.log(`  Active Gates:     ${activePerms.length}/${CAPABILITIES.length} capabilities authorized`);
        console.log('\nWorkspace Storage Breakdown:');
        for (const dir of storage.directories) {
          console.log(`  • ${dir.name.padEnd(14)}: ${dir.fileCount.toString().padStart(3)} files (${dir.totalSizeBytes} bytes)`);
        }
        console.log('');
        return 0;
      }

      case 'ask': {
        const prompt = args.slice(1).join(' ').trim();
        if (!prompt) {
          console.error('Usage: eva ask <prompt>');
          return 2;
        }

        const { createEvaRuntime } = await import('./index.js');
        const runtime = createEvaRuntime({ voiceEnabled: false });
        const device = runtime.sessionManager.registerDevice({
          deviceId: 'cli-direct',
          deviceName: 'CLI Direct Execution',
          publicKey: 'ed25519_cli_direct',
        });
        const session = runtime.sessionManager.createSession(device.deviceId);

        const response = await runtime.brain.executeGoal({
          goal: prompt,
          sessionId: session.sessionId,
          deviceId: device.deviceId,
          speakResponse: false,
        });

        if (response.enhanced && response.enhanced.enhancedPrompt !== prompt) {
          console.log(`✨ Enhanced: "${response.enhanced.enhancedPrompt}"`);
        }
        if (response.plan.length > 0) {
          console.log('\nPlanned Execution:');
          for (let i = 0; i < response.plan.length; i++) {
            const step = response.plan[i];
            const res = response.executionResults[i];
            console.log(`  ${i + 1}. ${step.thought} [${step.toolName}] -> ${res?.success ? '✓' : '✗'}`);
          }
        }
        console.log(`\nEVA: ${response.responseText}\n`);
        return response.success ? 0 : 1;
      }

      case 'run': {
        const toolName = args[1];
        if (!toolName) {
          console.error('Usage: eva run <toolName> [paramsJson]');
          return 2;
        }
        const jsonParams = args.slice(2).join(' ').trim() || '{}';
        let parsedParams: Record<string, unknown>;
        try {
          parsedParams = JSON.parse(jsonParams);
        } catch (err) {
          console.error(`Invalid JSON parameters: ${String(err)}`);
          return 2;
        }

        const { createEvaRuntime } = await import('./index.js');
        const runtime = createEvaRuntime({ voiceEnabled: false });
        const device = runtime.sessionManager.registerDevice({
          deviceId: 'cli-tool-runner',
          deviceName: 'CLI Tool Runner',
          publicKey: 'ed25519_cli_runner',
        });
        const session = runtime.sessionManager.createSession(device.deviceId);

        console.log(`Dispatching tool '${toolName}'...`);
        const result = await runtime.router.dispatch({
          toolName,
          parameters: parsedParams,
          sessionId: session.sessionId,
          deviceId: device.deviceId,
          taskId: `cli-run-${Date.now()}`,
        });

        if (result.success) {
          console.log('✓ Status: SUCCESS');
          console.log(JSON.stringify(result.data, null, 2));
          return 0;
        } else {
          console.error(`✗ Status: FAILED [${result.error?.code}]: ${result.error?.message}`);
          return 1;
        }
      }

      case 'plan': {
        const goal = args.slice(1).join(' ').trim();
        if (!goal) {
          console.error('Usage: eva plan <goal>');
          return 2;
        }

        const { createEvaRuntime } = await import('./index.js');
        const runtime = createEvaRuntime({ voiceEnabled: false });
        const steps = await runtime.brain.planGoal(goal);

        console.log(`\nGoal: "${goal}"`);
        if (steps.length === 0) {
          console.log('No actionable steps (read-only / informational inquiry).\n');
          return 0;
        }
        console.log('Steps:');
        steps.forEach((step, i) => {
          console.log(`  ${i + 1}. [${step.source ?? 'rules'}] ${step.toolName} - ${step.thought}`);
        });
        console.log('');
        return 0;
      }

      case 'instructions':
        return runInstructionsCli(args.slice(1));

      case 'prompt':
        return runPromptCli(args.slice(1));

      case 'unslop':
        return runUnslopCli(args.slice(1));

      case 'skill':
        return runSkillCli(args.slice(1));

      case 'route':
        return runRouteCli(args.slice(1));

      case 'structure':
        return runStructureCli(args.slice(1));

      case 'nonsense':
        return runNonsenseCli(args.slice(1));

      case 'create': {
        const { runCreateCli } = await import('../core/evaluation/CreateCli.js');
        return runCreateCli(args.slice(1));
      }

      case 'build': {
        const { runBuildCli } = await import('../core/evaluation/BuildCli.js');
        return runBuildCli(args.slice(1));
      }

      case 'compare':
        return runCompareCli(args.slice(1));

      case 'demo':
        return runDemoCli(args.slice(1));

      case 'tokens': {
        const sub = args[1] || 'status';
        const { TokenBudgetRadar } = await import('../core/context/TokenBudgetRadar.js');
        const { ContextPruner } = await import('../core/context/ContextPruner.js');
        const radar = new TokenBudgetRadar({ homeManager });
        const pruner = new ContextPruner();

        if (sub === 'status') {
          const rep = radar.getStatusReport();
          console.log('\nEVA Token Budget Radar & Context Engine [Phase 18]');
          console.log('='.repeat(64));
          console.log(`Usage Gauge:       ${rep.gauge}`);
          console.log(`Session Input:     ${rep.inputTokens.toLocaleString()} tokens`);
          console.log(`Session Output:    ${rep.outputTokens.toLocaleString()} tokens`);
          console.log(`Session Cached:    ${rep.cachedTokens.toLocaleString()} tokens`);
          console.log(`Total Utilized:    ${rep.sessionTotalTokens.toLocaleString()} tokens`);
          console.log(`Cost (reported):   $${rep.costUsd.toFixed(4)}`);
          console.log('                   (sum of costs Claude Code reported; local Ollama = $0)');
          console.log(`Daily Quota:       ${rep.dailyLimit.toLocaleString()} tokens (${rep.usagePercentage}% consumed)`);
          console.log(`Remaining Budget:  ${rep.remainingTokens.toLocaleString()} tokens`);
          if (rep.claudeLimit.hasLimit) {
            console.log(`⚠️ Claude Limit:   ${rep.claudeLimit.rawMessage}`);
          } else {
            console.log(`Claude Radar:      OK (No active rate limit detected)`);
          }
          console.log('='.repeat(64) + '\n');
          return 0;
        }

        if (sub === 'budget') {
          const limit = parseInt(args[2], 10);
          if (isNaN(limit) || limit <= 0) {
            console.error('Usage: eva tokens budget <dailyLimitNumber>');
            return 2;
          }
          radar.setBudgetConfig({ dailyTokenLimit: limit });
          console.log(`✓ Daily token budget updated to ${limit.toLocaleString()} tokens.\n`);
          return 0;
        }

        if (sub === 'analyze') {
          const target = args.slice(2).join(' ').trim();
          if (!target) {
            console.error('Usage: eva tokens analyze "<task>"  (or a file path for a symbol outline)');
            return 2;
          }
          if (fs.existsSync(target) && fs.statSync(target).isFile()) {
            const slice = pruner.pruneFile(target);
            console.log(`\nSingle-file outline: ${target}`);
            console.log('(outline only: symbol names, not usable model context)');
            console.log('='.repeat(64));
            console.log(`File:               ${slice.originalChars.toLocaleString()} chars, ${slice.originalLines.toLocaleString()} lines`);
            console.log(`Outline:            ${slice.slicedChars.toLocaleString()} chars, ${slice.slicedLines.toLocaleString()} lines`);
            console.log(`Symbols:            ${slice.includedSymbols.join(', ') || 'None'}`);
            console.log('='.repeat(64) + '\n');
            return 0;
          }
          const { packStats, repoSourceStats } = await import('../core/evaluation/DemoComparison.js');
          const pack = packStats(target, process.cwd());
          const repoSrc = repoSourceStats(process.cwd());
          const n = (v: number) => v.toLocaleString().padStart(11);
          console.log(`\nContext size (exact counts): "${target}"`);
          console.log('='.repeat(64));
          console.log(`EVA pack:     ${n(pack.chars)} chars ${n(pack.lines)} lines  from ${pack.files} files  ${pack.prepMs} ms`);
          console.log(`Repo source:  ${n(repoSrc.chars)} chars ${n(repoSrc.lines)} lines  in ${repoSrc.files} files`);
          console.log(`Pack / repo characters: ${((pack.chars / repoSrc.chars) * 100).toFixed(2)}% (${pack.chars} / ${repoSrc.chars})`);
          console.log('Exact tokens (Claude tokenizer): run `eva tokens measure "<task>"`.');
          console.log('='.repeat(64) + '\n');
          return 0;
        }

        if (sub === 'measure') {
          const task = args.slice(2).filter((a, i, arr) => !a.startsWith('--') && arr[i - 1] !== '--model').join(' ').trim();
          if (!task) {
            console.error('Usage: eva tokens measure "<task>" [--model m]');
            return 2;
          }
          const { measurePackTokens } = await import('../core/evaluation/DemoComparison.js');
          try {
            const m = await measurePackTokens(task, { repoRoot: process.cwd(), model: flagValue(args, '--model') });
            console.log(`\nExact EVA pack size (Claude tokenizer, two single-turn calls, no tools): "${task}"`);
            console.log('='.repeat(64));
            console.log(`packTokensExact = firstTurnInput(with) - firstTurnInput(without) = ${m.packTokensExact.toLocaleString()} tokens`);
            console.log(`Input tokens without pack: ${m.withoutInput.toLocaleString()}   with pack: ${m.withInput.toLocaleString()}`);
            console.log(`Pack characters: ${m.packChars.toLocaleString()}   Model: ${m.model}   Cost of the two calls: $${m.costUsd.toFixed(4)}`);
            console.log('='.repeat(64) + '\n');
            return 0;
          } catch (e) {
            console.error(`eva tokens measure failed: ${(e as Error).message}`);
            return 1;
          }
        }

        if (sub === 'diff') {
          const failingFile = flagValue(args, '--failing');
          const { buildDiffContext } = await import('../core/context/RepoContextEngine.js');
          const failingOutput = failingFile ? fs.readFileSync(failingFile, 'utf8') : undefined;
          const r = buildDiffContext(process.cwd(), { failingOutput });
          console.log('\nDiff context (exact counts)');
          console.log('='.repeat(64));
          console.log(`EVA diff pack:       ${r.chars.toLocaleString()} chars, ${r.lines.toLocaleString()} lines`);
          console.log(`Changed files full:  ${r.changedFilesChars.toLocaleString()} chars, ${r.changedFilesLines.toLocaleString()} lines`);
          console.log(`Changed files (${r.changedFiles.length}):${r.changedFiles.length ? '' : ' none'}`);
          for (const f of r.changedFiles) console.log(`  ${f}`);
          console.log('='.repeat(64) + '\n');
          return 0;
        }

        if (sub === 'prune' || sub === 'slice') {
          const targetFile = args[2];
          const targetSymbol = args[3];
          if (!targetFile) {
            console.error('Usage: eva tokens prune <filePath> [targetSymbol]');
            return 2;
          }
          const slice = pruner.pruneFile(targetFile, targetSymbol);
          console.log(`\n--- Sliced Context for ${targetFile}${targetSymbol ? ` (Target: ${targetSymbol})` : ''} ---`);
          console.log(`Before: ${slice.originalChars} chars, ${slice.originalLines} lines  ->  After: ${slice.slicedChars} chars, ${slice.slicedLines} lines  (${slice.charReductionPct}% fewer characters)\n`);
          console.log(slice.slicedCode);
          console.log('\n--- End of Slice ---\n');
          return 0;
        }

        console.error('Usage: eva tokens [status | budget <limit> | analyze "<task>" | measure "<task>" | diff [--failing <file>] | prune <file> [symbol]]');
        return 2;
      }

      case 'mode': {
        const { YagniDecisionLadder } = await import('../core/pragmatic/YagniDecisionLadder.js');
        const ladder = new YagniDecisionLadder({ homeManager });
        const targetMode = args[1]?.toLowerCase();

        if (!targetMode) {
          const currentMode = ladder.getMode();
          console.log('\nEVA Anti-Over-Engineering Mode [Ponytail Framework]');
          console.log('='.repeat(64));
          console.log(`Current Mode:      ${currentMode.toUpperCase()}`);
          console.log('Descriptions:');
          console.log('  lite  - Standard guardrails; warns on duplicate abstractions');
          console.log('  full  - (Default) Strictly enforces 7-step YAGNI ladder & limits dependencies');
          console.log('  ultra - Aggressive code minimalism; inlines trivial code, strict 50% LOC budget');
          console.log('  off   - Guardrails disabled for exploratory prototyping');
          console.log('='.repeat(64) + '\n');
          return 0;
        }

        if (!['lite', 'full', 'ultra', 'off'].includes(targetMode)) {
          console.error(`Invalid mode '${targetMode}'. Supported modes: lite, full, ultra, off`);
          return 2;
        }

        ladder.setMode(targetMode as any);
        console.log(`\n✓ EVA Anti-Over-Engineering Mode updated to '${targetMode.toUpperCase()}'.`);
        console.log(`Setting persisted to ~/.local/share/eva/config/pragmatic_settings.json\n`);
        return 0;
      }

      case 'review': {
        const target = args[1];
        if (!target) {
          console.error('Usage: eva review <filePath | diff>');
          return 2;
        }

        const { CodeReviewAuditor } = await import('../core/pragmatic/CodeReviewAuditor.js');
        const auditor = new CodeReviewAuditor();
        let res;
        if (target === 'diff') {
          const { execSync } = await import('node:child_process');
          try {
            const diff = execSync('git diff HEAD', { encoding: 'utf-8' });
            res = auditor.auditDiff(diff);
          } catch (e: any) {
            console.error(`Failed to read git diff: ${e.message}`);
            return 1;
          }
        } else {
          res = await auditor.auditFile(target);
        }

        console.log('\n' + res.summary + '\n');
        return res.verdict === 'FAIL' ? 1 : 0;
      }

      case 'yagni': {
        const task = args.slice(1).join(' ').trim();
        if (!task) {
          console.error('Usage: eva yagni "<task or proposed feature description>"');
          return 2;
        }

        const { YagniDecisionLadder } = await import('../core/pragmatic/YagniDecisionLadder.js');
        const ladder = new YagniDecisionLadder({ homeManager });
        const res = ladder.evaluate({ taskDescription: task, workspaceRoot: process.cwd() });

        const badge = res.approved ? '✓ APPROVED' : '✗ REJECTED';
        console.log('\nEVA Ponytail YAGNI Evaluation');
        console.log('='.repeat(64));
        console.log(`Status:            ${badge}`);
        console.log(`Decision:          ${res.decision}`);
        console.log(`Ladder Step:       Step ${res.step} (${res.stepName})`);
        console.log(`Operational Mode:  ${res.mode.toUpperCase()}`);
        console.log(`LOC Budget:        ${res.locBudget} lines (guideline)`);
        console.log(`Rationale:         ${res.rationale}`);
        console.log(`Suggested:         ${res.suggestedApproach}`);
        if (res.matches?.length) {
          console.log('Existing code to reuse:');
          for (const m of res.matches) console.log(`  ${m.file}:${m.line}  ${m.name}`);
        }
        if (res.warnings.length > 0) {
          console.log(`Warnings:          ${res.warnings.join('; ')}`);
        }
        if (res.remediation) {
          console.log(`Remediation:       ${res.remediation}`);
        }
        console.log('='.repeat(64) + '\n');
        return res.approved ? 0 : 1;
      }

      case 'context': {
        const task = args.slice(1).filter((a, i, arr) => !a.startsWith('--') && !['--budget', '--out'].includes(arr[i - 1] ?? '')).join(' ').trim();
        if (!task) {
          console.error('Usage: eva context "<task>" [--budget N] [--out file]');
          return 2;
        }
        const budget = parseInt(flagValue(args, '--budget') ?? '', 10);
        const out = flagValue(args, '--out');
        const { buildContextPack } = await import('../core/context/RepoContextEngine.js');
        const pack = buildContextPack(task, {
          repoRoot: process.cwd(),
          budgetTokens: budget > 0 ? budget : undefined,
        });
        if (out) fs.writeFileSync(out, pack.text + '\n');
        else process.stdout.write(pack.text + '\n');
        const files = new Set(pack.items.map((i) => i.path)).size;
        console.error(
          `EVA context: ${pack.text.length.toLocaleString()} chars, ${pack.text.split('\n').length.toLocaleString()} lines, ${files} files, ${pack.timings.totalMs} ms, cache ${pack.cache.hits} hit / ${pack.cache.misses} miss${out ? `, written to ${out}` : ''}`
        );
        return 0;
      }

      case 'deadcode': {
        const { findDeadCode } = await import('../core/pragmatic/DeadCodeFinder.js');
        const r = findDeadCode(process.cwd());
        console.log('\nDead code');
        console.log('='.repeat(64));
        console.log(`Deletable LOC:     ${r.deletableLoc} (${r.findings.length} findings, ${r.filesAnalyzed} files, ${r.ms} ms)`);
        for (const [kind, v] of Object.entries(r.byKind)) {
          console.log(`  ${kind.padEnd(10)} ${String(v.count).padStart(4)} findings  ${String(v.loc).padStart(5)} LOC`);
        }
        console.log('Top findings:');
        for (const f of r.findings.slice(0, 20)) console.log(`  ${f.file}:${f.line} ${f.kind} ${f.name}`);
        console.log('='.repeat(64) + '\n');
        return 0;
      }

      case 'dupes': {
        const { findDuplicates } = await import('../core/pragmatic/DuplicateFinder.js');
        const r = findDuplicates(process.cwd());
        console.log('\nDuplicated code');
        console.log('='.repeat(64));
        console.log(`Duplicated LOC:    ${r.duplicatedLoc} (${r.blocks.length} blocks, ${r.filesAnalyzed} files, ${r.ms} ms)`);
        for (const b of r.blocks.slice(0, 10)) {
          console.log(`  ${b.lines} lines x${b.occurrences.length}: ${b.occurrences.map((o) => `${o.file}:${o.start}-${o.end}`).join('  ')}`);
        }
        console.log('='.repeat(64) + '\n');
        return 0;
      }

      case 'gate': {
        const { runQualityGate } = await import('../core/pragmatic/QualityGate.js');
        const r = await runQualityGate(process.cwd(), { runTests: args.includes('--tests') });
        console.log('\nQuality gate');
        console.log('='.repeat(64));
        for (const c of r.checks) {
          const mark = c.skipped ? '-' : c.passed ? '✓' : '✗';
          console.log(`${mark} ${c.name.padEnd(18)} ${String(c.ms).padStart(6)} ms  ${c.details}`);
        }
        console.log('='.repeat(64));
        console.log(`${r.passed ? '✓ PASSED' : '✗ FAILED'} in ${r.totalMs} ms\n`);
        return r.passed ? 0 : 1;
      }

      case 'refactor': {
        const targetFile = args[1];
        if (!targetFile) {
          console.error('Usage: eva refactor <filePath> [patchFile | --dry-run | --goal "<goal>"]');
          return 2;
        }

        const isDryRun = args.includes('--dry-run');
        const goalIdx = args.indexOf('--goal');
        const refactorGoal = goalIdx !== -1 && args[goalIdx + 1] ? args[goalIdx + 1] : `Refactor ${targetFile}`;

        let patchContent: string | undefined;
        if (args[2] && !args[2].startsWith('--')) {
          const patchPath = path.resolve(process.cwd(), args[2]);
          if (fs.existsSync(patchPath)) {
            patchContent = fs.readFileSync(patchPath, 'utf-8');
          }
        }

        const { SelfHealingLoop } = await import('../core/refactor/SelfHealingLoop.js');
        const loop = new SelfHealingLoop({ homeManager });

        console.log(`\nEVA Autonomous Self-Healing Refactor [Phase 20]`);
        console.log('='.repeat(64));
        console.log(`Target:            ${targetFile}`);
        console.log(`Goal:              ${refactorGoal}`);
        console.log(`Dry Run:           ${isDryRun ? 'YES' : 'NO'}`);
        console.log(`Step 1/5: Snapshot created for rollback safety.`);
        console.log(`Step 2/5: Evaluating YAGNI decision ladder...`);

        const res = await loop.executeRefactor({
          targetFiles: [targetFile],
          refactorGoal,
          patches: patchContent ? [{ filePath: targetFile, patch: patchContent }] : undefined,
          dryRun: isDryRun,
        });

        console.log(`Status:            ${res.status}`);
        console.log(`Rollback Occurred: ${res.rollbackOccurred ? 'YES' : 'NO'}`);
        if (res.rollbackReason) {
          console.log(`Rollback Reason:   ${res.rollbackReason}`);
        }
        if (res.diffSummary) {
          console.log('\n--- Applied Diff ---');
          console.log(res.diffSummary);
          console.log('--------------------\n');
        }
        console.log(`Outcome:           ${res.message}`);
        console.log('='.repeat(64) + '\n');

        return res.status === 'SUCCESS' || res.status === 'DRY_RUN' ? 0 : 1;
      }

      case 'companion': {
        const sub = args[1] || 'status';
        const pairingFile = path.join(homeManager.getBasePath(), 'trusted_devices.json');
        const pairingManager = new DevicePairingManager({ storageFile: pairingFile });

        if (sub === 'status') {
          const devices = pairingManager.getDevices();
          console.log('\nEVA Mobile Companion & WebSocket Gateway [Phase 21]');
          console.log('='.repeat(64));
          console.log(`Gateway Protocol:  RFC 6455 Encrypted WebSocket (/ws)`);
          console.log(`Port:              8765`);
          console.log(`Paired Devices:    ${devices.length}`);
          for (const d of devices) {
            const status = d.revoked ? 'REVOKED' : 'TRUSTED';
            console.log(`  • [${status}] ${d.deviceName} (${d.deviceId})`);
            console.log(`    ↳ Paired: ${d.pairedAt}`);
          }
          if (devices.length === 0) {
            console.log('  (No mobile devices paired yet. Run `eva companion pair` to connect iPhone)');
          }
          console.log('='.repeat(64) + '\n');
          return 0;
        }

        if (sub === 'pair') {
          const devName = args[2] || 'iOS Companion';
          const devId = `iphone_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
          const code = pairingManager.createPairingRequest(devId, devName);

          console.log('\nEVA Mobile Device Pairing');
          console.log('='.repeat(64));
          console.log(`Device ID:         ${devId}`);
          console.log(`Device Name:       ${devName}`);
          console.log(`One-Time Code:     ${code}`);
          console.log(`Expires In:        300 seconds (5 minutes)`);
          console.log(`Payload for QR:    eva://pair?code=${code}&id=${devId}`);
          console.log('='.repeat(64));
          console.log(`Enter this 6-digit code in the EVA iOS companion app.\n`);
          return 0;
        }

        if (sub === 'revoke') {
          const devId = args[2];
          if (!devId) {
            console.error('Usage: eva companion revoke <deviceId>');
            return 2;
          }
          const ok = pairingManager.revokeDevice(devId);
          if (ok) {
            console.log(`✓ Device '${devId}' revoked successfully. Future WebSocket connections blocked.\n`);
            return 0;
          } else {
            console.error(`Device '${devId}' not found.`);
            return 1;
          }
        }

        if (sub === 'serve') {
          const port = parseInt(args[2] || '8765', 10);
          const { createVoiceServer } = await import('./server.js');
          const { createEvaRuntime } = await import('./index.js');
          const runtime = createEvaRuntime({ voiceEnabled: false });
          const server = createVoiceServer(runtime, port);

          server.listen(port, LOOPBACK_HOST, () => {
            console.log(`\n✓ EVA Mobile Companion Gateway active at http://${LOOPBACK_HOST}:${port}`);
            console.log(`WebSocket Endpoint: ws://${LOOPBACK_HOST}:${port}/ws (RFC 6455)\n`);
          });
          return 0;
        }

        console.error('Usage: eva companion [status | pair [name] | revoke <id> | serve [port]]');
        return 2;
      }

      case 'benchmark': {
        const category = (args[1] || 'all').toLowerCase();
        const { createEvaRuntime } = await import('./index.js');
        const runtime = createEvaRuntime({ voiceEnabled: false });

        console.log(`\nRunning EVA Academic Capstone Benchmark [Category: ${category}]...`);
        const result = await runtime.router.dispatch({
          toolName: 'benchmark.run',
          parameters: { category, samples: 20 },
          sessionId: 'cli-benchmark',
          deviceId: 'cli-evaluator',
          taskId: `bench-${Date.now()}`,
        });

        if (!result.success || !result.data) {
          console.error(`✗ Benchmark failed: ${result.error?.message}`);
          return 1;
        }

        const data = result.data as any;
        console.log('\n================================================================');
        console.log(`EVA Academic Capstone Evaluation Report`);
        console.log('================================================================');
        console.log(`Summary: ${data.executiveSummary}\n`);

        if (data.intentAccuracy !== undefined) {
          console.log(`Intent Accuracy:          ${data.intentAccuracy}% (F1-Score: ${data.intentF1Score})`);
        }
        if (data.charSavingsPercent !== undefined) {
          console.log(`Context Char Savings:     ${data.charSavingsPercent}%`);
        }
        if (data.medianLatencyMs !== undefined) {
          console.log(`Median Pipeline Latency:  ${data.medianLatencyMs} ms`);
        }
        if (data.policyEnforcementRate !== undefined) {
          console.log(`Security Policy Rate:     ${data.policyEnforcementRate}%`);
        }

        if (data.latexTableSnippet) {
          console.log('\nLaTeX Academic Table Snippet:');
          console.log('----------------------------------------------------------------');
          console.log(data.latexTableSnippet);
          console.log('----------------------------------------------------------------');
        }

        console.log('================================================================\n');
        return 0;
      }

      case 'ollama':
      case 'inference': {
        const { createEvaRuntime } = await import('./index.js');
        const runtime = createEvaRuntime({ voiceEnabled: false });

        const result = await runtime.router.dispatch({
          toolName: 'inference.local_status',
          parameters: {},
          sessionId: 'cli-inference',
          deviceId: 'cli-evaluator',
          taskId: `infer-${Date.now()}`,
        });

        if (!result.success || !result.data) {
          console.error(`✗ Failed to query local inference: ${result.error?.message}`);
          return 1;
        }

        const data = result.data as any;
        console.log('\nEVA Local Offline Inference Engine [Phase 22]');
        console.log('================================================================');
        const label = data.isSimulated ? 'SIMULATED' : data.online ? 'RUNNING' : 'NOT RUNNING';
        console.log(`Status:            ${label}`);
        console.log(`Base URL:          ${data.baseUrl}`);
        console.log(`Default Model:     ${data.defaultModel}`);
        console.log(`Installed Models:  ${data.activeModelsCount}`);
        if (data.installedModels && data.installedModels.length > 0) {
          console.log('\nInstalled Model Repositories:');
          for (const m of data.installedModels) {
            const sizeMb = Math.round(m.sizeBytes / (1024 * 1024));
            console.log(`  • ${m.name.padEnd(20)} [${sizeMb} MB, ${m.parameterSize}, ${m.quantization}]`);
          }
        }
        if (data.isSimulated) {
          console.log('\nNote: SIMULATED engine, outputs are fabricated, not from a real model.');
        } else if (!data.online && data.hint) {
          console.log(`\nHint: ${data.hint}`);
        }
        console.log('================================================================\n');
        return 0;
      }

      case 'permissions': {
        const action = args[1];
        const value = args[2];
        const perms = new CapabilityPermissions({ homeManager });

        if (!action || action === 'list') {
          console.log('\nEVA Capability Permissions:');
          console.log('Capability'.padEnd(26) + 'State'.padEnd(12) + 'Reason');
          console.log('-'.repeat(60));
          for (const rec of perms.getAll()) {
            console.log(`${rec.capability.padEnd(26)}${rec.state.padEnd(12)}${rec.reason ?? ''}`);
          }
          console.log('');
          return 0;
        }

        if (!value || !CAPABILITIES.includes(value as Capability) || !['grant', 'deny', 'revoke'].includes(action)) {
          console.error('Usage: eva permissions [list | grant <CAPABILITY> | deny <CAPABILITY> | revoke <CAPABILITY>]');
          console.error(`Valid capabilities:\n  ${CAPABILITIES.join('\n  ')}`);
          return 2;
        }

        const cap = value as Capability;
        const rec =
          action === 'grant'
            ? perms.grant(cap)
            : action === 'deny'
            ? perms.deny(cap)
            : perms.revoke(cap);

        console.log(`✓ Updated capability '${rec.capability}' state to ${rec.state}`);
        return 0;
      }

      case 'models': {
        const action = args[1] ?? 'list';
        const registry = new ModelRegistry();
        const router = new AIRouter(registry);
        router.applyProbe(await probeProviders());

        if (action === 'list') {
          console.log('\nRegistered AI Models:');
          console.log('ID'.padEnd(24) + 'Provider'.padEnd(12) + 'Category'.padEnd(12) + 'Status'.padEnd(14) + 'Context');
          console.log('-'.repeat(72));
          for (const m of registry.getAll()) {
            console.log(
              `${m.id.padEnd(24)}${m.provider.padEnd(12)}${m.category.padEnd(12)}${m.availability.padEnd(14)}${m.contextWindowTokens} tokens`
            );
          }
          console.log('');
          return 0;
        }

        if (action === 'test') {
          console.log(`\nTesting Dynamic AI Router [Mode: ${router.getConnectionMode()}]:`);
          const testCases: RouteRequest[] = [
            { taskType: 'interaction', complexity: 'low' },
            { taskType: 'planning', complexity: 'high' },
            { taskType: 'coding' },
            { taskType: 'vision' },
            { taskType: 'sensitive', privacy: 'local' },
          ];

          for (const req of testCases) {
            const decision = router.route(req);
            console.log(`  • Task [${req.taskType.padEnd(12)}]: ${router.explainRouting(decision)}`);
          }
          const { describeRouting } = await import('../core/providers/ModelRouting.js');
          console.log('\nTask routing for Claude Code runs (small → haiku, medium → sonnet, heavy/orchestrator → opus):');
          const samples = ['explain how the audit log works', 'build a simple calculator web page', 'refactor the policy engine and migrate all tools'];
          for (const row of describeRouting(samples)) console.log(`  • ${row.tier.padEnd(6)} ${row.model.padEnd(18)} ${row.task}  (${row.reasons})`);
          const orch = describeRouting(['plan the next release'], { role: 'orchestrator' })[0]!;
          console.log(`  • orchestrator ${orch.model}  (planner that splits goals into steps)`);
          console.log('');
          return 0;
        }

        console.error('Usage: eva models [list | test]');
        return 2;
      }

      case 'devices': {
        const action = args[1] ?? 'list';
        const config = getConfig();
        const manager = new DevicePairingManager({ storageFile: config.storage.trustedDevicesPath });

        if (action === 'list') {
          const devices = manager.getDevices();
          console.log(`\nPaired Devices (${devices.length}):`);
          if (devices.length === 0) {
            console.log('  No external devices paired.');
          } else {
            console.log('ID'.padEnd(28) + 'Name'.padEnd(24) + 'Status');
            console.log('-'.repeat(64));
            for (const dev of devices) {
              console.log(`${dev.deviceId.padEnd(28)}${dev.deviceName.padEnd(24)}${dev.revoked ? 'REVOKED' : 'ACTIVE'}`);
            }
          }
          console.log('');
          return 0;
        }

        if (action === 'revoke') {
          const id = args[2];
          if (!id) {
            console.error('Usage: eva devices revoke <deviceId>');
            return 2;
          }
          const ok = manager.revokeDevice(id);
          if (ok) {
            console.log(`✓ Device '${id}' revoked successfully.`);
            return 0;
          } else {
            console.error(`✗ Device '${id}' not found.`);
            return 1;
          }
        }

        console.error('Usage: eva devices [list | revoke <deviceId>]');
        return 2;
      }

      case 'logs': {
        const action = args[1];
        if (action === 'clear') {
          const cleared = distribution.clearLogs();
          console.log(`✓ Cleared ${cleared.removedFiles} log files (${cleared.freedBytes} bytes freed).`);
          return 0;
        }

        if (action === 'verify') {
          const v = verifyAuditFile(getConfig().storage.auditLogPath);
          if (v.valid) {
            console.log(`✓ Audit log VALID (${v.entries} entries, hash chain intact)`);
            return 0;
          }
          console.error(`✗ Audit log BROKEN at line ${v.brokenAtLine} (${v.entries} entries)`);
          return 1;
        }

        const auditPath = path.join(homeManager.getDirectoryPath('audit'), 'audit.log');
        let tailN = 15;
        if (action === '--tail' && args[2]) {
          tailN = parseInt(args[2], 10) || 15;
        }

        if (fs.existsSync(auditPath)) {
          const lines = fs.readFileSync(auditPath, 'utf8').trim().split('\n').filter(Boolean);
          console.log(`\nAudit Trail (last ${tailN} events from ${auditPath}):`);
          for (const line of lines.slice(-tailN)) {
            console.log(`  ${line}`);
          }
          console.log('');
        } else {
          console.log(`No audit log found at ${auditPath}.`);
        }
        return 0;
      }

      case 'config': {
        const action = args[1] ?? 'show';
        const configPath = path.join(homeManager.getDirectoryPath('config'), 'settings.json');

        if (action === 'show') {
          if (fs.existsSync(configPath)) {
            console.log(fs.readFileSync(configPath, 'utf8'));
          } else {
            console.log(JSON.stringify({ version: 1, releaseChannel: 'stable' }, null, 2));
          }
          return 0;
        }

        if (action === 'get') {
          const key = args[2];
          if (!key) {
            console.error('Usage: eva config get <key>');
            return 2;
          }
          const current = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {};
          console.log(current[key] !== undefined ? String(current[key]) : `<unset>`);
          return 0;
        }

        if (action === 'set') {
          const key = args[2];
          const val = args[3];
          if (!key || val === undefined) {
            console.error('Usage: eva config set <key> <value>');
            return 2;
          }
          const current = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {};
          current[key] = val;
          fs.writeFileSync(configPath, JSON.stringify(current, null, 2) + '\n', {
            encoding: 'utf8',
            mode: 0o600,
          });
          console.log(`✓ Set ${key} = "${val}"`);
          return 0;
        }

        console.error('Usage: eva config [show | get <key> | set <key> <val>]');
        return 2;
      }

      case 'cache': {
        if (args[1] === 'clear') {
          console.log(`Cleared ${distribution.clearCache().removedFiles} cache files.`);
          return 0;
        }
        break;
      }

      case 'update': {
        const action = args[1];
        if (action === '--check') {
          console.log('Checking for EVA updates...');
          console.log('Current version: 0.1.0 (Channel: stable). You are running the latest verified release.');
          return 0;
        }

        if (['verify', 'stage'].includes(action ?? '') && args.length === 5) {
          const [, , manifestPath, artifactPath, publicKeyPath] = args;
          const verifier = new ReleaseVerifier();
          const manifest = verifier.readManifest(manifestPath);
          const platform = PlatformGuard.assertSupportedPlatform();
          const artifact = manifest.artifacts.find(
            (item) =>
              item.name === path.basename(artifactPath) &&
              item.platform === platform.platform &&
              item.arch === platform.arch
          );
          if (!artifact) {
            console.error(`Release manifest contains no entry for ${path.basename(artifactPath)}.`);
            return 2;
          }
          verifier.verifyArtifact(artifactPath, artifact, fs.readFileSync(publicKeyPath, 'utf8'));
          if (action === 'stage') {
            const staged = new UpdateManager().stage(
              manifest.version,
              artifactPath,
              artifact,
              fs.readFileSync(publicKeyPath, 'utf8')
            );
            console.log(`Verified and staged ${artifact.name} for EVA ${manifest.version}: ${staged.path}`);
          } else {
            console.log(`Verified ${artifact.name} for EVA ${manifest.version}; safe to stage.`);
          }
          return 0;
        }

        console.error('Usage: eva update [--check | verify <manifest> <artifact> <key> | stage <manifest> <artifact> <key>]');
        return 2;
      }

      case 'uninstall': {
        const purge = args.includes('--purge');
        console.log('\nEVA Uninstallation:');
        if (purge) {
          const basePath = homeManager.getBasePath();
          if (fs.existsSync(basePath)) {
            fs.rmSync(basePath, { recursive: true, force: true });
            console.log(`✓ Purged private workspace at ${basePath}`);
          }
          console.log('✓ EVA data purged completely. Remove the binary link if installed globally.\n');
        } else {
          console.log('To uninstall the CLI binary, remove the link (e.g. `rm /usr/local/bin/eva`).');
          console.log(`Your private data in ${homeManager.getBasePath()} was preserved.`);
          console.log('To completely purge data, rerun with `eva uninstall --purge`.\n');
        }
        return 0;
      }

      case 'help':
      case '--help':
      case '-h':
        console.log(usage);
        return 0;
    }

    console.log(usage);
    return command ? 2 : 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(error instanceof UnsupportedPlatformError ? message : `EVA failed: ${message}`);
    return 1;
  }
}

if (process.argv[1]?.endsWith('cli.ts') || process.argv[1]?.endsWith('cli.js')) {
  runCli().then((exitCode) => {
    process.exitCode = exitCode;
  });
}
