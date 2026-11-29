import { describe, it, expect, afterAll } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildReport, rerenderDemo, countLines, LiveAbort, measurePackTokens, renderHtml, renderMarkdown, renderTerminal, type BaselineFile, type ClaudeRunner, type DemoTask } from '../../../core/evaluation/DemoComparison.js';
import { pairedComparison } from '../../../core/evaluation/Stats.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-demo-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
fs.mkdirSync(path.join(dir, 'src'));
fs.writeFileSync(path.join(dir, 'src/auth.ts'), 'export function verifyToken(token: string): boolean {\n  return token.length > 8;\n}\n');
fs.writeFileSync(path.join(dir, 'src/audit.ts'), 'import { verifyToken } from "./auth.js";\nexport function auditChain(entries: string[]): boolean {\n  return entries.every((e) => verifyToken(e));\n}\n');
fs.writeFileSync(path.join(dir, 'src/other.ts'), Array.from({ length: 40 }, (_, i) => `export const value${i} = ${i};`).join('\n') + '\n');
execFileSync('git', ['init', '-q'], { cwd: dir });

const tasks: DemoTask[] = [
  { id: 't1', title: 'Explain verifyToken', kind: 'explain', prompt: 'Explain how verifyToken validates a token in auth' },
  { id: 't2', title: 'Add date picker', kind: 'feature', prompt: 'Add a date picker to the settings form' },
];

interface Spec { inputTotal: number; output: number; first: number; ms?: number; cost?: number }
/** A stream-json run: two assistant turns (first-turn input `first`), result usage input = inputTotal. */
function stream(s: Spec, answer = 'the answer'): string {
  const u = (i: number, o: number) => ({ input_tokens: i, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: o });
  return [
    { type: 'system', subtype: 'init', model: 'claude-sonnet-5-5', claude_code_version: '2.1.329', tools: ['Read'], mcp_servers: [], plugins: [] },
    { type: 'assistant', message: { id: 'a', content: [{ type: 'tool_use', id: 'tu', name: 'Read', input: {} }], usage: u(s.first, 5) } },
    { type: 'assistant', message: { id: 'b', content: [{ type: 'text', text: answer }], usage: u(s.inputTotal - s.first, s.output) } },
    { type: 'result', subtype: 'success', is_error: false, result: answer, num_turns: 2, duration_ms: s.ms ?? 8000, total_cost_usd: s.cost ?? 0.08, usage: u(s.inputTotal, s.output), modelUsage: {} },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n';
}

const WO = [{ inputTotal: 4000, output: 100, first: 1000, ms: 8000, cost: 0.08 }, { inputTotal: 4400, output: 120, first: 1000, ms: 9000, cost: 0.09 }, { inputTotal: 3600, output: 80, first: 1000, ms: 7000, cost: 0.07 }];
const WI = [{ inputTotal: 1000, output: 50, first: 1800, ms: 2000, cost: 0.02 }, { inputTotal: 1100, output: 60, first: 1850, ms: 2200, cost: 0.022 }, { inputTotal: 900, output: 40, first: 1900, ms: 1800, cost: 0.018 }];
// first-turn input for WITH is bigger than inputTotal in these specs; keep inputTotal >= first.
for (const w of WI) w.inputTotal = Math.max(w.inputTotal, w.first + 100);

/** Fake claude: prompts carrying the EVA pack header are WITH. Records the side and the args of every call. */
function fake(calls: string[], answers = { without: 'plain answer', with: 'eva answer' }): ClaudeRunner {
  const seen = { with: 0, without: 0 };
  return async (args) => {
    const side = args[1].includes('# EVA context pack') ? 'with' : 'without';
    calls.push(side);
    const spec = (side === 'with' ? WI : WO)[seen[side]++ % 3];
    return { stdout: stream(spec, answers[side]), stderr: '', code: 0 };
  };
}

describe('DemoComparison', () => {
  it('offline report has exact counts, no live data and no savings number', async () => {
    const r = await buildReport({ repoRoot: dir, tasks });
    expect(r.machines).toBe('offline-only');
    expect(r.overall).toBeUndefined();
    const files = ['auth', 'audit', 'other'].map((f) => fs.readFileSync(path.join(dir, `src/${f}.ts`), 'utf-8'));
    expect(r.repoSource).toEqual({ chars: files.reduce((n, f) => n + f.length, 0), lines: files.reduce((n, f) => n + countLines(f), 0), files: 3 });
    expect(r.tasks[0].pack.chars).toBeGreaterThan(0);
    expect(r.tasks[1].yagni?.step).toBeTruthy();
    expect(Object.keys(r.tasks[1].yagni!).filter((k) => /naive|avoided|basis|recommendedLoc/i.test(k))).toEqual([]);
    const head = r.headlines.find((h) => h.label === 'Measured comparison')!;
    expect(head.value).toContain('No measured comparison yet: run `eva demo --live`');
    expect(head.value + head.note).not.toMatch(/%/);
    expect(r.headlines.some((h) => /savings/.test(h.label))).toBe(false);
  });

  it('n=3 runs: CIs equal Stats.ts on the same numbers, order alternates, pack tokens exact', async () => {
    const calls: string[] = [];
    const r = await buildReport({ repoRoot: dir, tasks: [tasks[0]], live: true, runs: 3, runner: fake(calls) });
    expect(calls).toEqual(['without', 'with', 'with', 'without', 'without', 'with']);
    expect(r.tasks[0].pairs.map((p) => p.order)).toEqual(['without-first', 'with-first', 'without-first']);
    const exp = pairedComparison(WO.map((w) => w.inputTotal + w.output), WI.map((w) => w.inputTotal + w.output));
    const got = r.tasks[0].stats.find((s) => s.metric === 'tokensTotal')!;
    expect(got.n).toBe(3);
    expect(got.cmp).toEqual(exp);
    expect(got.cmp!.relativeSavingsPct.ci95).toBeDefined();
    expect(r.overall!.stats.find((s) => s.metric === 'tokensTotal')!.cmp).toEqual(exp);
    expect(r.tasks[0].pairs.map((p) => p.packTokensExact)).toEqual([800, 850, 900]);
    expect(r.tasks[0].packTokens).toMatchObject({ n: 3, mean: 850, min: 800, max: 900 });
    const t = renderTerminal(r);
    expect(t).toContain('95% CI');
    expect(t).toContain('850 tokens (range 800 to 900, n=3)');
  });

  it('n=1 shows the value with no confidence interval', async () => {
    const r = await buildReport({ repoRoot: dir, tasks: [tasks[0]], live: true, runs: 1, runner: fake([]) });
    const s = r.tasks[0].stats[0];
    expect(s.cmp!.relativeSavingsPct.ci95).toBeUndefined();
    expect(renderTerminal(r)).toContain('n=1: no confidence interval');
    expect(renderMarkdown(r)).not.toMatch(/n=1.*95% CI \d/);
  });

  it('writes the exact raw streams as evidence and references them', async () => {
    const out = fs.mkdtempSync(path.join(dir, 'out-'));
    const r = await buildReport({ repoRoot: dir, tasks: [tasks[0]], live: true, runs: 2, runner: fake([]), outDir: out });
    const p = r.tasks[0].pairs[1];
    expect(p.with.rawFile).toBe('raw/t1.run2.with.jsonl');
    expect(p.without.rawFile).toBe('raw/t1.run2.without.jsonl');
    expect(fs.readFileSync(path.join(out, p.with.rawFile!), 'utf-8')).toBe(stream(WI[1], 'eva answer'));
    expect(fs.existsSync(path.join(out, 'raw/t1.run1.without.jsonl'))).toBe(true);
    expect(renderHtml(r)).toContain('href="raw/t1.run1.with.jsonl"');
  });

  it('an auth error on the first run stops immediately', async () => {
    const calls: string[] = [];
    const runner: ClaudeRunner = async () => {
      calls.push('x');
      return { stdout: JSON.stringify({ type: 'result', is_error: true, result: 'Failed to authenticate: OAuth session expired', usage: { input_tokens: 0 }, modelUsage: {} }) + '\n', stderr: '', code: 1 };
    };
    await expect(buildReport({ repoRoot: dir, tasks, live: true, runs: 3, runner })).rejects.toThrow(/\/login/);
    await expect(buildReport({ repoRoot: dir, tasks, live: true, runs: 3, runner })).rejects.toBeInstanceOf(LiveAbort);
    expect(calls.length).toBe(2); // one call per attempt, never the remaining runs
  });

  it('two-machine mode parses raw baseline streams and runs only WITH locally', async () => {
    const base: BaselineFile = {
      timestamp: '2026-01-01T00:00:00Z', model: 'm', runs: 2, flags: ['--different'],
      machine: { hostHash: 'deadbeef', os: 'x', cpu: 'y', node: 'v22', claude: '2.1' },
      results: { t1: [{ run: 1, stdout: stream(WO[0], 'b1'), exitCode: 0 }, { run: 2, stdout: stream(WO[1], 'b2'), exitCode: 0 }] },
    };
    const calls: string[] = [];
    const out = fs.mkdtempSync(path.join(dir, 'out-'));
    const r = await buildReport({ repoRoot: dir, tasks: [tasks[0]], live: true, baseline: base, runner: fake(calls), outDir: out });
    expect(calls).toEqual(['with', 'with']);
    expect(r.machines).toBe('two-machines');
    expect(r.runs).toBe(2);
    expect(r.tasks[0].pairs.map((p) => p.order)).toEqual(['separate-machines', 'separate-machines']);
    expect(r.tasks[0].pairs[0].without.parsed.tokensTotal).toBe(4100);
    expect(r.tasks[0].pairs[0].packTokensExact).toBe(800);
    expect(fs.readFileSync(path.join(out, 'raw/t1.run2.without.jsonl'), 'utf-8')).toBe(base.results.t1[1].stdout);
    expect(r.warnings.join(' ')).toMatch(/time is NOT comparable/);
    expect(r.warnings.join(' ')).toMatch(/flags differ/);
    await expect(buildReport({ repoRoot: dir, tasks, baseline: base })).rejects.toThrow(/--baseline needs --live/);
  });

  it('reports no estimates and no naive baseline in any format; html is self-contained with side-by-side answers', async () => {
    const r = await buildReport({ repoRoot: dir, tasks, live: true, runs: 2, runner: fake([]), repoLevel: true });
    const html = renderHtml(r);
    for (const text of [renderTerminal(r), renderMarkdown(r), html, JSON.stringify(r.headlines)]) {
      expect(text).not.toContain('ESTIMATED');
      expect(text).not.toMatch(/naive/i);
      expect(text).not.toMatch(/YAGNI LOC|LOC avoided/i);
    }
    expect(html).not.toMatch(/(src|href)\s*=\s*["']?https?:/i);
    expect(html).not.toContain('<link');
    expect(html).toContain('id="methods"');
    expect(html).toContain('<details>');
    expect(html).toContain('plain answer');
    expect(html).toContain('eva answer');
    expect(html).toContain('NOT scored automatically');
    expect(html).toContain('inputTotal = usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens');
    expect(renderMarkdown(r)).toContain('Quality gate');
    expect(r.headlines.find((h) => h.label.startsWith('Total tokens'))?.tag).toBe('MEASURED');
  }, 60_000);

  it('measurePackTokens uses two no-tools calls and subtracts first-turn input', async () => {
    const argsSeen: string[][] = [];
    const runner: ClaudeRunner = async (args) => {
      argsSeen.push(args);
      const withPack = args[1].includes('# EVA context pack');
      return { stdout: stream({ inputTotal: withPack ? 1500 : 700, output: 2, first: withPack ? 1500 : 700, cost: 0.01 }), stderr: '', code: 0 };
    };
    const m = await measurePackTokens('verifyToken', { repoRoot: dir, runner });
    expect(m).toMatchObject({ packTokensExact: 800, withoutInput: 700, withInput: 1500, model: 'claude-sonnet-5-5' });
    expect(m.costUsd).toBeCloseTo(0.02);
    expect(argsSeen.every((a) => a[a.indexOf('--tools') + 1] === '')).toBe(true);
    expect(argsSeen[0][1]).toBe('Reply with the single word OK.\n\nverifyToken');
    const auth: ClaudeRunner = async () => ({ stdout: JSON.stringify({ type: 'result', is_error: true, result: 'Failed to authenticate' }), stderr: '', code: 1 });
    await expect(measurePackTokens('x', { repoRoot: dir, runner: auth })).rejects.toThrow(/\/login/);
  });

  it('re-render re-parses raw streams and uses all-model tokens; a missing raw file is invalid', async () => {
    const out = fs.mkdtempSync(path.join(dir, 'out-'));
    const withHaiku = (txt: string): string => txt.replace('"modelUsage":{}', '"modelUsage":{"claude-sonnet-5-5":{"inputTokens":1,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0},"claude-haiku-5-5":{"inputTokens":1000,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0}}');
    const r = await buildReport({ repoRoot: dir, tasks: tasks.slice(0, 1), live: true, runs: 1, runner: fake([]), outDir: out });
    const saved = JSON.parse(JSON.stringify(r));
    for (const f of fs.readdirSync(path.join(out, 'raw'))) fs.writeFileSync(path.join(out, 'raw', f), withHaiku(fs.readFileSync(path.join(out, 'raw', f), 'utf-8')));
    const re = rerenderDemo(saved, out);
    const p = re.tasks[0].pairs[0];
    expect(p.without.parsed.tokensAllModels).toBe(1001);
    expect(p.without.parsed.tokensTotal).toBe(4100);
    expect(re.tasks[0].stats[0].metric).toBe('tokensAllModels');
    expect(re.tasks[0].stats[0].cmp!.meanWithout).toBe(1001);
    expect(renderTerminal(re)).toContain('Re-rendered from saved raw streams on');
    expect(renderMarkdown(re)).toContain('claude-haiku-5-5');
    fs.rmSync(path.join(out, 'raw', 't1.run1.with.jsonl'));
    const bad = rerenderDemo(saved, out);
    expect(bad.tasks[0].pairs[0].valid).toBe(false);
    expect(bad.tasks[0].pairs[0].with.parsed.invalidReason).toContain('raw stream missing');
    expect(bad.overall!.validPairs).toBe(0);
  });
});
