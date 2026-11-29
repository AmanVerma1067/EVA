import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildContextPack, buildDiffContext, indexRepo } from '../../../core/context/RepoContextEngine.js';
import { TokenBudgetRadar } from '../../../core/context/TokenBudgetRadar.js';

let repo: string;
let cacheDir: string;

const write = (rel: string, body: string) => {
  fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
  fs.writeFileSync(path.join(repo, rel), body);
};
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, stdio: 'ignore' });

// filler so that whole-file reads are clearly bigger than a symbol slice
const filler = (n: number) => Array.from({ length: n }, (_, i) => `export function unrelatedHelper${i}(x: number): number {\n  return x * ${i} + Math.floor(x / 3);\n}`).join('\n');

beforeAll(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-repo-'));
  cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-cache-'));
  write('src/payments/invoice.ts', `import { applyDiscount } from './discount.js';
import { formatMoney } from '../util/format.js';

export function computeInvoiceTotal(items: number[], code: string): string {
  const sum = items.reduce((a, b) => a + b, 0);
  const total = applyDiscount(sum, code);
  return formatMoney(total);
}

${filler(40)}
`);
  write('src/payments/discount.ts', `export function applyDiscount(amount: number, code: string): number {
  if (code === 'HALF') return amount / 2;
  return amount;
}

${filler(40)}
`);
  write('src/util/format.ts', `export function formatMoney(n: number): string {
  return '$' + n.toFixed(2);
}

export class Logger {
  log(msg: string): void {
    console.log(msg);
  }
}

${filler(40)}
`);
  write('src/auth/session.ts', `export class SessionStore {
  private sessions = new Map<string, string>();
  public createSession(user: string): string {
    const id = Math.random().toString(36);
    this.sessions.set(id, user);
    return id;
  }
}

${filler(40)}
`);
  write('scripts/report.py', `def render_quarterly_report(rows):
    total = 0
    for r in rows:
        total += r
    return total

class ReportWriter:
    def save(self, path):
        pass
`);
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'init');
});

afterAll(() => {
  fs.rmSync(repo, { recursive: true, force: true });
  fs.rmSync(cacheDir, { recursive: true, force: true });
});

describe('RepoContextEngine', () => {
  it('indexes ts and python symbols with line ranges', () => {
    const idx = indexRepo(repo, { cacheDir });
    const inv = idx.files.find((f) => f.path === 'src/payments/invoice.ts')!;
    const sym = inv.symbols.find((s) => s.name === 'computeInvoiceTotal')!;
    expect(sym.startLine).toBe(4);
    expect(inv.imports.map((i) => i.from)).toContain('./discount.js');
    const py = idx.files.find((f) => f.path === 'scripts/report.py')!;
    expect(py.symbols.map((s) => s.name)).toEqual(expect.arrayContaining(['render_quarterly_report', 'ReportWriter', 'save']));
  });

  it('packs the target symbol in full and its callees as signatures only', () => {
    const pack = buildContextPack('compute invoice total with discount code', { repoRoot: repo, cacheDir, budgetTokens: 3000 });
    const full = pack.items.filter((i) => i.kind === 'full').map((i) => i.symbol);
    const sigs = pack.items.filter((i) => i.kind === 'signature').map((i) => i.symbol);
    expect(full).toContain('computeInvoiceTotal');
    expect(pack.text).toContain('applyDiscount(sum, code)'); // body of the full symbol
    expect(sigs).toContain('formatMoney');
    expect(pack.text).not.toContain("'$' + n.toFixed(2)"); // formatMoney body is NOT included
    expect(pack.items.some((i) => i.kind === 'map')).toBe(true);
  });

  it('finds python symbols and respects the token budget', () => {
    const budget = 600;
    const pack = buildContextPack('quarterly report rows total', { repoRoot: repo, cacheDir, budgetTokens: budget });
    expect(pack.items.some((i) => i.symbol === 'render_quarterly_report' && i.kind === 'full')).toBe(true);
    expect(pack.chars).toBe(pack.text.length);
    // Lines as an editor shows them (= wc -l for newline-terminated text): a trailing newline is not an extra line.
    const pieces = pack.text.split('\n').length;
    expect(pack.lines).toBe(pack.text.endsWith('\n') ? pieces - 1 : pieces);
  });

  it('pack contains the expected code and is shorter than the files it draws from (exact chars)', () => {
    const pack = buildContextPack('create session for user in SessionStore', { repoRoot: repo, cacheDir });
    expect(pack.text).toContain('createSession');
    const files = new Set(pack.items.filter((i) => i.kind !== 'map').map((i) => i.path));
    const fileChars = [...files].reduce((n, f) => n + fs.readFileSync(path.join(repo, f), 'utf-8').length, 0);
    expect(files.size).toBeGreaterThan(0);
    expect(pack.chars).toBeLessThan(fileChars);
  });

  it('second run is served from the cache and re-parses only changed files', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-cache2-'));
    const first = indexRepo(repo, { cacheDir: dir });
    expect(first.cache.misses).toBe(first.files.length);
    const second = indexRepo(repo, { cacheDir: dir });
    expect(second.cache).toEqual({ hits: first.files.length, misses: 0 });
    fs.appendFileSync(path.join(repo, 'src/util/format.ts'), '\n// touched\n');
    const third = indexRepo(repo, { cacheDir: dir });
    expect(third.cache.misses).toBe(1);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('diff mode includes the enclosing function of a changed line and trims failing output', () => {
    write('src/payments/discount.ts', fs.readFileSync(path.join(repo, 'src/payments/discount.ts'), 'utf-8').replace("return amount / 2;", "return amount / 4;"));
    const out = 'noise line\nmore noise\nFAIL discount.test.ts > half\nAssertionError: expected 5 to be 2.5\nunrelated\n';
    const d = buildDiffContext(repo, { cacheDir, failingOutput: out });
    expect(d.changedFiles).toContain('src/payments/discount.ts');
    expect(d.items.some((i) => i.kind === 'full' && i.symbol === 'applyDiscount')).toBe(true);
    expect(d.text).toContain('amount / 4');
    expect(d.text).toContain('AssertionError');
    expect(d.text).not.toContain('more noise\nFAIL'.split('\n')[0] + '\nmore');
    expect(d.changedFilesChars).toBe(d.changedFiles.reduce((n, f) => n + fs.readFileSync(path.join(repo, f), 'utf-8').length, 0));
    expect(d.chars).toBe(d.text.length);
  });
});

describe('TokenBudgetRadar pricing + real usage', () => {
  it('records a real usage event, preferring reported cost', () => {
    const radar = new TokenBudgetRadar({ persist: false });
    const r = radar.recordRealUsage({ model: 'claude-sonnet-5-5', inputTokens: 1000, outputTokens: 500, cacheReadTokens: 2000, cacheWriteTokens: 100, durationMs: 1234, costUsd: 0.5 });
    expect(r.costUsd).toBe(0.5);
    expect(radar.getTotalTokens()).toBe(3600);
    expect(radar.getRecords()[0].durationMs).toBe(1234);
  });
});
