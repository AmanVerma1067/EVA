/**
 * Status report: what changed since a date, its effect on the project, and how it is verified.
 * Every number is an exact count from git or from a tool run; anything that cannot be computed says so.
 * git is called with execFile + args arrays (no shell). Tool runs (tsc, gate, vitest) go through an injectable runner.
 */

import { countLines } from '../context/textStats.js';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CodeReviewAuditor } from '../pragmatic/CodeReviewAuditor.js';
import { findDeadCode } from '../pragmatic/DeadCodeFinder.js';
import { defaultRunner, runQualityGate, type CommandRunner, type GateCheck } from '../pragmatic/QualityGate.js';
import { isTestPath, listFiles } from '../pragmatic/RepoFiles.js';

export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

export type ChangeStatus = 'added' | 'modified' | 'deleted' | 'renamed';

export interface FileChange {
  path: string;
  oldPath?: string;
  status: ChangeStatus;
  /** null for binary files (git reports "-"). */
  insertions: number | null;
  deletions: number | null;
  /** Set on the combined list: the file also differs from HEAD in the working tree. */
  uncommitted?: boolean;
  untracked?: boolean;
}

export interface Totals { files: number; insertions: number; deletions: number }
export interface GroupTotals extends Totals { module: string }
export interface DepChange { name: string; section: string; before?: string; after?: string }
export interface ReviewDelta { file: string; before: number | null; after: number }
export interface TestRun { total: number; passed: number; failed: number; skipped: number }
export interface Covering { file: string; tests: string[] }

export interface StatusReport {
  repoRoot: string;
  generatedAt: string;
  period: { phrase: string; until?: string; cutoffIso: string; baseCommit: string; baseDate: string | null; allHistory: boolean; endCommit: string };
  commits: { count: number; authors: Array<{ name: string; count: number }>; subjects: string[] };
  committed: FileChange[];
  uncommitted: FileChange[];
  combined: FileChange[];
  totals: { committed: Totals; uncommitted: Totals; combined: Totals; byStatus: Record<ChangeStatus, number> };
  groups: GroupTotals[];
  dependencies: DepChange[];
  risks: Array<{ rule: string; files: string[] }>;
  effect: {
    typecheck: { passed: boolean; errors: number; exit: number };
    gate: { passed: boolean; checks: GateCheck[]; note: string };
    review: { rows: ReviewDelta[]; avgBefore: number | null; avgAfter: number | null; avgDelta: number | null; newFiles: number };
    deadCode: { findings: number; deletableLoc: number; note: string } | { error: string };
    loc: { files: number; base: number; now: number; net: number };
    tests: TestRun | { skipped: string } | { error: string };
  };
  verification: {
    testFiles: number;
    itCalls: number;
    guardFile: boolean;
    gateChecks: string[];
    auditVerify: string;
    covering: Covering[];
    uncovered: string[];
  };
  summary: string[];
}

export interface StatusOptions {
  repoRoot: string;
  since: string;
  until?: string;
  runTests?: boolean;
  runner?: CommandRunner;
}

// ---------------------------------------------------------------- git helpers

function git(root: string, args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf-8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

function gitOrUndefined(root: string, args: string[]): string | undefined {
  try {
    return git(root, args);
  } catch {
    return undefined;
  }
}

export { countLines };

// ---------------------------------------------------------------- diff parsing

type Num = { ins: number | null; del: number | null; oldPath?: string };

/** `git diff --numstat -z`: "ins\tdel\tpath\0" or, for renames, "ins\tdel\t\0old\0new\0". */
export function parseNumstat(out: string): Map<string, Num> {
  const map = new Map<string, Num>();
  const t = out.split('\0');
  const n = (s: string): number | null => (s === '-' ? null : Number(s));
  for (let i = 0; i < t.length; i++) {
    const m = /^(\d+|-)\t(\d+|-)\t(.*)$/s.exec(t[i]!);
    if (!m) continue;
    if (m[3] === '') {
      map.set(t[i + 2]!, { ins: n(m[1]!), del: n(m[2]!), oldPath: t[i + 1]! });
      i += 2;
    } else map.set(m[3]!, { ins: n(m[1]!), del: n(m[2]!) });
  }
  return map;
}

const STATUS: Record<string, ChangeStatus> = { A: 'added', M: 'modified', D: 'deleted', R: 'renamed', C: 'added', T: 'modified' };

/** `git diff --name-status -z`: "S\0path\0" or "R100\0old\0new\0". */
export function parseNameStatus(out: string): Array<{ path: string; oldPath?: string; status: ChangeStatus }> {
  const t = out.split('\0');
  const res: Array<{ path: string; oldPath?: string; status: ChangeStatus }> = [];
  for (let i = 0; i < t.length && t[i] !== ''; ) {
    const s = t[i]![0]!;
    if (s === 'R' || s === 'C') {
      res.push({ path: t[i + 2]!, oldPath: t[i + 1]!, status: STATUS[s]! });
      i += 3;
    } else {
      res.push({ path: t[i + 1]!, status: STATUS[s] ?? 'modified' });
      i += 2;
    }
  }
  return res;
}

function diffSet(root: string, range: string[]): FileChange[] {
  const nums = parseNumstat(git(root, ['diff', '--numstat', '-z', '-M', ...range]));
  return parseNameStatus(git(root, ['diff', '--name-status', '-z', '-M', ...range])).map((f) => {
    const x = nums.get(f.path);
    return { ...f, insertions: x?.ins ?? null, deletions: x?.del ?? null };
  });
}

function untrackedFiles(root: string): FileChange[] {
  const names = git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);
  return names.map((p) => {
    const buf = fs.readFileSync(path.join(root, p));
    const binary = buf.includes(0);
    return { path: p, status: 'added', insertions: binary ? null : countLines(buf.toString('utf-8')), deletions: binary ? null : 0, untracked: true, uncommitted: true };
  });
}

export function sumTotals(list: FileChange[]): Totals {
  return { files: list.length, insertions: list.reduce((s, f) => s + (f.insertions ?? 0), 0), deletions: list.reduce((s, f) => s + (f.deletions ?? 0), 0) };
}

export function moduleOf(p: string): string {
  const seg = p.split('/');
  if (seg.length === 1) return '(root)';
  return (seg[0] === 'core' || seg[0] === 'tools') && seg.length > 2 ? `${seg[0]}/${seg[1]}` : seg[0]!;
}

function groupBy(list: FileChange[]): GroupTotals[] {
  const by = new Map<string, FileChange[]>();
  for (const f of list) by.set(moduleOf(f.path), [...(by.get(moduleOf(f.path)) ?? []), f]);
  return [...by].map(([module, fs2]) => ({ module, ...sumTotals(fs2) })).sort((a, b) => b.insertions + b.deletions - (a.insertions + a.deletions));
}

// ---------------------------------------------------------------- period

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/**
 * Day-based phrases resolve to local midnight so a period covers whole days:
 * "last sunday" / "sunday" = the most recent Sunday strictly before today (on a Sunday that is 7 days ago);
 * "today", "yesterday", "N days ago", "N weeks ago", "7d", "2w", "YYYY-MM-DD". Anything else goes to git unchanged.
 */
export function resolveDatePhrase(phrase: string, now: Date = new Date()): string {
  const p = phrase.trim().toLowerCase();
  const daysBack = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n).toISOString();
  const weekday = /^(?:last\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/.exec(p);
  if (weekday) return daysBack((now.getDay() - WEEKDAYS.indexOf(weekday[1]!) + 7) % 7 || 7);
  if (p === 'today') return daysBack(0);
  if (p === 'yesterday') return daysBack(1);
  const rel = /^(\d+)\s*(d|days?|w|weeks?)(?:\s+ago)?$/.exec(p);
  if (rel) return daysBack(Number(rel[1]) * (rel[2]!.startsWith('w') ? 7 : 1));
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).toISOString();
  return phrase;
}

function resolvePeriod(root: string, since: string, until?: string): StatusReport['period'] {
  const cut = /--max-age=(\d+)/.exec(git(root, ['rev-parse', `--since=${since}`]))?.[1];
  const cutTs = Number(cut);
  // git's date parser silently turns garbage into "now"; a cutoff within a minute of now needs a phrase that really means now.
  if (!cut || (Math.abs(Date.now() / 1000 - cutTs) < 60 && !/now|second|minute|hour|ago/i.test(since))) throw new Error(`cannot parse date "${since}"`);
  const base = git(root, ['rev-list', '-1', `--before=${since}`, 'HEAD']).trim();
  const end = until ? git(root, ['rev-list', '-1', `--before=${until}`, 'HEAD']).trim() : git(root, ['rev-parse', 'HEAD']).trim();
  if (!end) throw new Error(`no commit before --until "${until}"`);
  return {
    phrase: since,
    until,
    cutoffIso: new Date(cutTs * 1000).toISOString(),
    baseCommit: base || EMPTY_TREE,
    baseDate: base ? git(root, ['log', '-1', '--format=%cI', base]).trim() : null,
    allHistory: !base,
    endCommit: end,
  };
}

function readCommits(root: string, since: string, until?: string): StatusReport['commits'] {
  const args = ['log', `--since=${since}`, ...(until ? [`--until=${until}`] : []), '--format=%an%x1f%s'];
  const rows = git(root, args).split('\n').filter(Boolean).map((l) => l.split('\x1f') as [string, string]);
  const counts = new Map<string, number>();
  rows.forEach(([a]) => counts.set(a, (counts.get(a) ?? 0) + 1));
  return { count: rows.length, authors: [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count), subjects: rows.map((r) => r[1]) };
}

// ---------------------------------------------------------------- dependencies and risks

function readPkg(text: string | undefined): Record<string, Record<string, string>> {
  try {
    return text ? (JSON.parse(text) as Record<string, Record<string, string>>) : {};
  } catch {
    return {};
  }
}

export function diffDeps(before: Record<string, Record<string, string>>, after: Record<string, Record<string, string>>): DepChange[] {
  const out: DepChange[] = [];
  for (const section of ['dependencies', 'devDependencies']) {
    const b = before[section] ?? {};
    const a = after[section] ?? {};
    for (const name of new Set([...Object.keys(b), ...Object.keys(a)])) if (b[name] !== a[name]) out.push({ name, section, before: b[name], after: a[name] });
  }
  return out;
}

const MANIFESTS = new Set(['package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'npm-shrinkwrap.json']);
const isConfig = (p: string): boolean => /\.config\.[^/]+$/.test(p) || path.posix.basename(p) === 'tsconfig.json' || p.startsWith('core/config/');
const isSource = (p: string): boolean => /\.[cm]?[jt]sx?$/.test(p) && !p.endsWith('.d.ts') && !isTestPath(p);

function riskFlags(all: FileChange[], testsTouched: Set<string>): StatusReport['risks'] {
  const paths = all.map((f) => f.path);
  const untestedModules = [...new Set(all.filter((f) => f.status !== 'deleted' && isSource(f.path)).map((f) => moduleOf(f.path)))].filter((m) => !testsTouched.has(m));
  return [
    { rule: 'files under security/ touched (test files excluded)', files: paths.filter((p) => p.startsWith('security/') || (!isTestPath(p) && p.includes('/security/'))) },
    { rule: 'config changed (*.config.*, tsconfig.json, core/config/)', files: paths.filter(isConfig) },
    { rule: 'dependency manifest or lockfile changed', files: paths.filter((p) => MANIFESTS.has(path.posix.basename(p))) },
    { rule: 'source changed in a module where no changed test file imports any file of that module', files: untestedModules },
    { rule: 'files deleted', files: all.filter((f) => f.status === 'deleted').map((f) => f.path) },
  ];
}

// ---------------------------------------------------------------- tests / coverage map

const IMPORT_RE = /['"](\.{1,2}\/[^'"\n]+)['"]/g;
const stripExt = (p: string): string => p.replace(/\.(?:[cm]?[jt]sx?)$/, '').replace(/\/index$/, '');

interface TestIndex { files: number; itCalls: number; imports: Map<string, Set<string>> }

function indexTests(root: string): TestIndex {
  const files = listFiles(root, ['.ts']).filter((f) => f.startsWith('tests/') && f.endsWith('.test.ts'));
  const idx: TestIndex = { files: files.length, itCalls: 0, imports: new Map() };
  for (const f of files) {
    const text = fs.readFileSync(path.join(root, f), 'utf-8');
    idx.itCalls += text.match(/\bit\(/g)?.length ?? 0;
    const set = new Set<string>();
    for (const m of text.matchAll(IMPORT_RE)) set.add(stripExt(path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1]!))));
    idx.imports.set(f, set);
  }
  return idx;
}

const testsImporting = (idx: TestIndex, file: string): string[] => [...idx.imports].filter(([, s]) => s.has(stripExt(file))).map(([t]) => t).sort();

function modulesWithChangedTests(idx: TestIndex, all: FileChange[]): Set<string> {
  const changedTests = new Set(all.filter((f) => f.status !== 'deleted' && isTestPath(f.path)).map((f) => f.path));
  const mods = new Set<string>();
  for (const t of changedTests) for (const spec of idx.imports.get(t) ?? []) mods.add(moduleOf(spec));
  return mods;
}

async function runVitest(root: string, runner: CommandRunner): Promise<TestRun | { error: string }> {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eva-status-')), 'vitest.json');
  const r = await runner('npx', ['vitest', 'run', '--reporter=json', '--outputFile', out], { cwd: root, timeoutMs: 900_000 });
  try {
    const j = JSON.parse(fs.readFileSync(out, 'utf-8')) as Record<string, number>;
    return { total: j.numTotalTests!, passed: j.numPassedTests!, failed: j.numFailedTests!, skipped: (j.numPendingTests ?? 0) + (j.numTodoTests ?? 0) };
  } catch {
    return { error: `vitest produced no readable JSON (exit ${r.code})` };
  }
}

// ---------------------------------------------------------------- effect

function reviewDeltas(root: string, base: string, files: FileChange[]): StatusReport['effect']['review'] {
  const auditor = new CodeReviewAuditor({ workspaceRoot: root });
  const rows: ReviewDelta[] = [];
  for (const f of files.filter((x) => x.status !== 'deleted' && isSource(x.path))) {
    const old = gitOrUndefined(root, ['show', `${base}:${f.oldPath ?? f.path}`]);
    const after = auditor.auditCode(fs.readFileSync(path.join(root, f.path), 'utf-8'), path.basename(f.path)).score;
    rows.push({ file: f.path, before: old === undefined ? null : auditor.auditCode(old, path.basename(f.path)).score, after });
  }
  const both = rows.filter((r) => r.before !== null);
  const avg = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const avgBefore = avg(both.map((r) => r.before!));
  const avgAfter = avg(both.map((r) => r.after));
  return { rows, avgBefore, avgAfter, avgDelta: avgBefore === null || avgAfter === null ? null : avgAfter - avgBefore, newFiles: rows.length - both.length };
}

function locDelta(root: string, base: string, files: FileChange[]): StatusReport['effect']['loc'] {
  const src = files.filter((f) => isSource(f.path) || (f.oldPath !== undefined && isSource(f.oldPath)));
  let b = 0;
  let n = 0;
  for (const f of src) {
    const old = gitOrUndefined(root, ['show', `${base}:${f.oldPath ?? f.path}`]);
    b += old === undefined ? 0 : countLines(old);
    const abs = path.join(root, f.path);
    n += f.status !== 'deleted' && fs.existsSync(abs) ? countLines(fs.readFileSync(abs, 'utf-8')) : 0;
  }
  return { files: src.length, base: b, now: n, net: n - b };
}

/** One tsc run shared by the typecheck figure and the gate's typecheck check. */
function memoTsc(runner: CommandRunner): CommandRunner {
  const cache = new Map<string, ReturnType<CommandRunner>>();
  return (cmd, args, o) => {
    const key = [cmd, ...args].join(' ');
    if (key !== 'npx tsc --noEmit') return runner(cmd, args, o);
    if (!cache.has(key)) cache.set(key, runner(cmd, args, o));
    return cache.get(key)!;
  };
}

async function computeEffect(root: string, base: string, combined: FileChange[], runner: CommandRunner, runTests: boolean): Promise<StatusReport['effect']> {
  const r = memoTsc(runner);
  const tsc = await r('npx', ['tsc', '--noEmit'], { cwd: root, timeoutMs: 300_000 });
  const existing = combined.filter((f) => f.status !== 'deleted').map((f) => f.path);
  const gate = await runQualityGate(root, { runner: r, files: existing });
  let deadCode: StatusReport['effect']['deadCode'];
  try {
    const d = findDeadCode(root);
    deadCode = { findings: d.findings.length, deletableLoc: d.deletableLoc, note: 'current working tree (before vs after needs a checkout)' };
  } catch (e) {
    deadCode = { error: e instanceof Error ? e.message : String(e) };
  }
  return {
    typecheck: { passed: tsc.code === 0, errors: (tsc.stdout + tsc.stderr).match(/error TS\d+/g)?.length ?? 0, exit: tsc.code },
    gate: { passed: gate.passed, checks: gate.checks, note: `gate ran on the ${existing.length} changed file(s) that still exist; its "clean as you code" comparison is against HEAD` },
    review: reviewDeltas(root, base, combined),
    deadCode,
    loc: locDelta(root, base, combined),
    tests: runTests ? await runVitest(root, runner) : { skipped: 'not run (pass --tests)' },
  };
}

// ---------------------------------------------------------------- build

function summarize(r: Omit<StatusReport, 'summary'>): string[] {
  const t = r.totals;
  const e = r.effect;
  const s = [
    `${r.commits.count} commit(s) by ${r.commits.authors.length} author(s) since ${r.period.phrase} (cutoff ${r.period.cutoffIso}); base ${r.period.allHistory ? 'all history (empty tree)' : r.period.baseCommit.slice(0, 7)}`,
    `${t.combined.files} file(s) changed incl. uncommitted: +${t.combined.insertions} -${t.combined.deletions} (${t.byStatus.added} added, ${t.byStatus.modified} modified, ${t.byStatus.deleted} deleted, ${t.byStatus.renamed} renamed)`,
    `committed ${t.committed.files} file(s) +${t.committed.insertions} -${t.committed.deletions}; uncommitted ${t.uncommitted.files} file(s) +${t.uncommitted.insertions} -${t.uncommitted.deletions}`,
    `typecheck ${e.typecheck.passed ? 'PASS' : 'FAIL'} (${e.typecheck.errors} error(s)); quality gate ${e.gate.passed ? 'PASS' : 'FAIL'} (${e.gate.checks.filter((c) => c.passed).length}/${e.gate.checks.length} checks passed)`,
    `source LOC in changed files: ${e.loc.base} -> ${e.loc.now} (net ${signed(e.loc.net)}); review score avg ${e.review.avgDelta === null ? 'n/a (no file existed at base)' : `${e.review.avgBefore!.toFixed(1)} -> ${e.review.avgAfter!.toFixed(1)} (${signed(Number(e.review.avgDelta.toFixed(1)))})`}, ${e.review.newFiles} new file(s)`,
    `tests: ${'total' in e.tests ? `${e.tests.passed}/${e.tests.total} passed, ${e.tests.failed} failed` : 'skipped' in e.tests ? e.tests.skipped : e.tests.error}; ${r.verification.testFiles} test file(s), ${r.verification.itCalls} it( call(s) in repo`,
    `risk flags raised: ${r.risks.filter((x) => x.files.length > 0).length}/${r.risks.length}; ${r.verification.uncovered.length} changed source file(s) have no test importing them`,
  ];
  return s;
}

export const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));

export async function buildStatusReport(opts: StatusOptions): Promise<StatusReport> {
  const root = path.resolve(opts.repoRoot);
  const runner = opts.runner ?? defaultRunner;
  const since = resolveDatePhrase(opts.since);
  const until = opts.until ? resolveDatePhrase(opts.until) : undefined;
  const period = { ...resolvePeriod(root, since, until), phrase: opts.since, until: opts.until };
  const commits = readCommits(root, since, until);
  const committed = diffSet(root, [period.baseCommit, period.endCommit]);
  const live = !opts.until;
  const uncommitted = live ? [...diffSet(root, ['HEAD']), ...untrackedFiles(root)] : [];
  const touched = new Set(uncommitted.map((f) => f.path));
  const combined = live ? mergeCombined(diffSet(root, [period.baseCommit]), untrackedFiles(root), touched) : committed;
  const byStatus: Record<ChangeStatus, number> = { added: 0, modified: 0, deleted: 0, renamed: 0 };
  combined.forEach((f) => byStatus[f.status]++);
  const idx = indexTests(root);
  const sources = combined.filter((f) => f.status !== 'deleted' && isSource(f.path));
  const covering = sources.map((f) => ({ file: f.path, tests: testsImporting(idx, f.path) }));
  const pkgNow = live ? readPkg(fs.existsSync(path.join(root, 'package.json')) ? fs.readFileSync(path.join(root, 'package.json'), 'utf-8') : undefined) : readPkg(gitOrUndefined(root, ['show', `${period.endCommit}:package.json`]));
  const effect = await computeEffect(root, period.baseCommit, combined, runner, !!opts.runTests);
  const part: Omit<StatusReport, 'summary'> = {
    repoRoot: root,
    generatedAt: new Date().toISOString(),
    period,
    commits,
    committed,
    uncommitted,
    combined,
    totals: { committed: sumTotals(committed), uncommitted: sumTotals(uncommitted), combined: sumTotals(combined), byStatus },
    groups: groupBy(combined),
    dependencies: diffDeps(readPkg(gitOrUndefined(root, ['show', `${period.baseCommit}:package.json`])), pkgNow),
    risks: riskFlags(combined, modulesWithChangedTests(idx, combined)),
    effect,
    verification: {
      testFiles: idx.files,
      itCalls: idx.itCalls,
      guardFile: fs.existsSync(path.join(root, 'tests/setup/no-side-effects.ts')),
      gateChecks: effect.gate.checks.map((c) => `${c.name}${c.blocking ? '' : ' (informational)'}: ${c.passed ? (c.skipped ? 'skipped' : 'pass') : 'FAIL'} - ${c.details}`),
      auditVerify: 'eva logs verify (re-computes the audit log hash chain; exit 1 if broken)',
      covering,
      uncovered: covering.filter((c) => c.tests.length === 0).map((c) => c.file),
    },
  };
  return { ...part, summary: summarize(part) };
}

function mergeCombined(tracked: FileChange[], untracked: FileChange[], touched: Set<string>): FileChange[] {
  return [...tracked.map((f) => ({ ...f, uncommitted: touched.has(f.path) || undefined })), ...untracked];
}

// ---------------------------------------------------------------- render

const fileLine = (f: FileChange): string => {
  const tag = f.untracked ? ' [untracked, uncommitted]' : f.uncommitted ? ' [also uncommitted]' : '';
  const counts = f.insertions === null ? 'binary' : `+${f.insertions} -${f.deletions}`;
  return `${f.status.padEnd(8)} ${counts.padEnd(12)} ${f.oldPath ? `${f.oldPath} -> ` : ''}${f.path}${tag}`;
};

const depLine = (d: DepChange): string =>
  d.before === undefined ? `added ${d.name}@${d.after} (${d.section})` : d.after === undefined ? `removed ${d.name}@${d.before} (${d.section})` : `changed ${d.name} ${d.before} -> ${d.after} (${d.section})`;

function testsLine(t: StatusReport['effect']['tests']): string {
  if ('total' in t) return `total ${t.total}, passed ${t.passed}, failed ${t.failed}, skipped ${t.skipped}. Note: the repo's vitest setup blocks app launches and uses a temp EVA home; one voice test speaks aloud.`;
  return 'skipped' in t ? t.skipped : t.error;
}

function sections(r: StatusReport): Array<[string, string[]]> {
  const e = r.effect;
  const p = r.period;
  const rev = e.review;
  return [
    ['Summary', r.summary],
    ['Period', [
      `phrase "${p.phrase}"${p.until ? `, until "${p.until}"` : ''}; git cutoff ${p.cutoffIso}`,
      p.allHistory ? 'base: empty tree (all history)' : `base commit ${p.baseCommit.slice(0, 12)} dated ${p.baseDate}`,
      `end: ${p.endCommit.slice(0, 12)}${p.until ? '' : ' + working tree'}`,
    ]],
    [`Commits in period (${r.commits.count})`, [`authors: ${r.commits.authors.map((a) => `${a.name} (${a.count})`).join(', ') || 'none'}`, ...r.commits.subjects.map((s) => `  ${s}`)]],
    [`Committed changes, base..end (${r.totals.committed.files} files, +${r.totals.committed.insertions} -${r.totals.committed.deletions})`, r.committed.map(fileLine)],
    [`Uncommitted changes (${r.totals.uncommitted.files} files, +${r.totals.uncommitted.insertions} -${r.totals.uncommitted.deletions})`, r.uncommitted.length ? r.uncommitted.map(fileLine) : ['none']],
    [`Totals incl. uncommitted (${r.totals.combined.files} files, +${r.totals.combined.insertions} -${r.totals.combined.deletions}), by module`, r.groups.map((g) => `${g.module.padEnd(28)} ${String(g.files).padStart(4)} files  +${g.insertions} -${g.deletions}`)],
    ['Dependencies (package.json, base vs now)', r.dependencies.length ? r.dependencies.map(depLine) : ['no dependency changes']],
    ['Risk flags', r.risks.map((x) => `${x.files.length ? 'RAISED' : 'clear '} ${x.rule}${x.files.length ? `: ${x.files.join(', ')}` : ''}`)],
    ['Effect on the project', [
      `typecheck: ${e.typecheck.passed ? 'PASS' : 'FAIL'}, ${e.typecheck.errors} error(s), exit ${e.typecheck.exit}`,
      `quality gate: ${e.gate.passed ? 'PASS' : 'FAIL'} (${e.gate.note})`,
      ...e.gate.checks.map((c) => `  ${c.name}: ${c.passed ? (c.skipped ? 'skipped' : 'pass') : 'FAIL'} - ${c.details}`),
      `review score, ${rev.rows.length} changed source file(s): ${rev.avgDelta === null ? 'no baseline files' : `avg ${rev.avgBefore!.toFixed(1)} -> ${rev.avgAfter!.toFixed(1)} (${signed(Number(rev.avgDelta.toFixed(1)))}) over files that existed at base`}; ${rev.newFiles} new`,
      ...rev.rows.map((x) => `  ${x.file}: ${x.before === null ? 'new' : `${x.before} -> ${x.after} (${signed(x.after - x.before)})`}${x.before === null ? ` -> ${x.after}` : ''}`),
      'error' in e.deadCode ? `dead code: could not compute (${e.deadCode.error})` : `dead code (current): ${e.deadCode.findings} finding(s), ${e.deadCode.deletableLoc} deletable LOC; ${e.deadCode.note}`,
      `source LOC in ${e.loc.files} changed source file(s): base ${e.loc.base}, now ${e.loc.now}, net ${signed(e.loc.net)}`,
      `tests: ${testsLine(e.tests)}`,
    ]],
    ['How these changes are verified', [
      `vitest: ${r.verification.testFiles} test file(s), ${r.verification.itCalls} it( occurrence(s)`,
      'tsc --noEmit: strict typecheck of the whole project',
      ...r.verification.gateChecks.map((g) => `gate check ${g}`),
      `test guard tests/setup/no-side-effects.ts: ${r.verification.guardFile ? 'present (blocks app launches, isolates EVA home)' : 'not present'}`,
      `audit log chain: ${r.verification.auditVerify}`,
      `changed source files with no test importing them: ${r.verification.uncovered.length} of ${r.verification.covering.length}`,
      ...r.verification.covering.map((c) => `  ${c.file}: ${c.tests.length ? c.tests.join(', ') : 'no test imports this file'}`),
    ]],
  ];
}

export function renderStatusReport(r: StatusReport, format: 'terminal' | 'markdown'): string {
  const md = format === 'markdown';
  const out = [md ? '# EVA status report' : 'EVA STATUS REPORT', `repo ${r.repoRoot}, generated ${r.generatedAt}`, ''];
  for (const [title, lines] of sections(r)) {
    out.push(md ? `## ${title}` : `== ${title} ==`);
    if (md) out.push('```');
    out.push(...(title === 'Summary' ? lines.map((l) => `- ${l}`) : lines));
    if (md) out.push('```');
    out.push('');
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- CLI

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

export async function runStatusReportCli(args: string[], deps: { runner?: CommandRunner; repoRoot?: string } = {}): Promise<number> {
  try {
    const report = await buildStatusReport({ repoRoot: deps.repoRoot ?? process.cwd(), since: flag(args, '--since') ?? '7 days ago', until: flag(args, '--until'), runTests: args.includes('--tests'), runner: deps.runner });
    const outFile = flag(args, '--out');
    const text = args.includes('--json') ? JSON.stringify(report, null, 2) : renderStatusReport(report, outFile?.endsWith('.md') ? 'markdown' : 'terminal');
    if (outFile) fs.writeFileSync(outFile, text + '\n');
    console.log(text);
    return 0;
  } catch (e) {
    console.error(`status-report failed: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}
