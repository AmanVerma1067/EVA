/**
 * CLI entry points for `eva demo` and `eva compare` (report building lives in DemoComparison.ts).
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { PACKAGE_ROOT } from '../distribution/packageRoot.js';
import { setGlobalLogLevel } from '../logger/Logger.js';
import { buildReport, loadTasks, rerenderDemo, type BaselineFile, type BuildOptions, type ClaudeRunner, type DemoReport, type DemoTask } from './DemoComparison.js';
import { renderTerminal, runErrors, trunc, writeReport } from './DemoRenderers.js';

const VALUE_FLAGS = new Set(['model', 'budget', 'repo', 'tasks', 'baseline', 'out', 'runs', 'only', 'work', 'dir']);
export function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string | true> } {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) positional.push(a);
    else if (VALUE_FLAGS.has(a.slice(2))) flags[a.slice(2)] = args[++i] ?? '';
    else flags[a.slice(2)] = true;
  }
  return { positional, flags };
}

const progress = (line: string): void => void process.stderr.write(`${line}\n`);

function common(flags: Record<string, string | true>): Pick<BuildOptions, 'repoRoot' | 'model' | 'budget' | 'live' | 'runs' | 'onProgress'> {
  const runs = typeof flags.runs === 'string' ? Number(flags.runs) : undefined;
  if (runs !== undefined && (!Number.isInteger(runs) || runs < 1)) throw new Error('--runs must be a positive integer');
  return {
    repoRoot: path.resolve(typeof flags.repo === 'string' ? flags.repo : process.cwd()),
    model: typeof flags.model === 'string' ? flags.model : undefined,
    budget: typeof flags.budget === 'string' ? Number(flags.budget) : undefined,
    live: flags.live === true,
    runs,
    onProgress: progress,
  };
}

/** eva compare "<prompt>" [--live] [--runs n] [--model m] [--budget n] [--repo path] */
export async function runCompareCli(args: string[], runner?: ClaudeRunner): Promise<number> {
  setGlobalLogLevel('warn');
  const { positional, flags } = parseFlags(args);
  if (!positional[0]) {
    process.stderr.write('usage: eva compare "<prompt>" [--live] [--runs n] [--model m] [--budget n] [--repo path]\n');
    return 1;
  }
  try {
    const task: DemoTask = { id: 'adhoc', title: trunc(positional[0], 60), prompt: positional[0], kind: 'explain' };
    const report = await buildReport({ ...common(flags), tasks: [task], runner });
    process.stdout.write(renderTerminal(report));
    return 0;
  } catch (e) {
    process.stderr.write(`eva compare failed: ${(e as Error).message}\n`);
    return 1;
  }
}

function selectTasks(flags: Record<string, string | true>): DemoTask[] {
  const all = loadTasks(typeof flags.tasks === 'string' ? path.resolve(flags.tasks) : undefined);
  if (typeof flags.only !== 'string') return all;
  const ids = flags.only.split(',').map((x) => x.trim()).filter(Boolean);
  const picked = all.filter((t) => ids.includes(t.id));
  if (!picked.length) throw new Error(`--only matched no task id (${ids.join(', ')})`);
  return picked;
}

/** eva demo [--live] [--runs n] [--only id,id] [--tests] [--tasks file] [--baseline file] [--out dir] [--model m] [--budget n] [--repo path] */
export async function runDemoCli(args: string[], runner?: ClaudeRunner): Promise<number> {
  setGlobalLogLevel('warn');
  const { flags } = parseFlags(args);
  try {
    const c = common(flags);
    const baseline = typeof flags.baseline === 'string' ? (JSON.parse(fs.readFileSync(flags.baseline, 'utf-8')) as BaselineFile) : undefined;
    if (baseline && (typeof baseline.results !== 'object' || !baseline.machine)) throw new Error('baseline file is not a baseline.json from scripts/baseline_without_eva.mjs');
    const outDir = path.resolve(typeof flags.out === 'string' ? flags.out : path.join(PACKAGE_ROOT, 'docs', 'demo', 'latest'));
    if (flags.rerender === true) {
      const file = path.join(outDir, 'report.json');
      if (!fs.existsSync(file)) throw new Error(`--rerender needs ${file} (run eva demo --live first)`);
      const report = rerenderDemo(JSON.parse(fs.readFileSync(file, 'utf-8')) as DemoReport, outDir);
      const files = writeReport(report, outDir);
      process.stdout.write(`${renderTerminal(report)}\nWrote:\n${files.map((f) => `  ${f}`).join('\n')}\n`);
      return 0;
    }
    const tasks = selectTasks(flags);
    const report = await buildReport({ ...c, tasks, tests: flags.tests === true, repoLevel: true, baseline, runner, outDir });
    const files = writeReport(report, outDir);
    process.stdout.write(`${renderTerminal(report)}\nWrote:\n${files.map((f) => `  ${f}`).join('\n')}\n`);
    return runErrors(report).length && report.live && !report.overall?.validPairs ? 1 : 0;
  } catch (e) {
    process.stderr.write(`eva demo failed: ${(e as Error).message}\n`);
    return 1;
  }
}
