/**
 * EVA Claude Code Developer Agent Integration Tools
 * Conforms to EVA_AI_Implementation_Master_Spec Phase 6 (Claude Code Integration)
 */

import { z } from 'zod';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { ToolContract, ToolResult, VerificationResult, ExecutionContext, RiskLevel } from '../../core/tools/ToolContract.js';
import { classifyTask, modelFor, routeTask, runWithFallback, type Tier } from '../../core/providers/ModelRouting.js';
import { formatStreamLine, parseClaudeStream } from '../../core/evaluation/ClaudeStream.js';
import { resolveDesktopProjectPath, launchInVSCodeTerminal } from '../developer/VSCodeTool.js';

const execFileAsync = promisify(execFile);

/** POSIX single-quote escaping: nothing inside is expanded by the shell. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Model routing facts recorded on every worker result. */
export interface RoutedModelInfo {
  requestedModel: string;
  servedModel: string;
  tier: Tier;
  reasons: string[];
}

/** Injected runners return plain text (the answer) or the raw stream-json stdout of `claude -p --output-format stream-json --verbose`. */
export type TextRunner = (projectPath: string, prompt: string, model: string) => Promise<string>;

export interface RunUsage { tokensTotal: number; costUsd: number; timeMs: number }


/** One readable progress line per stream event: assistant text as text, each tool_use as `→ Tool target`. */

/** Runs `claude -p` in stream-json mode, printing a live progress view, and returns the raw stdout for parseClaudeStream. */
async function execClaudeStream(args: string[], cwd: string, signal: AbortSignal | undefined, maxBuffer: number, banner: string): Promise<string> {
  const claudeCli = await findClaudeCli();
  process.stdout.write(banner);
  const child = execFile(claudeCli, [...args, '--output-format', 'stream-json', '--verbose'], { cwd, signal, maxBuffer });
  child.stdin?.end();
  const stdout = await new Promise<string>((resolve, reject) => {
    let out = '';
    let err = '';
    let pending = '';
    child.stdout?.on('data', (d) => {
      out += d;
      pending += d;
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const l of lines) process.stdout.write(formatStreamLine(l));
    });
    child.stderr?.on('data', (d) => {
      err += d;
      process.stdout.write(d);
    });
    child.on('close', (code) => (code === 0 || out.length > 0 ? resolve(out) : reject(new Error(err || `Claude exited with code ${code}`))));
    child.on('error', reject);
  });
  process.stdout.write('\n');
  return stdout;
}

/** Plain text is the answer; stream-json is parsed. Failed runs throw so the fallback chain can move on (model unavailable) or stop. */
function interpretRun(raw: string): { answer: string; usage?: RunUsage; model?: string } {
  if (!raw.trimStart().startsWith('{"type"')) return { answer: raw.trim() };
  const r = parseClaudeStream(raw);
  if (r.authError) throw new Error('Claude Code is not logged in: run `claude`, then `/login`, and retry.');
  if (!r.valid) throw new Error(r.invalidReason);
  return {
    answer: r.answer.trim(),
    usage: { tokensTotal: r.tokensTotal, costUsd: r.costUsd, timeMs: r.timeMs },
    ...(r.fingerprint.model !== 'unknown' ? { model: r.fingerprint.model } : {}),
  };
}

/** Runs the worker down the model fallback chain; a model-unavailable run error moves to the next model. */
async function runRouted(route: { model: string; fallbacks: string[]; tier: Tier; reasons: string[] }, run: (model: string) => Promise<string>): Promise<{ output: string; usage?: RunUsage; info: RoutedModelInfo }> {
  const { value, servedModel } = await runWithFallback([route.model, ...route.fallbacks], async (m) => interpretRun(await run(m)));
  return { output: value.answer, ...(value.usage ? { usage: value.usage } : {}), info: { requestedModel: route.model, servedModel: value.model ?? servedModel, tier: route.tier, reasons: route.reasons } };
}

/** Review is never small: heavy when the focus hits a heavy rule, else medium. */
function routeReview(focus: string | undefined) {
  const c = classifyTask(focus ?? '');
  const tier: Tier = c.tier === 'heavy' ? 'heavy' : 'medium';
  const reasons = focus ? [...c.reasons, `review floor: ${tier}`] : ['no focus: whole-project review defaults to medium'];
  return { ...modelFor({ role: 'worker', tier }), tier, reasons };
}

export const CLAUDE_LIMIT_REGEX = /hit your (?:weekly|daily|usage) limit|rate limit|usage limit|exceeded your (?:current|quota)|credit balance is too low|resets [a-zA-Z]+ \d+/i;

/**
 * Dynamically resolves the Claude Code CLI binary path
 */
export async function findClaudeCli(): Promise<string> {
  // 1. Try which claude
  try {
    const { stdout } = await execFileAsync('which', ['claude']);
    const found = stdout.trim();
    if (found && fs.existsSync(found)) return found;
  } catch {}

  // 2. Standard macOS and Node version manager paths
  const standardPaths = [
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
  ];
  for (const p of standardPaths) {
    if (fs.existsSync(p)) return p;
  }

  // 3. Search nvm node directories
  try {
    const nvmDir = path.join(os.homedir(), '.nvm/versions/node');
    if (fs.existsSync(nvmDir)) {
      const versions = fs.readdirSync(nvmDir);
      for (const ver of versions.reverse()) {
        const bin = path.join(nvmDir, ver, 'bin/claude');
        if (fs.existsSync(bin)) return bin;
      }
    }
  } catch {}

  return '/opt/homebrew/bin/claude';
}

// ==========================================
// 1. Claude Code Project Review Tool
// ==========================================
export const ClaudeReviewInputSchema = z.object({
  projectPath: z.string().optional(),
  focus: z.string().optional(),
  runInVSCodeTerminal: z.boolean().optional(),
});

export const ClaudeReviewOutputSchema = z.object({
  completed: z.boolean(),
  reviewSummary: z.string(),
  projectPath: z.string(),
  outputChars: z.number(),
  launchedInTerminal: z.boolean().optional(),
  requestedModel: z.string().optional(),
  servedModel: z.string().optional(),
  tier: z.enum(['small', 'medium', 'heavy']).optional(),
  reasons: z.array(z.string()).optional(),
  usage: z.object({ tokensTotal: z.number(), costUsd: z.number(), timeMs: z.number() }).optional(),
});

export type ClaudeReviewInput = z.infer<typeof ClaudeReviewInputSchema>;
export type ClaudeReviewOutput = z.infer<typeof ClaudeReviewOutputSchema>;

export class ClaudeReviewTool implements ToolContract<ClaudeReviewInput, ClaudeReviewOutput> {
  public readonly name = 'claude.review_project';
  public readonly version = '1.0.0';
  public readonly description = 'Uses Claude Code CLI to analyze and review a project codebase';
  public readonly riskLevel: RiskLevel = 'SENSITIVE';
  public readonly timeoutMs = 60000; // 60s timeout for code review

  public readonly inputSchema = ClaudeReviewInputSchema;
  public readonly outputSchema = ClaudeReviewOutputSchema;

  private runner?: TextRunner;

  constructor(options?: { runner?: TextRunner }) {
    this.runner = options?.runner;
  }

  public async execute(params: ClaudeReviewInput, ctx: ExecutionContext): Promise<ToolResult<ClaudeReviewOutput>> {
    const startTime = Date.now();
    const targetDir = resolveDesktopProjectPath(params.projectPath, ctx.workspaceRoot);
    const focusDirective = params.focus ? ` Focus specifically on: ${params.focus}.` : '';
    const route = routeReview(params.focus);
    const reviewPrompt = `Perform a concise code review of this project. Evaluate code architecture, test coverage, and security.${focusDirective}`;

    try {
      if (params.runInVSCodeTerminal) {
        await launchInVSCodeTerminal(`claude -p ${shellQuote(reviewPrompt)} --model ${shellQuote(route.model)}`, targetDir);
        return {
          success: true,
          data: {
            completed: true,
            reviewSummary: `Started Claude Code codebase review inside Visual Studio Code terminal for '${targetDir}'.`,
            projectPath: targetDir,
            outputChars: reviewPrompt.length,
            launchedInTerminal: true,
          },
          metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
        };
      }

      const { output, usage, info } = await runRouted(route, (m) =>
        this.runner
          ? this.runner(targetDir, reviewPrompt, m)
          : execClaudeStream(['-p', reviewPrompt, '--no-session-persistence', '--model', m], targetDir, ctx.abortSignal, 2 * 1024 * 1024, `\n🤖 [Claude Code] Starting automated review on '${targetDir}' (model ${m})...\n`),
      );

      const isLimitReached = CLAUDE_LIMIT_REGEX.test(output);
      const summary = output.length > 2000 ? output.substring(0, 2000) + '\n...[Review Truncated]' : output;

      return {
        success: true,
        data: {
          completed: !isLimitReached,
          reviewSummary: summary || 'Review completed with no critical warnings.',
          projectPath: targetDir,
          outputChars: output.length,
          launchedInTerminal: false,
          ...info,
          ...(usage ? { usage } : {}),
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    } catch (err) {
      return {
        success: false,
        error: {
          code: 'CLAUDE_REVIEW_FAILED',
          message: `Claude Code review encountered an error: ${String(err)}`,
          category: 'recoverable',
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    }
  }

  public async verify(
    params: ClaudeReviewInput,
    result: ToolResult<ClaudeReviewOutput>
  ): Promise<VerificationResult> {
    if (result.data?.launchedInTerminal) {
      return {
        verified: true,
        status: 'CONFIRMED',
        evidence: `Claude Code launched in VS Code terminal for '${result.data.projectPath}'.`,
      };
    }

    const isLimit = result.data?.reviewSummary ? CLAUDE_LIMIT_REGEX.test(result.data.reviewSummary) : false;
    const verified = Boolean(result.success && result.data && result.data.outputChars > 0 && result.data.completed && !isLimit);
    return {
      verified,
      status: verified ? 'CONFIRMED' : 'FAILED',
      evidence: verified
        ? `Claude Code completed review (${result.data?.outputChars} characters produced).`
        : (isLimit ? 'Claude Code hit usage limit.' : 'Claude Code review produced no output.'),
    };
  }
}

// ==========================================
// 2. Claude Code Task Execution Tool
// ==========================================
export const ClaudeTaskInputSchema = z.object({
  taskPrompt: z.string().min(1, 'Task description cannot be empty'),
  projectPath: z.string().optional(),
  runInVSCodeTerminal: z.boolean().optional(),
});

export const ClaudeTaskOutputSchema = z.object({
  completed: z.boolean(),
  taskPrompt: z.string(),
  resultText: z.string(),
  projectPath: z.string(),
  launchedInTerminal: z.boolean().optional(),
  requestedModel: z.string().optional(),
  servedModel: z.string().optional(),
  tier: z.enum(['small', 'medium', 'heavy']).optional(),
  reasons: z.array(z.string()).optional(),
  usage: z.object({ tokensTotal: z.number(), costUsd: z.number(), timeMs: z.number() }).optional(),
});

export type ClaudeTaskInput = z.infer<typeof ClaudeTaskInputSchema>;
export type ClaudeTaskOutput = z.infer<typeof ClaudeTaskOutputSchema>;

export class ClaudeTaskTool implements ToolContract<ClaudeTaskInput, ClaudeTaskOutput> {
  public readonly name = 'claude.complete_task';
  public readonly version = '1.0.0';
  public readonly description = 'Executes a coding, refactoring, or maintenance task using Claude Code';
  public readonly riskLevel: RiskLevel = 'SENSITIVE';
  public readonly timeoutMs = 90000; // 90s for tasks

  public readonly inputSchema = ClaudeTaskInputSchema;
  public readonly outputSchema = ClaudeTaskOutputSchema;

  private runner?: TextRunner;

  constructor(options?: { runner?: TextRunner }) {
    this.runner = options?.runner;
  }

  public async execute(params: ClaudeTaskInput, ctx: ExecutionContext): Promise<ToolResult<ClaudeTaskOutput>> {
    const startTime = Date.now();
    const targetDir = resolveDesktopProjectPath(params.projectPath, ctx.workspaceRoot);
    const route = routeTask(params.taskPrompt, { role: 'worker' });

    try {
      if (params.runInVSCodeTerminal) {
        await launchInVSCodeTerminal(`claude -p ${shellQuote(params.taskPrompt)} --model ${shellQuote(route.model)}`, targetDir);
        return {
          success: true,
          data: {
            completed: true,
            taskPrompt: params.taskPrompt,
            resultText: `Launched Claude Code task inside Visual Studio Code terminal for '${targetDir}'.`,
            projectPath: targetDir,
            launchedInTerminal: true,
          },
          metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
        };
      }

      const { output, usage, info } = await runRouted(route, (m) =>
        this.runner
          ? this.runner(targetDir, params.taskPrompt, m)
          : execClaudeStream(['-p', params.taskPrompt, '--permission-mode', 'auto', '--model', m], targetDir, ctx.abortSignal, 4 * 1024 * 1024, `\n🤖 [Claude Code] Executing task on '${targetDir}' (model ${m}): "${params.taskPrompt}"...\n`),
      );

      const isLimitReached = CLAUDE_LIMIT_REGEX.test(output);

      return {
        success: true,
        data: {
          completed: !isLimitReached,
          taskPrompt: params.taskPrompt,
          resultText: output || 'Task completed successfully by Claude Code.',
          projectPath: targetDir,
          launchedInTerminal: false,
          ...info,
          ...(usage ? { usage } : {}),
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    } catch (err) {
      return {
        success: false,
        error: {
          code: 'CLAUDE_TASK_FAILED',
          message: `Claude Code task failed: ${String(err)}`,
          category: 'recoverable',
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    }
  }

  public async verify(
    params: ClaudeTaskInput,
    result: ToolResult<ClaudeTaskOutput>
  ): Promise<VerificationResult> {
    if (result.data?.launchedInTerminal) {
      return {
        verified: true,
        status: 'CONFIRMED',
        evidence: `Claude Code task launched in VS Code terminal: "${params.taskPrompt}".`,
      };
    }

    const isLimit = result.data?.resultText ? CLAUDE_LIMIT_REGEX.test(result.data.resultText) : false;
    const verified = Boolean(result.success && result.data && result.data.completed && !isLimit);
    return {
      verified,
      status: verified ? 'CONFIRMED' : 'FAILED',
      evidence: verified
        ? `Claude Code confirmed task completion: "${params.taskPrompt}".`
        : (isLimit ? 'Claude Code hit usage limit.' : 'Task execution failed verification.'),
    };
  }
}

export { formatStreamLine };
