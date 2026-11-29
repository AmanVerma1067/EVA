/**
 * Build comparison: the same "build a small project" request given to Claude Code WITHOUT EVA (task verbatim,
 * Claude Code's default model) and WITH EVA (refined prompt, routed model), each in its own fresh empty directory.
 * Every number is Claude Code's own usage report (ClaudeStream.ts) or an exact count over the generated files.
 */

import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { countLines } from '../context/textStats.js';
import { PACKAGE_ROOT } from '../distribution/packageRoot.js';
import { refinePrompt } from '../instructions/PromptRefiner.js';
import { isAuthError, isModelUnavailableError, routeTask, runWithFallback } from '../providers/ModelRouting.js';
import { formatStreamLine, parseClaudeStream, type ModelBreakdown, type ParsedRun } from './ClaudeStream.js';
import { measureDir, type DirMetrics } from './BuildMeasure.js';
import { defaultRunner, type ClaudeRunner } from './DemoComparison.js';
import { pairedComparison, type PairedComparison } from './Stats.js';

export type Side = 'without' | 'with';
export interface BuildTask { id: string; task: string }
export interface BuildOptions {
  tasks: BuildTask[];
  outDir: string;
  runs?: number;
  model?: string;
  live?: boolean;
  runTests?: boolean;
  /** Root of the fresh work dirs: <workRoot>/<taskId>/run<r>/<side>. Default: ~/EVA-projects/<runStamp> (EVA_PROJECTS_DIR overrides). */
  workRoot?: string;
  runner?: ClaudeRunner;
  timeoutMs?: number;
  onProgress?: (line: string) => void;
}

export interface SideResult {
  side: Side;
  requestedModel?: string;
  servedModel: string;
  valid: boolean;
  invalidReason?: string;
  /** THE token metric: Σ over every model Claude Code used (result.modelUsage), incl. background calls. */
  tokensAllModels: number;
  tokensAllModelsSource: 'modelUsage' | 'usage-fallback';
  modelBreakdown: ModelBreakdown[];
  /** Main model only (result.usage). */
  tokensTotal: number;
  inputTotal: number;
  /** Cross-check: Σ per-turn input of the main model; should equal inputTotal. */
  inputSumOfTurns: number;
  outputTokens: number;
  peakContext: number;
  costUsd: number;
  timeMs: number;
  turns: number;
  toolCalls: number;
  answer: string;
  promptChars: number;
  promptLines: number;
  workDir: string;
  rawFile: string;
  dir: DirMetrics;
}
export interface RunResult { run: number; first: Side; without: SideResult; with: SideResult }

export const STAT_KEYS = ['tokensAllModels', 'timeMs', 'costUsd', 'totalLines', 'filesCreated'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type StatMap = Partial<Record<StatKey, PairedComparison>>;

export interface TaskPlan {
  tier: string;
  model: string;
  fallbacks: string[];
  reasons: string[];
  selected: { name: string; reason: string }[];
  chars: number;
  lines: number;
}
export interface TaskReport extends BuildTask { plan: TaskPlan; runs: RunResult[]; stats: StatMap }
export interface BuildReport {
  /** ISO time of the live runs (absent in reports written before this field existed). */
  generatedAt?: string;
  /** E.g. a work dir below a package.json (node --test would pick up that package's module type). */
  warnings?: string[];
  /** Set by `eva build --rerender`. */
  rerender?: { at: string; originalRunAt: string };
  live: boolean; runs: number; model?: string; runTests: boolean; tasks: TaskReport[]; pooled: StatMap }

export class BuildAbort extends Error {}
const LOGIN_MSG = 'Claude Code login expired: run `claude`, then `/login`, then retry.';
const TOOLS = 'Read,Write,Edit,Glob,Grep';

/** Identical for both sides except prompt and model. */
export const buildArgs = (prompt: string, model?: string): string[] => [
  '-p', prompt, '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--restricted', '--strict-mcp-config', '--disable-slash-commands',
  '--tools', TOOLS, '--permission-mode', 'acceptEdits', ...(model ? ['--model', model] : []),
];

export function loadBuildTasks(file = path.join(PACKAGE_ROOT, 'docs', 'demo', 'build-tasks.json')): BuildTask[] {
  const tasks = JSON.parse(fs.readFileSync(file, 'utf-8')) as BuildTask[];
  if (!Array.isArray(tasks) || tasks.some((t) => !t.id || !t.task)) throw new Error(`${file}: expected an array of {id,task}`);
  return tasks;
}

/**
 * Visible and outside any package tree (unlike the repo, whose package.json would make a generated CommonJS project load
 * as ESM): ~/EVA-projects/<stamp>. EVA_PROJECTS_DIR overrides the parent folder (the test setup points it at a temp dir).
 */
export const defaultWorkRoot = (stamp = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`): string =>
  path.join(process.env.EVA_PROJECTS_DIR ?? path.join(os.homedir(), 'EVA-projects'), stamp);

const HEARTBEAT_MS = 15_000;

/** Prints Claude's tool calls as they happen, plus a heartbeat while it is thinking, so a long run never looks stuck. */
function liveProgress(o: BuildOptions, label: string, cwd: string): { onLine: (line: string) => void; stop: () => void } {
  const started = Date.now();
  const timer = setInterval(() => o.onProgress?.(`${label}   ... still working (${Math.round((Date.now() - started) / 1000)}s)`), HEARTBEAT_MS);
  const onLine = (line: string) => {
    for (const l of formatStreamLine(line).split('\n')) if (l.startsWith('→')) o.onProgress?.(`${label}   ${l.split(`${cwd}/`).join('')}`);
  };
  return { onLine, stop: () => clearInterval(timer) };
}

/** Nearest ancestor directory (excluding dir itself) that contains a package.json. */
export function ancestorPackageJson(dir: string): string | undefined {
  for (let d = path.dirname(path.resolve(dir)); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, 'package.json'))) return path.join(d, 'package.json');
    if (path.dirname(d) === d) return undefined;
  }
}

const workDir = (o: BuildOptions, id: string, run: number, side: Side): string => path.join(o.workRoot ?? defaultWorkRoot(), id, `run${run}`, side);

function planFor(t: BuildTask, o: BuildOptions): TaskPlan {
  const route = routeTask(t.task, { role: 'worker', override: o.model });
  const ref = refinePrompt(t.task, { repoRoot: workDir(o, t.id, 1, 'with'), includeContext: false });
  return { tier: route.tier, model: route.model, fallbacks: route.fallbacks, reasons: route.reasons, selected: ref.selected, chars: ref.chars, lines: ref.lines };
}

interface Attempt { parsed: ParsedRun; stdout: string }

async function attempt(o: BuildOptions, cwd: string, prompt: string, model: string | undefined, rawFile: string): Promise<Attempt> {
  const runner = o.runner ?? defaultRunner;
  const label = o.tasks.length ? `[${path.basename(path.dirname(path.dirname(cwd)))} ${path.basename(cwd)}]` : '[eva create]';
  const live = liveProgress(o, label, cwd);
  const r = await runner(buildArgs(prompt, model), { cwd, timeoutMs: o.timeoutMs ?? 600_000, onLine: live.onLine }).finally(live.stop);
  fs.mkdirSync(path.dirname(rawFile), { recursive: true });
  fs.writeFileSync(rawFile, r.stdout);
  const parsed = parseClaudeStream(r.stdout);
  const why = parsed.invalidReason ?? r.stderr;
  if (!parsed.valid && (parsed.authError || isAuthError(r.stderr))) throw new BuildAbort(LOGIN_MSG);
  if (!parsed.valid && isModelUnavailableError(why)) throw new Error(why);
  if (!parsed.valid && !parsed.rawLineCount) parsed.invalidReason = r.stderr || parsed.invalidReason;
  return { parsed, stdout: r.stdout };
}

async function runClaude(o: BuildOptions, cwd: string, prompt: string, chain: (string | undefined)[], rawFile: string): Promise<ParsedRun> {
  if (chain.length === 1) return (await attempt(o, cwd, prompt, chain[0], rawFile)).parsed;
  const { value } = await runWithFallback(chain as string[], (m) => attempt(o, cwd, prompt, m, rawFile));
  return value.parsed;
}

async function runSide(o: BuildOptions, t: BuildTask, run: number, side: Side, plan: TaskPlan): Promise<SideResult> {
  const cwd = workDir(o, t.id, run, side);
  fs.mkdirSync(cwd, { recursive: true });
  const eva = side === 'with';
  const prompt = eva ? refinePrompt(t.task, { repoRoot: cwd, includeContext: false }).text : t.task;
  const chain = eva ? [plan.model, ...plan.fallbacks] : [o.model];
  const rawFile = path.join(o.outDir, 'raw', `${t.id}.run${run}.${side}.jsonl`);
  o.onProgress?.(`[${t.id} run ${run}] ${side} EVA: running Claude Code${chain[0] ? ` (model ${chain[0]})` : ' (default model)'}`);
  const p = await runClaude(o, cwd, prompt, chain, rawFile);
  const dir = await measureDir(cwd, { runTests: o.runTests });
  o.onProgress?.(`[${t.id} run ${run}] ${side} EVA: done in ${(p.timeMs / 1000).toFixed(1)}s, ${p.tokensAllModels.toLocaleString()} tokens, ${dir.fileCount} file(s) in ${cwd}`);
  return sideResult(side, p, { prompt, requestedModel: chain[0], cwd, rawFile, dir });
}

export function sideResult(side: Side, p: ParsedRun, x: { prompt: string; requestedModel?: string; cwd: string; rawFile: string; dir: DirMetrics }): SideResult {
  return {
    side, requestedModel: x.requestedModel, servedModel: p.fingerprint.model, valid: p.valid, invalidReason: p.invalidReason,
    tokensAllModels: p.tokensAllModels, tokensAllModelsSource: p.tokensAllModelsSource, modelBreakdown: p.modelBreakdown,
    tokensTotal: p.tokensTotal, inputTotal: p.inputTotal, inputSumOfTurns: p.inputSumOfTurns, outputTokens: p.outputTokens, peakContext: p.peakContext,
    costUsd: p.costUsd, timeMs: p.timeMs, turns: p.turns, toolCalls: p.toolCalls, answer: p.answer,
    promptChars: x.prompt.length, promptLines: countLines(x.prompt), workDir: x.cwd, rawFile: x.rawFile, dir: x.dir,
  };
}

async function runPair(o: BuildOptions, t: BuildTask, run: number, plan: TaskPlan): Promise<RunResult> {
  const order: Side[] = run % 2 === 1 ? ['without', 'with'] : ['with', 'without'];
  const got = {} as Record<Side, SideResult>;
  for (const side of order) got[side] = await runSide(o, t, run, side, plan);
  return { run, first: order[0]!, without: got.without, with: got.with };
}

const STAT_GET: Record<StatKey, (s: SideResult) => number> = {
  tokensAllModels: (s) => s.tokensAllModels,
  timeMs: (s) => s.timeMs,
  costUsd: (s) => s.costUsd,
  totalLines: (s) => s.dir.totalLines,
  filesCreated: (s) => s.dir.fileCount,
};

/** Paired comparison per metric over pairs where both sides are valid; undefined when a baseline value is not positive (relative savings undefined). */
export function statsFor(all: RunResult[]): StatMap {
  const out: StatMap = {};
  const pairs = all.filter((r) => r.without.valid && r.with.valid);
  if (!pairs.length) return out;
  for (const k of STAT_KEYS) {
    try {
      out[k] = pairedComparison(pairs.map((r) => STAT_GET[k](r.without)), pairs.map((r) => STAT_GET[k](r.with)));
    } catch {
      /* baseline not positive: leave undefined */
    }
  }
  return out;
}

export async function buildComparison(opts: BuildOptions): Promise<BuildReport> {
  const o: BuildOptions = { ...opts, workRoot: path.resolve(opts.workRoot ?? defaultWorkRoot()) };
  const pkg = ancestorPackageJson(o.workRoot!);
  const warnings = pkg ? [`work dir ${o.workRoot} is below ${pkg}: node --test and module resolution in the generated projects will see that package.json (for example "type": "module"); use --work <dir> outside any package tree`] : [];
  for (const w of warnings) o.onProgress?.(`WARNING: ${w}`);
  if (o.live) {
    o.onProgress?.(`Projects will be created in: ${o.workRoot}`);
    o.onProgress?.('Each Claude Code run takes about 20-70 s. Progress appears below; do not press Ctrl+C until "Wrote:" is printed.');
  }
  const runs = o.runs ?? 1;
  const tasks: TaskReport[] = [];
  for (const t of o.tasks) {
    const plan = planFor(t, o);
    const results: RunResult[] = [];
    for (let r = 1; o.live && r <= runs; r++) results.push(await runPair(o, t, r, plan));
    tasks.push({ ...t, plan, runs: results, stats: statsFor(results) });
  }
  const all = tasks.flatMap((t) => t.runs);
  return { generatedAt: new Date().toISOString(), ...(warnings.length ? { warnings } : {}), live: !!o.live, runs, model: o.model, runTests: !!o.runTests, tasks, pooled: all.length ? statsFor(all) : {} };
}

const EMPTY_DIR: DirMetrics = {
  files: [], fileCount: 0, totalLines: 0, totalChars: 0, linesByExt: {}, externalUrls: 0, cdnUrls: [], dependencies: 0,
  readme: false, gitignore: false, testFile: false, inlineHandlers: 0, semanticElements: 0, slop: [],
};

/** Tests run in a copy outside the EVA tree, so no ancestor package.json changes how the generated code loads. */
async function measureCopy(dir: string, runTests: boolean): Promise<DirMetrics> {
  if (!runTests) return measureDir(dir);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-rerender-'));
  try {
    fs.cpSync(dir, tmp, { recursive: true });
    return await measureDir(tmp, { runTests: true });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Re-parse one side from its saved raw stream and re-measure its work dir; a missing file marks the side invalid, nothing is invented. */
async function reSide(old: SideResult, runTests: boolean): Promise<SideResult> {
  const rawOk = fs.existsSync(old.rawFile);
  const dirOk = fs.existsSync(old.workDir);
  const p = parseClaudeStream(rawOk ? fs.readFileSync(old.rawFile, 'utf-8') : '');
  const dir = dirOk ? await measureCopy(old.workDir, runTests) : EMPTY_DIR;
  const missing = [...(rawOk ? [] : [`raw stream missing: ${old.rawFile}`]), ...(dirOk ? [] : [`work dir missing: ${old.workDir}`])];
  if (missing.length) {
    p.valid = false;
    p.invalidReason = missing.join('; ');
  }
  const r = sideResult(old.side, p, { prompt: '', requestedModel: old.requestedModel, cwd: old.workDir, rawFile: old.rawFile, dir });
  return { ...r, promptChars: old.promptChars, promptLines: old.promptLines };
}

/** `eva build --rerender`: recompute every measured value from the saved raw streams and work dirs. No Claude Code run. */
export async function rerenderReport(saved: BuildReport, o: { runTests?: boolean; originalRunAt: string }): Promise<BuildReport> {
  const tasks: TaskReport[] = [];
  for (const t of saved.tasks) {
    const runs: RunResult[] = [];
    for (const r of t.runs) runs.push({ run: r.run, first: r.first, without: await reSide(r.without, !!o.runTests), with: await reSide(r.with, !!o.runTests) });
    tasks.push({ ...t, runs, stats: statsFor(runs) });
  }
  const all = tasks.flatMap((t) => t.runs);
  return { ...saved, rerender: { at: new Date().toISOString(), originalRunAt: o.originalRunAt }, tasks, pooled: all.length ? statsFor(all) : {} };
}

/**
 * `eva create`: build one project with EVA's refined prompt and the routed model, in `dir`, with live progress.
 * The raw Claude Code stream is saved next to the folder (<dir>.claude-stream.jsonl) so it is not counted as a project file.
 */
export async function createProject(
  task: string,
  o: { dir: string; model?: string; runTests?: boolean; onProgress?: (line: string) => void; runner?: ClaudeRunner; timeoutMs?: number },
): Promise<{ result: SideResult; tier: string; reasons: string[]; warning?: string }> {
  fs.mkdirSync(o.dir, { recursive: true });
  const pkg = ancestorPackageJson(o.dir);
  const warning = pkg ? `${o.dir} is below ${pkg}; Node will apply that package.json to the new project` : undefined;
  const route = routeTask(task, { role: 'worker', override: o.model });
  const prompt = refinePrompt(task, { repoRoot: o.dir, includeContext: false }).text;
  const bo: BuildOptions = { tasks: [], outDir: o.dir, live: true, runner: o.runner, timeoutMs: o.timeoutMs, onProgress: o.onProgress };
  o.onProgress?.(`Creating in: ${o.dir}`);
  o.onProgress?.(`Model: ${route.model} (${route.tier}; ${route.reasons.join('; ')}). Usually 20-70 s; progress appears below.`);
  const rawFile = `${o.dir.replace(/\/+$/, '')}.claude-stream.jsonl`;
  const p = await runClaude(bo, o.dir, prompt, [route.model, ...route.fallbacks], rawFile);
  const dir = await measureDir(o.dir, { runTests: o.runTests });
  return { result: sideResult('with', p, { prompt, requestedModel: route.model, cwd: o.dir, rawFile, dir }), tier: route.tier, reasons: route.reasons, warning };
}

