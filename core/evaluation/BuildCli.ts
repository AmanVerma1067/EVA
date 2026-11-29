/** CLI entry for `eva build [--live] [--runs N] [--tasks f] [--only ids] [--model M] [--out dir] [--run-tests]`. */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { PACKAGE_ROOT } from '../distribution/packageRoot.js';
import { setGlobalLogLevel } from '../logger/Logger.js';
import { BuildAbort, buildComparison, loadBuildTasks, rerenderReport, type BuildReport, type BuildOptions, type BuildTask } from './BuildComparison.js';
import { renderBuildReport, writeBuildReport } from './BuildRender.js';
import { parseFlags } from './DemoCli.js';
import type { ClaudeRunner } from './DemoComparison.js';

function pick(tasks: BuildTask[], only: string | true | undefined): BuildTask[] {
  if (typeof only !== 'string') return tasks;
  const ids = only.split(',').map((x) => x.trim()).filter(Boolean);
  const picked = tasks.filter((t) => ids.includes(t.id));
  if (!picked.length) throw new Error(`--only matched no task id (${ids.join(', ')})`);
  return picked;
}

function options(flags: Record<string, string | true>, runner?: ClaudeRunner): BuildOptions {
  const runs = typeof flags.runs === 'string' ? Number(flags.runs) : 1;
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs must be a positive integer');
  const file = typeof flags.tasks === 'string' ? path.resolve(flags.tasks) : undefined;
  return {
    tasks: pick(loadBuildTasks(file), flags.only),
    outDir: path.resolve(typeof flags.out === 'string' ? flags.out : path.join(PACKAGE_ROOT, 'docs', 'demo', 'build-latest')),
    runs,
    model: typeof flags.model === 'string' ? flags.model : undefined,
    live: flags.live === true,
    runTests: flags['run-tests'] === true,
    workRoot: typeof flags.work === 'string' ? path.resolve(flags.work) : undefined,
    runner,
    onProgress: (l) => void process.stderr.write(`${l}\n`),
  };
}

/** `eva build --rerender [--out dir] [--run-tests]`: no Claude Code run; re-parse saved raw streams, re-measure the saved work dirs. */
async function rerender(flags: Record<string, string | true>): Promise<number> {
  const outDir = path.resolve(typeof flags.out === 'string' ? flags.out : path.join(PACKAGE_ROOT, 'docs', 'demo', 'build-latest'));
  const file = path.join(outDir, 'report.json');
  if (!fs.existsSync(file)) throw new Error(`--rerender needs ${file} (run eva build --live first)`);
  const saved = JSON.parse(fs.readFileSync(file, 'utf-8')) as BuildReport;
  const originalRunAt = saved.rerender?.originalRunAt ?? saved.generatedAt ?? `unknown (report.json has no run timestamp; file last modified ${fs.statSync(file).mtime.toISOString()})`;
  const report = await rerenderReport(saved, { runTests: flags['run-tests'] === true, originalRunAt });
  const files = writeBuildReport(report, outDir);
  process.stdout.write(`${renderBuildReport(report, 'terminal')}\nWrote:\n${files.map((f) => `  ${f}`).join('\n')}\n`);
  return 0;
}

export async function runBuildCli(args: string[], runner?: ClaudeRunner): Promise<number> {
  setGlobalLogLevel('warn');
  try {
    const { flags } = parseFlags(args);
    if (flags.rerender === true) return await rerender(flags);
    const o = options(flags, runner);
    const report = await buildComparison(o);
    const files = writeBuildReport(report, o.outDir);
    process.stdout.write(`${renderBuildReport(report, 'terminal')}\nWrote:\n${files.map((f) => `  ${f}`).join('\n')}\n`);
    return 0;
  } catch (e) {
    const msg = (e as Error).message;
    process.stderr.write(e instanceof BuildAbort ? `eva build stopped: ${msg}\n` : `eva build failed: ${msg}\n`);
    return 1;
  }
}
