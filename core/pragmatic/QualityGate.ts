/**
 * SDLC quality gate: typecheck, tests, code review, secret scan, dead code, duplicates.
 * Local only. External commands go through an injectable runner so the gate is testable.
 */

import { execFile, execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CodeReviewAuditor, scanSecrets } from './CodeReviewAuditor.js';
import { findDeadCode } from './DeadCodeFinder.js';
import { findDuplicates } from './DuplicateFinder.js';
import { findIntroducedNonsense } from './NonsenseFinder.js';
import { changedFiles, isTestPath, listSourceFiles } from './RepoFiles.js';

export type CommandRunner = (cmd: string, args: string[], opts: { cwd: string; timeoutMs: number }) => Promise<{ code: number; stdout: string; stderr: string }>;

export interface GateCheck {
  name: string;
  passed: boolean;
  /** Non-blocking checks (duplicates) report but never fail the gate. */
  blocking: boolean;
  skipped?: boolean;
  details: string;
  ms: number;
}

export interface QualityGateResult {
  passed: boolean;
  checks: GateCheck[];
  /** Files the review/secret/dead-code checks looked at. */
  files: string[];
  totalMs: number;
}

export interface QualityGateOptions {
  runTests?: boolean;
  files?: string[];
  runner?: CommandRunner;
  timeoutMs?: number;
}

export const defaultRunner: CommandRunner = (cmd, args, { cwd, timeoutMs }) =>
  new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as NodeJS.ErrnoException).code === 'number' ? ((err as NodeJS.ErrnoException).code as unknown as number) : 1) : 0;
      resolve({ code, stdout: String(stdout), stderr: err && (err as { killed?: boolean }).killed ? `timed out after ${timeoutMs}ms\n${stderr}` : String(stderr) });
    });
  });

const tail = (s: string, n = 400): string => s.trim().slice(-n);
const CODE_EXT = /\.(?:[cm]?[jt]sx?)$/;

export async function runQualityGate(repoRoot: string, opts: QualityGateOptions = {}): Promise<QualityGateResult> {
  const t0 = Date.now();
  const root = path.resolve(repoRoot);
  const runner = opts.runner ?? defaultRunner;
  const timeoutMs = opts.timeoutMs ?? 300_000;
  const checks: GateCheck[] = [];

  const changed = opts.files ?? changedFiles(root);
  const files = changed.length > 0 ? changed : listSourceFiles(root);
  const codeFiles = files.filter((f) => CODE_EXT.test(f) && !f.endsWith('.d.ts')).filter((f) => !isTestPath(f)); // tests: long describe() blocks are not a smell

  const run = async (name: string, blocking: boolean, fn: () => Promise<{ passed: boolean; details: string; skipped?: boolean }>): Promise<void> => {
    const s = Date.now();
    try {
      const r = await fn();
      checks.push({ name, blocking, passed: r.passed, skipped: r.skipped, details: r.details, ms: Date.now() - s });
    } catch (e) {
      checks.push({ name, blocking, passed: false, details: `check crashed: ${e instanceof Error ? e.message : String(e)}`, ms: Date.now() - s });
    }
  };

  await run('typecheck', true, async () => {
    if (!fs.existsSync(path.join(root, 'tsconfig.json'))) return { passed: true, skipped: true, details: 'no tsconfig.json' };
    const r = await runner('npx', ['tsc', '--noEmit'], { cwd: root, timeoutMs });
    const errors = (r.stdout + r.stderr).match(/error TS\d+/g)?.length ?? 0;
    return { passed: r.code === 0, details: r.code === 0 ? 'tsc --noEmit clean' : `${errors} type error(s), exit ${r.code}: ${tail(r.stdout || r.stderr)}` };
  });

  if (opts.runTests) {
    await run('tests', true, async () => {
      let hasTest = false;
      try {
        hasTest = !!(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8')) as { scripts?: Record<string, string> }).scripts?.test;
      } catch {
        /* no package.json */
      }
      if (!hasTest) return { passed: true, skipped: true, details: 'no "test" script in package.json' };
      const r = await runner('npm', ['test', '--silent'], { cwd: root, timeoutMs });
      return { passed: r.code === 0, details: r.code === 0 ? 'npm test passed' : `exit ${r.code}: ${tail(r.stdout || r.stderr)}` };
    });
  }

  await run('code-review', true, async () => {
    if (codeFiles.length === 0) return { passed: true, skipped: true, details: 'no code files to review' };
    const auditor = new CodeReviewAuditor({ workspaceRoot: root });
    const results = await Promise.all(codeFiles.map((f) => auditor.auditFile(f)));
    const avg = Math.round(results.reduce((s, r) => s + r.score, 0) / results.length);
    const worst = [...results].sort((a, b) => a.score - b.score)[0]!;
    // "Clean as you code": block only on problems this change introduces. A failing file blocks if it is new,
    // lost more than 5 points vs HEAD, or gained CRITICAL findings. Pre-existing debt is reported, not blocking.
    const critical = (r: { violations: { severity: string }[] }) => r.violations.filter((v) => v.severity === 'CRITICAL').length;
    const blocking: string[] = [];
    const legacy: string[] = [];
    results.forEach((r, i) => {
      if (r.verdict !== 'FAIL') return;
      const before = gitShowHead(root, codeFiles[i]!);
      const base = before === undefined ? undefined : auditor.auditCode(before, codeFiles[i]!);
      if (!base || r.score < base.score - 5 || critical(r) > critical(base)) {
        blocking.push(`${r.filePath} (${base ? `${base.score}→${r.score}` : `new, ${r.score}`})`);
      } else legacy.push(`${r.filePath} (${r.score})`);
    });
    return {
      passed: blocking.length === 0,
      details:
        `${results.length} file(s), avg score ${avg}/100, worst ${worst.filePath} ${worst.score}/100` +
        (blocking.length ? `; introduced by this change: ${blocking.join(', ')}` : '') +
        (legacy.length ? `; pre-existing debt (not blocking): ${legacy.length} file(s)` : ''),
    };
  });

  await run('secret-scan', true, async () => {
    const hits: string[] = [];
    for (const f of files.filter((x) => !isTestPath(x))) {
      const abs = path.join(root, f);
      try {
        if (fs.statSync(abs).size > 1_000_000) continue;
        const text = fs.readFileSync(abs, 'utf-8');
        if (text.includes('\0')) continue;
        for (const h of scanSecrets(text)) hits.push(`${f}:${h.line} ${h.name}`);
      } catch {
        /* unreadable file: skip */
      }
    }
    return { passed: hits.length === 0, details: hits.length ? `${hits.length} probable secret(s): ${hits.slice(0, 5).join('; ')}` : `${files.length} file(s) scanned (test fixtures excluded), none found` };
  });

  await run('dead-code', true, async () => {
    const r = findDeadCode(root, { onlyFiles: changed.length > 0 ? codeFiles : undefined });
    const imports = r.findings.filter((f) => f.kind === 'import');
    const summary = `${r.findings.length} finding(s), ${r.deletableLoc} deletable LOC (imports ${r.byKind.import.count}, locals ${r.byKind.local.count}, params ${r.byKind.parameter.count}, unused exports ${r.byKind.export.count})`;
    return { passed: imports.length === 0, details: imports.length ? `unused imports block the gate: ${imports.slice(0, 5).map((f) => `${f.file}:${f.line}`).join(', ')}; ${summary}` : summary };
  });

  await run('nonsense', true, async () => {
    if (changed.length === 0 || codeFiles.length === 0) return { passed: true, skipped: true, details: 'no changed code files' };
    const { introduced, current } = findIntroducedNonsense(root, codeFiles, (f) => gitShowHead(root, f));
    const k = current.byKind;
    const info = `informational: todo ${k.todo.count}, stubs ${k.stub.count}, inline no-ops ${k['inline-noop'].count}, console ${k.console.count}`;
    const list = introduced.slice(0, 8).map((f) => `${f.file}:${f.line} ${f.kind} [${f.rule}]`).join('; ');
    return { passed: introduced.length === 0, details: introduced.length ? `${introduced.length} introduced: ${list}; ${info}` : `none introduced in ${codeFiles.length} changed file(s); ${info}` };
  });

  await run('duplicates', false, async () => {
    const r = findDuplicates(root);
    return { passed: true, details: `${r.blocks.length} duplicate block(s), ${r.duplicatedLoc} duplicated LOC (informational)` };
  });

  return { passed: checks.every((c) => c.passed || !c.blocking), checks, files, totalMs: Date.now() - t0 };
}

/** File content at HEAD, or undefined if the file is new / not in a git repo. */
function gitShowHead(root: string, file: string): string | undefined {
  try {
    return execFileSync('git', ['show', `HEAD:${file}`], { cwd: root, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024 });
  } catch {
    return undefined;
  }
}
