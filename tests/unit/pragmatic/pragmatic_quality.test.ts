import { describe, it, expect, afterAll } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CodeReviewAuditor, scanSecrets } from '../../../core/pragmatic/CodeReviewAuditor.js';
import { YagniDecisionLadder, findReuseCandidates } from '../../../core/pragmatic/YagniDecisionLadder.js';
import { findDeadCode } from '../../../core/pragmatic/DeadCodeFinder.js';
import { findDuplicates } from '../../../core/pragmatic/DuplicateFinder.js';
import { runQualityGate, type CommandRunner } from '../../../core/pragmatic/QualityGate.js';

const dirs: string[] = [];
function fixture(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-pragmatic-'));
  dirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  return dir;
}
afterAll(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const TSCONFIG = JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true }, include: ['src'] });

describe('CodeReviewAuditor (AST)', () => {
  const bigFn = `export function route(x: number): string {\n${Array.from({ length: 12 }, (_, i) => `  if (x === ${i}) { return 'n${i}'; }`).join('\n')}\n  return 'none';\n}\n`;

  it('counts functions, methods and arrow functions and computes cyclomatic complexity', () => {
    const code = `export class A {\n  m(x: number) { return x > 1 && x < 5 ? 1 : 2; }\n}\nexport const f = (a: number) => a + 1;\nexport function g() { return 1; }\n${bigFn}`;
    const r = new CodeReviewAuditor().auditCode(code, 'a.ts');
    expect(r.metrics.functionCount).toBe(4);
    const route = r.metrics.functions.find((f) => f.name === 'route')!;
    expect(route.complexity).toBe(13);
    expect(r.metrics.functions.find((f) => f.name === 'm')!.complexity).toBe(3);
    expect(r.violations.some((v) => v.rule === 'FUNCTION_TOO_COMPLEX')).toBe(true);
  });

  it('scores below 100 with itemised deductions for a secret plus a complex function', () => {
    const code = `const awsKey = "AKIAZ7VRSQ2K4NDXHWPT";\nexport const k = awsKey;\n${bigFn}`;
    const r = new CodeReviewAuditor().auditCode(code, 'bad.ts');
    expect(r.score).toBeLessThan(100);
    expect(r.verdict).toBe('FAIL');
    expect(r.deductions.map((d) => d.rule)).toEqual(expect.arrayContaining(['NO_HARDCODED_SECRETS', 'FUNCTION_TOO_COMPLEX']));
    expect(100 - r.deductions.reduce((s, d) => s + d.points, 0)).toBe(r.score);
  });

  it('finds unused imports with the right line, plus any and console.log', () => {
    const code = `import { used } from './x.js';\nimport { unused } from './x.js';\nexport const a: any = used;\nconsole.log(a);\n`;
    const r = new CodeReviewAuditor().auditCode(code, 'u.ts');
    const unused = r.violations.find((v) => v.rule === 'NO_UNUSED_IMPORTS')!;
    expect(unused.line).toBe(2);
    expect(r.metrics.unusedImportCount).toBe(1);
    expect(r.metrics.anyCount).toBe(1);
    expect(r.metrics.consoleLogCount).toBe(1);
  });

  it('detects real secret formats but ignores obvious placeholders', () => {
    const real = ['const t = "ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8";', 'const s = "xoxb-' + '123456789012-abcdefghijklmnop";', 'const api_key = "q8Zr2LmN4vXw7TyP";', '-----BEGIN RSA PRIVATE KEY-----'];
    for (const line of real) expect(scanSecrets(line).length, line).toBe(1);
    const fake = ['const k = "AKIAIOSFODNN7EXAMPLE";', 'const api_key = "your-api-key-here";', 'const password = "xxxxxxxxxxxxxxxx";', 'const t = process.env.API_KEY;'];
    for (const line of fake) expect(scanSecrets(line).length, line).toBe(0);
  });
});

describe('YagniDecisionLadder rungs', () => {
  const empty = fixture({ 'package.json': JSON.stringify({ dependencies: { zod: '^3.0.0' } }) });
  const ladder = new YagniDecisionLadder({ mode: 'full', persist: false });

  it('picks step 4 (native <input type="date">) for a date picker', () => {
    const r = ladder.evaluate({ taskDescription: 'add a date picker to the settings form', workspaceRoot: empty });
    expect(r.step).toBe(4);
    expect(r.decision).toBe('PLATFORM');
    expect(r.suggestedApproach).toContain('<input type="date">');
    expect(Object.keys(r).filter((k) => /naive|avoided|basis|recommendedLoc/i.test(k))).toEqual([]);
    expect(r.locBudget).toBeGreaterThan(0);
  });

  it('picks step 3 (crypto.randomUUID) for uuid', () => {
    const r = ladder.evaluate({ taskDescription: 'generate a uuid for each session', workspaceRoot: empty });
    expect(r.step).toBe(3);
    expect(r.suggestedApproach).toContain('crypto.randomUUID()');
  });

  it('step 2 searches the target repo and returns file:line matches', () => {
    const root = fixture({ 'src/slug.ts': 'export function slugifyTitle(t: string): string {\n  return t;\n}\n' });
    const r = ladder.evaluate({ taskDescription: 'write a slugify title helper', workspaceRoot: root });
    expect(r.step).toBe(2);
    expect(r.matches?.[0]).toMatchObject({ name: 'slugifyTitle', file: 'src/slug.ts', line: 1 });
  });

  it('step 5 reads the target package.json', () => {
    const r = ladder.evaluate({ taskDescription: 'validate the incoming payload schema', workspaceRoot: empty });
    expect(r.step).toBe(5);
    expect(r.suggestedApproach).toContain('zod');
  });
});

describe('DeadCodeFinder', () => {
  const root = fixture({
    'tsconfig.json': TSCONFIG,
    'src/index.ts': "import { used } from './a.js';\nconsole.log(used());\n",
    'src/a.ts': "import { helper } from './b.js';\nimport { unusedThing } from './b.js';\n\nexport function used(): number {\n  return helper();\n}\nexport function orphan(): number {\n  return 42;\n}\n",
    'src/b.ts': 'export function helper(): number {\n  return 1;\n}\nexport function unusedThing(): number {\n  return 2;\n}\n',
  });

  it('reports the unused import with its line and the never-imported export with its span', () => {
    const r = findDeadCode(root);
    const imp = r.findings.find((f) => f.kind === 'import')!;
    expect(imp).toMatchObject({ file: 'src/a.ts', line: 2, endLine: 2, loc: 1 });
    const orphan = r.findings.find((f) => f.kind === 'export' && f.name === 'orphan')!;
    expect(orphan).toMatchObject({ file: 'src/a.ts', line: 7, endLine: 9, loc: 3 });
    expect(r.findings.some((f) => f.name === 'used' || f.name === 'helper')).toBe(false);
    expect(r.deletableLoc).toBe(4);
    expect(r.byKind.import.count).toBe(1);
  });
});

describe('Duplicate detection', () => {
  const block = ['const total = items.reduce((s, i) => s + i.price, 0);', 'const tax = total * 0.2;', 'const fee = total > 100 ? 0 : 5;', 'const grand = total + tax + fee;', 'log(grand);', 'return grand;'].map((l) => `  ${l}`).join('\n');
  it('finds a 6+ line block repeated across files, ignoring whitespace and comments', () => {
    const root = fixture({
      'a.ts': `export function a(items: Item[]) {\n${block}\n}\n`,
      'b.ts': `export function b(items: Item[]) {\n  // different comment\n${block.replace(/^ {2}/gm, '\t')}\n\n}\n`,
    });
    const r = findDuplicates(root);
    expect(r.blocks).toHaveLength(1);
    expect(r.blocks[0]!.lines).toBe(7); // 6 body lines + the closing brace
    expect(r.blocks[0]!.occurrences.map((o) => o.file).sort()).toEqual(['a.ts', 'b.ts']);
    expect(r.duplicatedLoc).toBe(7);
  });
});

describe('QualityGate', () => {
  const clean = { 'tsconfig.json': TSCONFIG, 'package.json': '{"name":"x"}', 'src/a.ts': 'export const a = (n: number): number => n + 1;\n' };
  it('fails when the typecheck fails (fake runner)', async () => {
    const calls: string[] = [];
    const runner: CommandRunner = async (cmd, args) => {
      calls.push(`${cmd} ${args.join(' ')}`);
      return { code: 2, stdout: "src/a.ts(1,1): error TS2322: Type 'string' is not assignable to type 'number'.", stderr: '' };
    };
    const r = await runQualityGate(fixture(clean), { runner });
    expect(r.passed).toBe(false);
    const tc = r.checks.find((c) => c.name === 'typecheck')!;
    expect(tc.passed).toBe(false);
    expect(tc.details).toContain('1 type error');
    expect(calls).toEqual(['npx tsc --noEmit']);
  });

  it('passes a clean project, skips missing tests script, and fails on a committed secret', async () => {
    const runner: CommandRunner = async () => ({ code: 0, stdout: '', stderr: '' });
    const ok = await runQualityGate(fixture(clean), { runner, runTests: true });
    expect(ok.passed).toBe(true);
    expect(ok.checks.find((c) => c.name === 'tests')?.skipped).toBe(true);
    const bad = await runQualityGate(fixture({ ...clean, 'src/k.ts': 'export const k = "AKIAZ7VRSQ2K4NDXHWPT";\n' }), { runner });
    expect(bad.passed).toBe(false);
    expect(bad.checks.find((c) => c.name === 'secret-scan')!.passed).toBe(false);
  });
});

describe('YAGNI reuse search ignores generic words', () => {
  it('a helper named taskMd is not offered as reuse for a priority queue for task execution', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-yagni-generic-'));
    fs.writeFileSync(path.join(dir, 'render.ts'), 'export function taskMd(t: string) { return `## ${t}`; }\n');
    fs.writeFileSync(path.join(dir, 'logger.ts'), 'export class Logger { log(m: string) { return m; } }\n');
    expect(findReuseCandidates('Implement custom priority queue for task execution', dir)).toEqual([]);
    expect(findReuseCandidates('add a custom logging utility', dir).map((m) => m.name)).toContain('Logger');
  });
});

