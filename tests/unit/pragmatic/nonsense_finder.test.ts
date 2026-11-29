import { describe, it, expect, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { findNonsense, type NonsenseFinding } from '../../../core/pragmatic/NonsenseFinder.js';
import { looksLikeCode } from '../../../core/pragmatic/NonsenseComments.js';
import { runNonsenseCli } from '../../../core/pragmatic/NonsenseCli.js';
import { runQualityGate, type CommandRunner } from '../../../core/pragmatic/QualityGate.js';

const dirs: string[] = [];
function fixture(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-nonsense-'));
  dirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  return dir;
}
afterAll(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const git = (dir: string, ...args: string[]): void => void execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, stdio: 'ignore' });
const of = (fs_: NonsenseFinding[], kind: string): NonsenseFinding[] => fs_.filter((f) => f.kind === kind);

const COMMENTS = `// increment the counter
// TODO: handle errors
// see https://example.com/docs
// returns the value
export const a = 1;

// const x = foo(1);
export const b = 2;
// if (a) { b(); }
export const c = 3;

// function old(n: number) {
//   const m = n * 2;
//   return m;
// }
export const d = 4;
// var foo = 1
// Note: this is fine
// A real explanation (see above) spanning lines.
export const e = 5; // trailing prose
/* helper(1, 2); */
/** const doc = JSDoc(); */
export const f = 6;
`;

const MISC = `export function f(a: number): number {
  return a;
  console.log('after');
}
export function g(): void {
  debugger;
  if (true) { g(); }
  if (false) { g(); }
  while (false) { g(); }
  const x = g() && false;
  const y = g() || true;
  return void (x ?? y);
}
export function empty() {}
export function lit() { return true; }
export function nul() { return null; }
export function num() { return 42; }
export function arr() { return []; }
export function ni(): never { throw new Error('not implemented'); }
export function todoThrow(): never { throw new Error('TODO'); }
export function real(n: number) { return n + 1; }
export abstract class Abs { abstract m(): void; }
export interface I { m(): void }
export class K { constructor(private x: number) {} m() { return false; } doc() { /* intentionally empty */ } }
export const cb = [1].map(() => true);
export const p = Promise.resolve().catch(() => {});
export const hostLike = { readFile: () => undefined };
// FIXME broken
/* HACK: workaround */
export function longHtml() { return \`<html>\n<body>hello</body>\n</html>\`; }
`;

const FILES = {
  'package.json': '{"name":"fx"}',
  'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true }, include: ['src'] }),
  'src/comments.ts': COMMENTS,
  'src/misc.ts': MISC,
  'src/misc.test.ts': 'export function t() {}\n',
  'src/cli.ts': "console.log('hi');\n",
  'src/FooCli.ts': "console.debug('hi');\n",
  'scripts/run.ts': "console.log('hi');\n",
  'src/lib.ts': "export const v = 1;\nconsole.log('debug leftover');\nconsole.error('fine');\n",
};

describe('findNonsense', () => {
  const root = fixture(FILES);
  const r = findNonsense(root);
  const where = (f: NonsenseFinding): string => `${f.file}:${f.line}`;

  it('flags commented-out code exactly and ignores English comments', () => {
    const cc = of(r.findings, 'commented-code').filter((f) => f.file === 'src/comments.ts');
    expect(cc.map((f) => [f.line, f.endLine, f.loc])).toEqual([
      [7, 7, 1],
      [9, 9, 1],
      [12, 15, 4],
      [21, 21, 1],
    ]);
    expect(r.byKind['commented-code'].loc).toBe(7);
    expect(cc.every((f) => f.rule === 'comment-parses-as-code')).toBe(true);
  });

  it('looksLikeCode accepts code and rejects prose', () => {
    for (const t of ['const x = foo(1);', 'if (a) { b(); }', 'x = 1', 'import a from "b";']) expect(looksLikeCode(t), t).toBe(true);
    for (const t of ['increment the counter', 'TODO: handle errors', 'see https://example.com', 'returns the value', 'foo', 'Note: x', 'a.b', 'new thing', 'let x']) expect(looksLikeCode(t), t).toBe(false);
  });

  it('counts markers by kind with file:line', () => {
    const todos = of(r.findings, 'todo').map((f) => `${where(f)} ${f.rule}`);
    expect(todos).toEqual(expect.arrayContaining(['src/comments.ts:2 TODO', 'src/misc.ts:28 FIXME', 'src/misc.ts:29 HACK']));
    expect(r.markers).toEqual({ TODO: 1, FIXME: 1, HACK: 1, XXX: 0 });
  });

  it('finds unreachable code (TS7027), debugger and constant conditions', () => {
    expect(of(r.findings, 'unreachable').map((f) => [where(f), f.rule, f.loc])).toEqual([['src/misc.ts:3', 'TS7027', 1], ['src/misc.ts:8', 'TS7027', 0], ['src/misc.ts:9', 'TS7027', 0]]); // 8 and 9: bodies of if(false)/while(false)
    expect(of(r.findings, 'debugger').map(where)).toEqual(['src/misc.ts:6']);
    expect(of(r.findings, 'constant-condition').map((f) => [f.line, f.rule])).toEqual([
      [7, 'if-literal-condition'],
      [8, 'if-literal-condition'],
      [9, 'while-false'],
      [10, 'and-false-operand'],
      [11, 'or-true-operand'],
    ]);
  });

  it('finds stubs but not tests, abstract members, real code, commented bodies, long constants', () => {
    const stubs = of(r.findings, 'stub').map((f) => `${f.line}:${f.rule}`);
    expect(stubs).toEqual([
      '14:stub-empty-body',
      '15:stub-return-literal',
      '16:stub-return-literal',
      '17:stub-return-literal',
      '18:stub-return-literal',
      '19:stub-throw-not-implemented',
      '20:stub-throw-not-implemented',
      '24:stub-return-literal', // K.m
    ]);
    expect(of(r.findings, 'stub').find((f) => f.line === 14)!.loc).toBe(1);
    expect(r.findings.some((f) => f.file === 'src/misc.test.ts')).toBe(false);
  });

  it('keeps inline callbacks and object-literal members out of the stub list', () => {
    expect(of(r.findings, 'inline-noop').map((f) => f.line)).toEqual([25, 26, 27]);
  });

  it('reports console.log/debug only outside CLI paths', () => {
    expect(of(r.findings, 'console').map((f) => [where(f), f.loc]).filter(([w]) => !String(w).startsWith('src/misc.ts'))).toEqual([['src/lib.ts:2', 1]]);
  });

  it('includes tests on request and restricts to onlyFiles', () => {
    expect(of(findNonsense(root, { includeTests: true }).findings, 'stub').some((f) => f.file === 'src/misc.test.ts')).toBe(true);
    expect(new Set(findNonsense(root, { onlyFiles: ['src/lib.ts'] }).findings.map((f) => f.file))).toEqual(new Set(['src/lib.ts']));
  });

  it('CLI always exits 0 and prints the summary', () => {
    const lines: string[] = [];
    const spy = (m: unknown): void => void lines.push(String(m));
    const orig = console.log;
    console.log = spy;
    try {
      expect(runNonsenseCli(['--kind', 'debugger'], root)).toBe(0);
      expect(runNonsenseCli(['--kind', 'bogus'], root)).toBe(0);
    } finally {
      console.log = orig;
    }
    expect(lines.join('\n')).toMatch(/src\/misc\.ts:6 {2}debugger \[debugger-statement\]/);
    expect(lines.join('\n')).toMatch(/unknown --kind/);
  });
});

describe('quality gate nonsense check', () => {
  const runner: CommandRunner = async () => ({ code: 0, stdout: '', stderr: '' });
  const gateCheck = async (root: string) => (await runQualityGate(root, { runner })).checks.find((c) => c.name === 'nonsense')!;

  function repo(): string {
    const root = fixture({ 'src/a.ts': "export const a = 1;\n// const old = remove(1);\nexport const z = 2;\n", 'src/b.ts': 'export const b = 1;\n' });
    git(root, 'init', '-q');
    git(root, 'add', '.');
    git(root, 'commit', '-q', '-m', 'init');
    return root;
  }

  it('does not block on commented-out code that already exists at HEAD', async () => {
    const root = repo();
    fs.appendFileSync(path.join(root, 'src/a.ts'), 'export const y = 3;\n'); // changed, but adds nothing
    const c = await gateCheck(root);
    expect(c.passed).toBe(true);
    expect(c.details).toContain('none introduced');
  });

  it('blocks commented-out code, debugger and unreachable code added in a changed file', async () => {
    const root = repo();
    fs.appendFileSync(path.join(root, 'src/b.ts'), '// const x = foo(1);\nexport function f() {\n  return 1;\n  debugger;\n}\n');
    const c = await gateCheck(root);
    expect(c.passed).toBe(false);
    expect(c.blocking).toBe(true);
    expect(c.details).toMatch(/src\/b\.ts:2 commented-code/);
    expect(c.details).toMatch(/src\/b\.ts:\d+ debugger/);
    expect(c.details).toMatch(/src\/b\.ts:\d+ unreachable/);
  });

  it('treats stubs and TODOs as informational only', async () => {
    const root = repo();
    fs.appendFileSync(path.join(root, 'src/b.ts'), '// TODO: later\nexport function s() {}\n');
    const c = await gateCheck(root);
    expect(c.passed).toBe(true);
    expect(c.details).toMatch(/todo 1, stubs 1/);
  });
});

describe('commented-out code mixed with prose comments (orchestrator review fixes)', () => {
  const probe = (src: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-nonsense-mixed-'));
    fs.writeFileSync(path.join(dir, 'a.ts'), src);
    return findNonsense(dir).findings.filter((f) => f.kind === 'commented-code');
  };
  it('finds code followed by a prose TODO in the same comment run', () => {
    const f = probe('export function t(xs: number[]) {\n  // const old = xs.reduce((a, b) => a + b, 0);\n  // console.log(old);\n  // TODO: handle negative numbers\n  return xs.length;\n}\n');
    expect(f.map((x) => [x.line, x.endLine, x.loc])).toEqual([[2, 3, 2]]);
  });
  it('finds only the code between prose lines', () => {
    const f = probe('export const v = 1;\n// the old way was slower\n// const v2 = compute(v);\n// kept for reference only\n');
    expect(f.map((x) => [x.line, x.endLine])).toEqual([[3, 3]]);
  });
  it('a folder outside the current repo is analyzed as its own root', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-nonsense-folder-'));
    fs.writeFileSync(path.join(dir, 'b.ts'), 'export function f() {\n  return 1;\n  f();\n}\n');
    const logs: string[] = [];
    const orig = console.log;
    console.log = (m: string) => logs.push(String(m));
    try {
      runNonsenseCli([dir], process.cwd());
    } finally {
      console.log = orig;
    }
    expect(logs.join('\n')).toMatch(/1 file\(s\)/);
    expect(logs.join('\n')).toMatch(/unreachable/);
  });
});

