/**
 * EVA demo comparison: WITH EVA vs WITHOUT EVA. Every number is either
 *  - MEASURED: taken from Claude Code's own usage report (`claude -p --output-format stream-json --verbose`,
 *    Claude's tokenizer) and combined only by exact formulas (see methods() in DemoRenderers.ts), or
 *  - an EXACT COUNT of characters / lines / findings in this repo or in the EVA pack.
 * Nothing is approximated, and there is no invented baseline.
 * Two-machine mode: parse the RAW streams stored in a baseline.json made by scripts/baseline_without_eva.mjs.
 */

import * as fs from 'node:fs';
import { PACKAGE_ROOT } from '../distribution/packageRoot.js';
import * as os from 'node:os';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { buildContextPack, indexRepo } from '../context/RepoContextEngine.js';
import { findDeadCode, type DeadCodeReport } from '../pragmatic/DeadCodeFinder.js';
import { findDuplicates } from '../pragmatic/DuplicateFinder.js';
import { YagniDecisionLadder } from '../pragmatic/YagniDecisionLadder.js';
import { CodeReviewAuditor } from '../pragmatic/CodeReviewAuditor.js';
import { runQualityGate, type QualityGateResult } from '../pragmatic/QualityGate.js';
import { isTestPath, listSourceFiles } from '../pragmatic/RepoFiles.js';
import { pairedComparison, mean, type PairedComparison } from './Stats.js';
import { buildClaudeArgs, parseClaudeStream, type ParsedRun } from './ClaudeStream.js';
import { headlines, methods, secs, sum } from './DemoRenderers.js';

export { headlines, methods, renderHtml, renderMarkdown, renderTerminal, writeReport } from './DemoRenderers.js';
export { buildClaudeArgs, parseClaudeStream } from './ClaudeStream.js';

// ---------------------------------------------------------------- types

export interface DemoTask {
  id: string;
  title: string;
  prompt: string;
  kind: 'explain' | 'bugfix' | 'feature';
}

export type ClaudeRunner = (
  args: string[],
  opts: { cwd: string; timeoutMs: number; onLine?: (line: string) => void },
) => Promise<{ stdout: string; stderr: string; code: number | null }>;

export const METRICS = [
  { key: 'tokensAllModels', label: 'Total tokens, all models (Claude Code)', unit: 'tokens' },
  { key: 'tokensTotal', label: 'Tokens, main model only (result.usage)', unit: 'tokens' },
  { key: 'inputTotal', label: 'Input tokens processed (all turns)', unit: 'tokens' },
  { key: 'peakContext', label: 'Peak context (largest single turn)', unit: 'tokens' },
  { key: 'costUsd', label: 'Cost (total_cost_usd)', unit: 'usd' },
  { key: 'timeMs', label: 'Time (duration_ms)', unit: 'ms' },
  { key: 'turns', label: 'Turns (num_turns)', unit: 'turns' },
] as const;
export type MetricKey = (typeof METRICS)[number]['key'];

export type Order = 'without-first' | 'with-first' | 'separate-machines';

export interface RunRecord {
  parsed: ParsedRun;
  /** Path of the exact stdout, relative to the report directory. */
  rawFile?: string;
}

export interface PairRecord {
  run: number;
  order: Order;
  without: RunRecord;
  with: RunRecord;
  /** Both runs valid. */
  valid: boolean;
  /** firstTurnInput(with) - firstTurnInput(without), valid pairs only. */
  packTokensExact?: number;
}

export interface MetricStat {
  metric: MetricKey;
  n: number;
  cmp: PairedComparison | null;
  note?: string;
}

export interface PackTokens {
  n: number;
  perPair: number[];
  mean: number;
  min: number;
  max: number;
}

export interface TaskReport {
  task: DemoTask;
  /** Exact counts of the EVA pack that is prepended to the WITH prompt. */
  pack: { chars: number; lines: number; files: number; prepMs: number };
  /** Decision text only; no LOC numbers. */
  yagni?: { step: string; decision: string; recommendation: string };
  pairs: PairRecord[];
  stats: MetricStat[];
  packTokens?: PackTokens;
}

export interface MachineInfo {
  hostHash: string;
  os: string;
  cpu: string;
  node: string;
  claude: string;
}

export interface BaselineRun {
  run: number;
  /** The exact stdout of `claude`, unparsed. */
  stdout: string;
  exitCode: number | null;
  stderr?: string;
}

export interface BaselineFile {
  kind?: string;
  timestamp: string;
  model: string;
  machine: MachineInfo;
  /** Flags used (without the prompt). */
  flags: string[];
  runs: number;
  results: Record<string, BaselineRun[]>;
}

export interface RepoLevel {
  deadCode: Pick<DeadCodeReport, 'deletableLoc' | 'byKind' | 'filesAnalyzed'> & { findings: number };
  duplicates: { duplicatedLoc: number; blocks: number };
  review: { avgScore: number; files: number; worst: { file: string; score: number }[] };
  gate: Pick<QualityGateResult, 'passed' | 'checks'> & { testsRan: boolean };
}

export interface Headline {
  label: string;
  value: string;
  tag: 'MEASURED' | 'EXACT COUNT';
  note: string;
}

export interface Overall {
  totalPairs: number;
  validPairs: number;
  stats: MetricStat[];
  packTokens?: PackTokens;
}

export interface DemoReport {
  generatedAt: string;
  /** Set by `eva demo --rerender`. */
  rerender?: { at: string; originalRunAt: string };
  repoRoot: string;
  model: string;
  live: boolean;
  runs: number;
  machines: 'same-machine' | 'two-machines' | 'offline-only';
  machineA: MachineInfo;
  machineB?: MachineInfo & { timestamp: string };
  repoSource: { chars: number; lines: number; files: number };
  tasks: TaskReport[];
  overall?: Overall;
  repo?: RepoLevel;
  warnings: string[];
  headlines: Headline[];
  methods: string[];
}

export interface BuildOptions {
  repoRoot: string;
  tasks: DemoTask[];
  model?: string;
  budget?: number;
  live?: boolean;
  runs?: number;
  tests?: boolean;
  repoLevel?: boolean;
  baseline?: BaselineFile;
  runner?: ClaudeRunner;
  timeoutMs?: number;
  /** Directory of the report; raw streams go to <outDir>/raw/. */
  outDir?: string;
  onProgress?: (line: string) => void;
}

/** Thrown to stop a live session at once (expired login, claude missing). */
export class LiveAbort extends Error {}

// ---------------------------------------------------------------- helpers

export function machineInfo(claudeVersion = 'unknown'): MachineInfo {
  return {
    hostHash: crypto.createHash('sha256').update(os.hostname()).digest('hex').slice(0, 8),
    os: `${os.type()} ${os.release()} ${os.arch()}`,
    cpu: os.cpus()[0]?.model ?? 'unknown',
    node: process.version,
    claude: claudeVersion,
  };
}

const packageRoot = PACKAGE_ROOT;

export function loadTasks(file = path.join(packageRoot, 'docs', 'demo', 'tasks.json')): DemoTask[] {
  const tasks = JSON.parse(fs.readFileSync(file, 'utf-8')) as DemoTask[];
  if (!Array.isArray(tasks) || tasks.some((t) => !t.id || !t.prompt)) throw new Error(`${file}: expected an array of {id,title,prompt,kind}`);
  return tasks;
}

/** Lines = newline-separated lines, a trailing newline does not add one. */
export const countLines = (text: string): number => (text.length === 0 ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0));

/** Exact characters and lines of every indexed source file. */
export function repoSourceStats(repoRoot: string): DemoReport['repoSource'] {
  const index = indexRepo(repoRoot);
  let chars = 0;
  let lines = 0;
  for (const f of index.files) {
    const text = fs.readFileSync(path.join(index.repoRoot, f.path), 'utf-8');
    chars += text.length;
    lines += countLines(text);
  }
  return { chars, lines, files: index.files.length };
}

/** The pack as sent to Claude, with exact counts. `files` = distinct files with code in the pack (repo-map lines excluded). */
export function packStats(query: string, repoRoot: string, budgetTokens?: number): { text: string; chars: number; lines: number; files: number; prepMs: number } {
  const pack = buildContextPack(query, { repoRoot, budgetTokens });
  return {
    text: pack.text,
    chars: pack.text.length,
    lines: countLines(pack.text),
    files: new Set(pack.items.filter((i) => i.kind !== 'map').map((i) => i.path)).size,
    prepMs: pack.timings.totalMs,
  };
}

// ---------------------------------------------------------------- Claude Code runs

export const defaultRunner: ClaudeRunner = (args, { cwd, timeoutMs, onLine }) =>
  new Promise((resolve) => {
    const p = spawn('claude', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      stderr += `timed out after ${secs(timeoutMs)}`;
      p.kill('SIGKILL');
    }, timeoutMs);
    let pending = '';
    p.stdout.on('data', (d) => {
      stdout += d;
      if (!onLine) return;
      const parts = (pending + d).split('\n');
      pending = parts.pop() ?? '';
      for (const line of parts) onLine(line);
    });
    p.stderr.on('data', (d) => (stderr += d));
    p.on('error', (e) => {
      clearTimeout(timer);
      resolve({ stdout, stderr: (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'claude CLI not found on PATH' : e.message, code: null });
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code });
    });
  });

/** Parse a run; when the CLI produced no JSON at all, the reason is its stderr. */
function parseRun(stdout: string, stderr: string, code: number | null): ParsedRun {
  const parsed = parseClaudeStream(stdout);
  if (!parsed.valid && parsed.rawLineCount === 0) parsed.invalidReason = `no output (exit ${code}): ${stderr.replace(/\s+/g, ' ').trim().slice(-300) || 'empty stderr'}`;
  return parsed;
}

const rawName = (taskId: string, run: number, side: 'with' | 'without'): string => `raw/${taskId}.run${run}.${side}.jsonl`;

function saveRaw(outDir: string | undefined, taskId: string, run: number, side: 'with' | 'without', stdout: string): string | undefined {
  if (!outDir) return undefined;
  const rel = rawName(taskId, run, side);
  fs.mkdirSync(path.join(outDir, 'raw'), { recursive: true });
  fs.writeFileSync(path.join(outDir, rel), stdout);
  return rel;
}

// ---------------------------------------------------------------- statistics

export function statFor(metric: MetricKey, pairs: { without: ParsedRun; with: ParsedRun }[]): MetricStat {
  if (!pairs.length) return { metric, n: 0, cmp: null, note: 'no valid pairs' };
  try {
    return { metric, n: pairs.length, cmp: pairedComparison(pairs.map((p) => p.without[metric]), pairs.map((p) => p.with[metric])) };
  } catch (e) {
    return { metric, n: pairs.length, cmp: null, note: (e as Error).message };
  }
}

const statsOf = (pairs: PairRecord[]): MetricStat[] => {
  const valid = pairs.filter((p) => p.valid).map((p) => ({ without: p.without.parsed, with: p.with.parsed }));
  return METRICS.map((m) => statFor(m.key, valid));
};

const packTokensOf = (vals: number[]): PackTokens | undefined => (vals.length ? { n: vals.length, perPair: vals, mean: mean(vals), min: Math.min(...vals), max: Math.max(...vals) } : undefined);

// ---------------------------------------------------------------- report

const makePair = (run: number, order: Order, without: RunRecord, withEva: RunRecord): PairRecord => {
  const valid = without.parsed.valid && withEva.parsed.valid;
  return { run, order, without, with: withEva, valid, ...(valid ? { packTokensExact: withEva.parsed.firstTurnInput - without.parsed.firstTurnInput } : {}) };
};

interface Session {
  o: BuildOptions;
  runner: ClaudeRunner;
  say: (s: string) => void;
  /** Number of live runs started so far (the first one gates the whole session). */
  started: number;
}

async function liveRun(s: Session, task: DemoTask, run: number, side: 'with' | 'without', prompt: string): Promise<RunRecord> {
  s.say(`Run ${run}/${runsOf(s.o)} ${side === 'with' ? 'WITH' : 'WITHOUT'} EVA: ${task.title}`);
  const r = await s.runner(buildClaudeArgs(prompt, { model: s.o.model }), { cwd: s.o.repoRoot, timeoutMs: s.o.timeoutMs ?? 300_000 });
  const parsed = parseRun(r.stdout, r.stderr, r.code);
  const rec: RunRecord = { parsed, rawFile: saveRaw(s.o.outDir, task.id, run, side, r.stdout) };
  if (s.started++ === 0 && !parsed.valid && (parsed.authError || parsed.rawLineCount === 0)) {
    throw new LiveAbort(parsed.authError ? 'Claude Code login expired: run `claude`, then `/login`, then retry.' : `First live run failed, stopping: ${parsed.invalidReason}`);
  }
  if (!parsed.valid) s.say(`  invalid: ${parsed.invalidReason}`);
  return rec;
}

const runsOf = (o: BuildOptions): number => o.runs ?? o.baseline?.runs ?? 3;

async function livePairs(s: Session, task: DemoTask, packText: string): Promise<PairRecord[]> {
  const { o } = s;
  const pairs: PairRecord[] = [];
  const withPrompt = `${task.prompt}\n\n${packText}`;
  for (let run = 1; run <= runsOf(o); run++) {
    if (o.baseline) {
      // Two-machine mode: this machine runs only WITH; WITHOUT comes from the raw stream in baseline.json.
      const b = o.baseline.results[task.id]?.find((x) => x.run === run);
      const without: RunRecord = b
        ? { parsed: parseRun(b.stdout, b.stderr ?? '', b.exitCode), rawFile: saveRaw(o.outDir, task.id, run, 'without', b.stdout) }
        : { parsed: parseClaudeStream(''), rawFile: undefined };
      if (!b) without.parsed.invalidReason = 'baseline.json has no run for this task and run index';
      pairs.push(makePair(run, 'separate-machines', without, await liveRun(s, task, run, 'with', withPrompt)));
      continue;
    }
    const withFirst = run % 2 === 0; // alternate who goes first, run 1 = WITHOUT first
    const rec = {} as Record<'with' | 'without', RunRecord>;
    for (const side of (withFirst ? ['with', 'without'] : ['without', 'with']) as ('with' | 'without')[]) {
      rec[side] = await liveRun(s, task, run, side, side === 'with' ? withPrompt : task.prompt);
    }
    pairs.push(makePair(run, withFirst ? 'with-first' : 'without-first', rec.without, rec.with));
  }
  return pairs;
}

async function buildTaskReport(s: Session, task: DemoTask, i: number, ladder: YagniDecisionLadder): Promise<TaskReport> {
  const { o, say } = s;
  say(`[${i + 1}/${o.tasks.length}] Preparing EVA pack: ${task.title}`);
  const { text, ...pack } = packStats(task.prompt, o.repoRoot, o.budget);
  const tr: TaskReport = { task, pack, pairs: [], stats: [] };
  if (task.kind === 'feature') {
    const y = ladder.evaluate({ taskDescription: task.prompt, workspaceRoot: o.repoRoot });
    tr.yagni = { step: y.stepName, decision: y.decision, recommendation: y.suggestedApproach };
  }
  if (o.live) tr.pairs = await livePairs(s, task, text);
  tr.stats = statsOf(tr.pairs);
  tr.packTokens = packTokensOf(tr.pairs.flatMap((p) => (p.packTokensExact === undefined ? [] : [p.packTokensExact])));
  return tr;
}

function warningsFor(o: Pick<BuildOptions, 'baseline' | 'model'>, tasks: TaskReport[], machines: DemoReport['machines']): string[] {
  const w: string[] = [];
  const runs = tasks.flatMap((t) => t.pairs.flatMap((p) => [p.without.parsed, p.with.parsed])).filter((p) => p.rawLineCount > 0);
  const models = [...new Set(runs.map((r) => r.fingerprint.model))];
  const versions = [...new Set(runs.map((r) => r.fingerprint.claudeCodeVersion))];
  if (models.length > 1) w.push(`Different models were used across runs: ${models.join(', ')}. Token counts are not comparable across models.`);
  if (versions.length > 1) w.push(`Different Claude Code versions were used across runs: ${versions.join(', ')}.`);
  if (runs.some((r) => r.fingerprint.hookEventCount + r.fingerprint.mcpServerCount + r.fingerprint.pluginCount > 0)) w.push('At least one run loaded hooks, MCP servers or plugins; the controlled setup was not fully isolated (see fingerprint in report.json).');
  if (machines === 'two-machines') w.push('WITHOUT and WITH ran on different machines: time is NOT comparable across different machines and networks; token counts are comparable.');
  if (o.baseline) {
    const mine = buildClaudeArgs('', { model: o.model }).slice(2).join(' ');
    if (o.baseline.flags.join(' ') !== mine) w.push(`Baseline flags differ from this machine's flags (baseline: ${o.baseline.flags.join(' ')}; here: ${mine}).`);
  }
  return w;
}

function machinesKind(o: BuildOptions, a: MachineInfo): DemoReport['machines'] {
  if (!o.live) return 'offline-only';
  return o.baseline && o.baseline.machine.hostHash !== a.hostHash ? 'two-machines' : 'same-machine';
}

function overallOf(allPairs: PairRecord[]): Overall {
  const valid = allPairs.filter((p) => p.valid);
  return { totalPairs: allPairs.length, validPairs: valid.length, stats: statsOf(allPairs), packTokens: packTokensOf(valid.map((p) => p.packTokensExact!)) };
}

export async function buildReport(o: BuildOptions): Promise<DemoReport> {
  const say = o.onProgress ?? (() => {});
  if (o.baseline && !o.live) throw new Error('--baseline needs --live: this machine runs the WITH side and pairs it with the baseline runs');
  const s: Session = { o, runner: o.runner ?? defaultRunner, say, started: 0 };
  const ladder = new YagniDecisionLadder({ mode: 'full', persist: false });
  const tasks: TaskReport[] = [];
  for (const [i, task] of o.tasks.entries()) tasks.push(await buildTaskReport(s, task, i, ladder));

  const allPairs = tasks.flatMap((t) => t.pairs);
  const seen = allPairs.flatMap((p) => [p.with.parsed, p.without.parsed]).find((p) => p.fingerprint.model !== 'unknown');
  const machineA = machineInfo(seen?.fingerprint.claudeCodeVersion);
  const machines = machinesKind(o, machineA);
  const report: DemoReport = {
    generatedAt: new Date().toISOString(),
    repoRoot: o.repoRoot,
    model: seen?.fingerprint.model ?? o.model ?? 'claude default',
    live: !!o.live,
    runs: o.live ? runsOf(o) : 0,
    machines,
    machineA,
    machineB: o.baseline ? { ...o.baseline.machine, timestamp: o.baseline.timestamp } : undefined,
    repoSource: repoSourceStats(o.repoRoot),
    tasks,
    overall: o.live ? overallOf(allPairs) : undefined,
    repo: o.repoLevel ? await repoLevel(o, say) : undefined,
    warnings: warningsFor(o, tasks, machines),
    headlines: [],
    methods: [],
  };
  report.headlines = headlines(report);
  report.methods = methods(report);
  return report;
}

/** `eva demo --rerender`: re-parse every saved raw stream with the current parser and recompute stats. No Claude Code run; pack/repo-level parts are kept from the saved report. */
export function rerenderDemo(saved: DemoReport, outDir: string): DemoReport {
  const redo = (rec: RunRecord): RunRecord => {
    const file = rec.rawFile ? path.join(outDir, rec.rawFile) : undefined;
    if (file && fs.existsSync(file)) return { ...rec, parsed: parseClaudeStream(fs.readFileSync(file, 'utf-8')) };
    const parsed = parseClaudeStream('');
    parsed.invalidReason = file ? `raw stream missing: ${file}` : 'no raw stream was saved for this run';
    return { ...rec, parsed };
  };
  const tasks = saved.tasks.map((t): TaskReport => {
    const pairs = t.pairs.map((p) => makePair(p.run, p.order, redo(p.without), redo(p.with)));
    return { ...t, pairs, stats: statsOf(pairs), packTokens: packTokensOf(pairs.flatMap((p) => (p.packTokensExact === undefined ? [] : [p.packTokensExact]))) };
  });
  const allPairs = tasks.flatMap((t) => t.pairs);
  const keptBaseline = saved.warnings.filter((w) => w.startsWith('Baseline flags differ'));
  const report: DemoReport = {
    ...saved,
    rerender: { at: new Date().toISOString(), originalRunAt: saved.rerender?.originalRunAt ?? saved.generatedAt },
    tasks,
    overall: saved.live ? overallOf(allPairs) : undefined,
    warnings: [...warningsFor({}, tasks, saved.machines), ...keptBaseline],
  };
  report.headlines = headlines(report);
  report.methods = methods(report);
  return report;
}

async function repoLevel(o: BuildOptions, say: (s: string) => void): Promise<RepoLevel> {
  say('Repo-level: dead code, duplicates, review scores');
  const dead = findDeadCode(o.repoRoot);
  const dup = findDuplicates(o.repoRoot);
  const auditor = new CodeReviewAuditor({ workspaceRoot: o.repoRoot });
  const scored: { file: string; score: number }[] = [];
  for (const f of listSourceFiles(o.repoRoot).filter((f) => !isTestPath(f))) scored.push({ file: f, score: (await auditor.auditFile(f)).score });
  say(o.tests ? 'Repo-level: quality gate (running tests)' : 'Repo-level: quality gate (tests skipped)');
  const gate = await runQualityGate(o.repoRoot, { runTests: !!o.tests });
  return {
    deadCode: { deletableLoc: dead.deletableLoc, byKind: dead.byKind, filesAnalyzed: dead.filesAnalyzed, findings: dead.findings.length },
    duplicates: { duplicatedLoc: dup.duplicatedLoc, blocks: dup.blocks.length },
    review: {
      avgScore: scored.length ? Math.round((sum(scored.map((s) => s.score)) / scored.length) * 10) / 10 : 0,
      files: scored.length,
      worst: [...scored].sort((a, b) => a.score - b.score).slice(0, 5),
    },
    gate: { passed: gate.passed, checks: gate.checks, testsRan: !!o.tests },
  };
}

// ---------------------------------------------------------------- exact pack size (eva tokens measure)

export interface MeasureResult {
  /** firstTurnInput(with pack) - firstTurnInput(without pack), Claude's tokenizer. */
  packTokensExact: number;
  withoutInput: number;
  withInput: number;
  model: string;
  costUsd: number;
  packChars: number;
}

/** Two single-turn calls (no tools) whose prompts differ only by the EVA pack. Throws with a clear message on failure. */
export async function measurePackTokens(task: string, o: { repoRoot: string; model?: string; budget?: number; runner?: ClaudeRunner; timeoutMs?: number }): Promise<MeasureResult> {
  const runner = o.runner ?? defaultRunner;
  const pack = packStats(task, o.repoRoot, o.budget);
  const base = `Reply with the single word OK.\n\n${task}`;
  const call = async (prompt: string): Promise<ParsedRun> => {
    const r = await runner(buildClaudeArgs(prompt, { model: o.model, tools: '' }), { cwd: o.repoRoot, timeoutMs: o.timeoutMs ?? 300_000 });
    const p = parseRun(r.stdout, r.stderr, r.code);
    if (!p.valid) throw new Error(p.authError ? 'Claude Code login expired: run `claude`, then `/login`, then retry.' : `claude call failed: ${p.invalidReason}`);
    return p;
  };
  const without = await call(base);
  const withEva = await call(`${base}\n\n${pack.text}`);
  return {
    packTokensExact: withEva.firstTurnInput - without.firstTurnInput,
    withoutInput: without.inputTotal,
    withInput: withEva.inputTotal,
    model: withEva.fingerprint.model,
    costUsd: without.costUsd + withEva.costUsd,
    packChars: pack.chars,
  };
}
