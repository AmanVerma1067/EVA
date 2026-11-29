import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildStatusReport, EMPTY_TREE, resolveDatePhrase, moduleOf, renderStatusReport, runStatusReportCli, type StatusReport } from '../../../core/reports/StatusReport.js';
import type { CommandRunner } from '../../../core/pragmatic/QualityGate.js';

let root: string;

const git = (args: string[], date?: string): string =>
  execFileSync('git', ['-c', 'user.name=Tester', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], {
    cwd: root,
    encoding: 'utf-8',
    env: { ...process.env, ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) },
  });
const write = (rel: string, text: string): void => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
const commit = (msg: string, date: string): void => {
  git(['add', '-A']);
  git(['commit', '-m', msg], date);
};

const fakeRunner: CommandRunner = async (cmd, args) => {
  const out = args.indexOf('--outputFile');
  if (out >= 0) fs.writeFileSync(args[out + 1]!, JSON.stringify({ numTotalTests: 7, numPassedTests: 6, numFailedTests: 1, numPendingTests: 0 }));
  return { code: 0, stdout: '', stderr: '' };
};

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-status-fixture-'));
  git(['init', '-q']);
  write('package.json', JSON.stringify({ dependencies: { a: '1.0.0' } }, null, 2) + '\n');
  write('src/util.ts', 'export const one = 1;\nexport const two = 2;\n');
  write('core/foo/a.ts', 'export const a = 1;\nexport const b = 2;\nexport const c = 3;\n');
  write('old/gone.ts', 'export const gone = 1;\n');
  commit('base', '2026-01-01T12:00:00+00:00');

  write('src/util.ts', 'export const one = 1;\nexport const three = 3;\nexport const four = 4;\nexport const five = 5;\n'); // +3 -1
  write('tests/unit/util.test.ts', "import { it } from 'vitest';\nimport '../../src/util.js';\nit('x', () => {});\n");
  fs.rmSync(path.join(root, 'old/gone.ts'));
  write('security/x.ts', 'export const s = 1;\nexport const t = 2;\n');
  write('vitest.config.ts', 'export default {};\n');
  commit('period work', '2026-01-10T12:00:00+00:00');

  write('core/foo/a.ts', 'export const a = 1;\nexport const b = 2;\nexport const c = 3;\nexport const d = 4;\n'); // uncommitted +1
  write('notes.txt', 'l1\nl2\nl3\nl4\n'); // untracked, 4 lines
  write('package.json', JSON.stringify({ dependencies: { a: '2.0.0', b: '1.0.0' } }, null, 2) + '\n');
});

const memo = new Map<string, Promise<StatusReport>>();
const build = (since: string, runTests = false): Promise<StatusReport> => {
  const k = `${since}|${runTests}`;
  if (!memo.has(k)) memo.set(k, buildStatusReport({ repoRoot: root, since, runTests, runner: fakeRunner }));
  return memo.get(k)!;
};
const find = (r: StatusReport, p: string) => r.combined.find((f) => f.path === p)!;

describe('status report', () => {
  it('picks the base commit by date and counts commits in the period', async () => {
    const r = await build('2026-01-05');
    expect(r.period.baseCommit).toBe(git(['rev-parse', 'HEAD~1']).trim());
    expect(r.period.baseDate).toBe('2026-01-01T12:00:00Z');
    expect(r.commits.count).toBe(1);
    expect(r.commits.authors).toEqual([{ name: 'Tester', count: 1 }]);
    expect(r.commits.subjects).toEqual(['period work']);
  });

  it('falls back to the empty tree when nothing is older than since', async () => {
    const r = await build('2025-01-01');
    expect(r.period.baseCommit).toBe(EMPTY_TREE);
    expect(r.period.allHistory).toBe(true);
    expect(r.commits.count).toBe(2);
  });

  it('reports exact insertions and deletions and statuses', async () => {
    const r = await build('2026-01-05');
    const c = (p: string) => r.committed.find((f) => f.path === p)!;
    expect([c('src/util.ts').insertions, c('src/util.ts').deletions]).toEqual([3, 1]);
    expect(c('old/gone.ts')).toMatchObject({ status: 'deleted', insertions: 0, deletions: 1 });
    expect(c('security/x.ts')).toMatchObject({ status: 'added', insertions: 2 });
    expect(r.totals.committed).toEqual({ files: 5, insertions: 3 + 3 + 2 + 1, deletions: 2 });
  });

  it('marks uncommitted and untracked changes and totals them', async () => {
    const r = await build('2026-01-05');
    expect(r.uncommitted.find((f) => f.path === 'notes.txt')).toMatchObject({ untracked: true, insertions: 4, deletions: 0 });
    expect(r.uncommitted.find((f) => f.path === 'core/foo/a.ts')).toMatchObject({ insertions: 1, deletions: 0 });
    expect(find(r, 'core/foo/a.ts').uncommitted).toBe(true);
    expect(find(r, 'src/util.ts').uncommitted).toBeUndefined();
    expect(r.totals.uncommitted.files).toBe(3); // a.ts, package.json, notes.txt
    expect(r.totals.combined.files).toBe(r.committed.length + 3); // no overlap in the fixture
    expect(renderStatusReport(r, 'terminal')).toContain('notes.txt [untracked, uncommitted]');
  });

  it('diffs dependencies between base and working tree', async () => {
    const r = await build('2026-01-05');
    expect(r.dependencies).toEqual([
      { name: 'a', section: 'dependencies', before: '1.0.0', after: '2.0.0' },
      { name: 'b', section: 'dependencies', before: undefined, after: '1.0.0' },
    ]);
  });

  it('raises exact risk flags', async () => {
    const r = await build('2026-01-05');
    const risk = (s: string) => r.risks.find((x) => x.rule.startsWith(s))!.files;
    expect(risk('files under security/')).toEqual(['security/x.ts']);
    expect(risk('config changed')).toEqual(['vitest.config.ts']);
    expect(risk('dependency manifest')).toEqual(['package.json']);
    expect(risk('files deleted')).toEqual(['old/gone.ts']);
    expect(risk('source changed in a module')).toEqual(expect.arrayContaining(['core/foo', 'security']));
    expect(risk('source changed in a module')).not.toContain('src'); // tests/unit/util.test.ts imports src/util
  });

  it('groups by module with two segments for core/ and tools/', () => {
    expect(moduleOf('core/context/x.ts')).toBe('core/context');
    expect(moduleOf('tools/a/b/c.ts')).toBe('tools/a');
    expect(moduleOf('src/cli.ts')).toBe('src');
    expect(moduleOf('README.md')).toBe('(root)');
  });

  it('detects covering tests by import', async () => {
    const r = await build('2026-01-05');
    const cov = (f: string) => r.verification.covering.find((c) => c.file === f)!.tests;
    expect(cov('src/util.ts')).toEqual(['tests/unit/util.test.ts']);
    expect(cov('core/foo/a.ts')).toEqual([]);
    expect(r.verification.uncovered).toEqual(expect.arrayContaining(['core/foo/a.ts', 'security/x.ts']));
    expect(r.verification.testFiles).toBe(1);
    expect(r.verification.itCalls).toBe(1);
  });

  it('computes review before/after and LOC for a file changed in the period', async () => {
    const r = await build('2026-01-05');
    const row = r.effect.review.rows.find((x) => x.file === 'src/util.ts')!;
    expect(row.before).not.toBeNull();
    expect(typeof row.after).toBe('number');
    expect(r.effect.review.rows.find((x) => x.file === 'core/foo/a.ts')!.before).not.toBeNull();
    expect(r.effect.review.rows.find((x) => x.file === 'security/x.ts')!.before).toBeNull(); // new in period
    expect(r.effect.review.newFiles).toBe(2); // security/x.ts, vitest.config.ts
    // changed source: util 2->4, a.ts 3->4, gone.ts 1->0, security 0->2, vitest.config 0->1
    expect(r.effect.loc).toMatchObject({ files: 5, base: 6, now: 11, net: 5 });
  });

  it('uses the injected runner for tsc and vitest', async () => {
    const r = await build('2026-01-05', true);
    expect(r.effect.typecheck).toEqual({ passed: true, errors: 0, exit: 0 });
    expect(r.effect.tests).toEqual({ total: 7, passed: 6, failed: 1, skipped: 0 });
    expect(r.summary.length).toBeGreaterThanOrEqual(5);
    expect(r.summary.length).toBeLessThanOrEqual(8);
  });

  it('CLI returns 1 for a bad date or a non-repo, 0 otherwise', async () => {
    const quiet = { log: console.log, error: console.error };
    console.log = () => {};
    console.error = () => {};
    try {
      expect(await runStatusReportCli(['--since', 'garbage-date'], { repoRoot: root, runner: fakeRunner })).toBe(1);
      expect(await runStatusReportCli([], { repoRoot: os.tmpdir(), runner: fakeRunner })).toBe(1);
      expect(await runStatusReportCli(['--since', '2026-01-05', '--json'], { repoRoot: root, runner: fakeRunner })).toBe(0);
    } finally {
      Object.assign(console, quiet);
    }
  });
});

describe('resolveDatePhrase: whole-day periods', () => {
  // Sunday 29 Nov 2026, 15:00 local
  const sunday = new Date(2026, 10, 29, 15, 0);
  const midnight = (y: number, m: number, d: number) => new Date(y, m - 1, d).toISOString();
  it('"last sunday" on a Sunday is the Sunday 7 days earlier, at local midnight', () => {
    expect(resolveDatePhrase('last sunday', sunday)).toBe(midnight(2026, 11, 22));
    expect(resolveDatePhrase('Sunday', sunday)).toBe(midnight(2026, 11, 22));
  });
  it('"last sunday" on a Monday is yesterday', () => {
    expect(resolveDatePhrase('last sunday', new Date(2026, 10, 30, 0, 20))).toBe(midnight(2026, 11, 29));
  });
  it('relative and ISO phrases resolve to whole days', () => {
    expect(resolveDatePhrase('7d', sunday)).toBe(midnight(2026, 11, 22));
    expect(resolveDatePhrase('7 days ago', sunday)).toBe(midnight(2026, 11, 22));
    expect(resolveDatePhrase('2w', sunday)).toBe(midnight(2026, 11, 15));
    expect(resolveDatePhrase('yesterday', sunday)).toBe(midnight(2026, 11, 28));
    expect(resolveDatePhrase('2026-11-23', sunday)).toBe(midnight(2026, 11, 23));
    expect(resolveDatePhrase('monday', sunday)).toBe(midnight(2026, 11, 23));
  });
  it('anything else is passed to git unchanged', () => {
    expect(resolveDatePhrase('3 hours ago', sunday)).toBe('3 hours ago');
  });
});

