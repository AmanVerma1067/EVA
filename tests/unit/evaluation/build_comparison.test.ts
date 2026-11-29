import { describe, it, expect, afterAll } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildComparison, buildArgs, defaultWorkRoot, rerenderReport, type BuildOptions } from '../../../core/evaluation/BuildComparison.js';
import { renderBuildReport } from '../../../core/evaluation/BuildRender.js';
import { runBuildCli } from '../../../core/evaluation/BuildCli.js';
import { runNodeTests } from '../../../core/evaluation/BuildMeasure.js';
import { PACKAGE_ROOT } from '../../../core/distribution/packageRoot.js';
import type { ClaudeRunner } from '../../../core/evaluation/DemoComparison.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-build-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const out = (): string => path.join(tmp, `o${n++}`);

const u = (i: number, o: number) => ({ input_tokens: i, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: o });
function stream(model: string, input: number, output: number, ms: number, cost: number, extra = 0): string {
  return [
    { type: 'system', subtype: 'init', model, claude_code_version: '2.1.0', tools: [], mcp_servers: [], plugins: [] },
    { type: 'assistant', message: { id: 'a', content: [{ type: 'text', text: `done ${model}` }], usage: u(input, output) } },
    { type: 'result', subtype: 'success', is_error: false, result: `done ${model}`, num_turns: 1, duration_ms: ms, total_cost_usd: cost, usage: u(input, output), modelUsage: extra ? { [model]: { inputTokens: input, outputTokens: output, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: cost }, 'claude-haiku-5-5': { inputTokens: extra, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0 } } : {} },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n';
}

const w = (cwd: string, f: string, text: string): void => fs.writeFileSync(path.join(cwd, f), text);
function baselineFiles(cwd: string): void {
  w(cwd, 'index.html', '<html>\n<button onclick="go()">x</button>\n<script src="https://cdn.jsdelivr.net/npm/x.js"></script>\n</html>\n');
  for (const f of ['a.js', 'b.js', 'c.js']) w(cwd, f, 'var x = 1;\n');
}
function evaFiles(cwd: string): void {
  w(cwd, 'index.html', '<nav></nav>\n<main></main>\n');
  w(cwd, 'style.css', 'body{}\n');
  w(cwd, 'script.js', 'const a = 1;\n');
  w(cwd, 'README.md', '# Calc\n');
  w(cwd, 'calc.test.js', 'test\n');
}

function fake(log: string[], opts: { auth?: boolean } = {}): ClaudeRunner {
  return async (args, { cwd }) => {
    const side = path.basename(cwd);
    const mi = args.indexOf('--model');
    log.push(`${side}:${mi >= 0 ? args[mi + 1] : 'none'}`);
    if (opts.auth) return { stdout: JSON.stringify({ type: 'result', is_error: true, result: 'OAuth token has expired, please /login', usage: u(0, 0) }) + '\n', stderr: '', code: 1 };
    if (side === 'with') {
      evaFiles(cwd);
      return { stdout: stream(mi >= 0 ? args[mi + 1]! : 'claude-sonnet-5-5', 800, 200, 3000, 0.02, 400), stderr: '', code: 0 };
    }
    baselineFiles(cwd);
    return { stdout: stream('claude-default-x', 2000, 500, 9000, 0.1, 100), stderr: '', code: 0 };
  };
}

const tasks = [{ id: 'calculator', task: 'Build a simple calculator web page' }];
const opts = (extra: Partial<BuildOptions>, log: string[] = []): BuildOptions => ({ tasks, outDir: out(), live: true, runner: fake(log), ...extra });

describe('BuildComparison', () => {
  it('counts files, lines, urls, handlers, readme, tests exactly', async () => {
    const r = await buildComparison(opts({}));
    const run = r.tasks[0]!.runs[0]!;
    expect(run.without.dir.fileCount).toBe(4);
    expect(run.without.dir.files).toEqual(['a.js', 'b.js', 'c.js', 'index.html']);
    expect(run.without.dir.totalLines).toBe(7);
    expect(run.without.dir.externalUrls).toBe(1);
    expect(run.without.dir.cdnUrls).toHaveLength(1);
    expect(run.without.dir.inlineHandlers).toBe(1);
    expect(run.without.dir.semanticElements).toBe(1);
    expect(run.without.dir.readme).toBe(false);
    expect(run.with.dir.fileCount).toBe(5);
    expect(run.with.dir.readme).toBe(true);
    expect(run.with.dir.testFile).toBe(true);
    expect(run.with.dir.semanticElements).toBe(2);
    expect(run.with.dir.reviewScore).toBeTypeOf('number');
    expect(run.with.tokensTotal).toBe(1000);
    expect(run.with.tokensAllModels).toBe(1400);
    expect(run.without.tokensAllModels).toBe(2600);
    expect(run.without.tokensTotal).toBe(2500);
  });

  it('statistics with n=2 and alternating order', async () => {
    const log: string[] = [];
    const r = await buildComparison(opts({ runs: 2 }, log));
    expect(log.map((l) => l.split(':')[0])).toEqual(['without', 'with', 'with', 'without']);
    expect(r.tasks[0]!.runs.map((x) => x.first)).toEqual(['without', 'with']);
    const s = r.tasks[0]!.stats.tokensAllModels!;
    expect(s.n).toBe(2);
    expect(s.meanWithout).toBe(2600);
    expect(s.meanWith).toBe(1400);
    expect(s.relativeSavingsPct.mean).toBeCloseTo((1 - 1400 / 2600) * 100, 5);
    expect(r.pooled.filesCreated!.n).toBe(2);
    expect(r.pooled.filesCreated!.relativeSavingsPct.mean).toBeCloseTo(-25, 5);
  });

  it('shows models per side; routed on EVA, none on baseline unless --model', async () => {
    const log: string[] = [];
    const r = await buildComparison(opts({}, log));
    expect(log).toEqual(['without:none', 'with:claude-sonnet-5-5']);
    const md = renderBuildReport(r, 'markdown');
    expect(md).toContain('with-EVA side used the routed model claude-sonnet-5-5; baseline used Claude Code\'s default claude-default-x');
    const log2: string[] = [];
    await buildComparison(opts({ model: 'claude-haiku-5-5' }, log2));
    expect(log2).toEqual(['without:claude-haiku-5-5', 'with:claude-haiku-5-5']);
    expect(buildArgs('p')).toContain('--permission-mode');
    expect(buildArgs('p')).toContain('--disable-slash-commands');
    expect(buildArgs('p')).not.toContain('--model');
  });

  it('stops early on an auth error', async () => {
    const log: string[] = [];
    await expect(buildComparison(opts({ runner: fake(log, { auth: true }), tasks: [...tasks, { id: 'b', task: 'x' }] }))).rejects.toThrow(/\/login/);
    expect(log).toHaveLength(1);
    expect(await runBuildCli(['--live', '--out', out()], fake([], { auth: true }))).toBe(1);
  });

  it('writes raw files', async () => {
    const o = opts({});
    await buildComparison(o);
    for (const s of ['without', 'with']) expect(fs.existsSync(path.join(o.outDir, 'raw', `calculator.run1.${s}.jsonl`))).toBe(true);
  });

  it('offline makes no runner calls and says so', async () => {
    const log: string[] = [];
    const r = await buildComparison(opts({ live: false }, log));
    expect(log).toHaveLength(0);
    const t = renderBuildReport(r, 'terminal');
    expect(t).toContain('No measured comparison yet: run eva build --live');
    expect(t).toContain('claude-sonnet-5-5');
  });

  it('html is self-contained and nothing says estimate', async () => {
    const o = opts({});
    const r = await buildComparison(o);
    const html = renderBuildReport(r, 'html', o.outDir);
    expect(html).not.toMatch(/(?:src|href)=["']?(?:https?:)?\/\//i);
    expect(html).toContain('prefers-color-scheme:dark');
    expect(html).toContain('<details>');
    for (const f of ['terminal', 'markdown', 'html'] as const) expect(renderBuildReport(r, f, o.outDir)).not.toMatch(/estimat/i);
  });

  it('default work root is the visible projects folder (EVA_PROJECTS_DIR in tests) and outside the repo', async () => {
    const parent = process.env.EVA_PROJECTS_DIR!;
    expect(parent).toMatch(/eva-test-projects-/); // tests never write to ~/EVA-projects
    const root = defaultWorkRoot();
    expect(root.startsWith(parent)).toBe(true);
    expect(path.relative(PACKAGE_ROOT, root).startsWith('..')).toBe(true);
    const r = await buildComparison(opts({}));
    expect(r.tasks[0]!.runs[0]!.with.workDir.startsWith(parent)).toBe(true);
    expect(r.warnings).toBeUndefined();
  });

  it('streams Claude tool calls as live progress and reports where the projects are', async () => {
    const progress: string[] = [];
    const base = fake([]);
    const runner: ClaudeRunner = async (args, o) => {
      o.onLine?.(JSON.stringify({ type: 'assistant', message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Write', input: { file_path: 'index.html' } }] } }));
      return base(args, o);
    };
    await buildComparison(opts({ runner, onProgress: (l) => progress.push(l) }));
    expect(progress.some((l) => l.startsWith('Projects will be created in: '))).toBe(true);
    expect(progress.filter((l) => l.includes('→ Write index.html'))).toHaveLength(2);
    expect(progress.some((l) => /with EVA: done in .*file\(s\) in /.test(l))).toBe(true);
  });

  it('warns when --work sits below a package.json', async () => {
    const pkgRoot = path.join(tmp, 'pkg');
    fs.mkdirSync(pkgRoot);
    fs.writeFileSync(path.join(pkgRoot, 'package.json'), '{}');
    const log: string[] = [];
    const o = opts({ workRoot: path.join(pkgRoot, 'work'), onProgress: (l) => log.push(l) });
    const r = await buildComparison(o);
    expect(r.warnings?.[0]).toContain('package.json');
    expect(log.some((l) => l.startsWith('WARNING'))).toBe(true);
    expect(renderBuildReport(r, 'markdown')).toContain('WARNING');
  });

  it('re-render gives the same counts as the fresh build; a missing raw file marks that side invalid', async () => {
    const o = opts({ runs: 2 });
    const fresh = await buildComparison(o);
    const saved = JSON.parse(JSON.stringify(fresh));
    const re = await rerenderReport(saved, { originalRunAt: 'then' });
    expect(re.rerender?.originalRunAt).toBe('then');
    expect(re.tasks[0]!.stats).toEqual(fresh.tasks[0]!.stats);
    expect(re.pooled).toEqual(fresh.pooled);
    for (const [i, run] of re.tasks[0]!.runs.entries()) {
      for (const side of ['without', 'with'] as const) {
        const a = run[side], b = fresh.tasks[0]!.runs[i]![side];
        expect([a.tokensAllModels, a.tokensTotal, a.dir.fileCount, a.dir.totalLines, a.promptChars]).toEqual([b.tokensAllModels, b.tokensTotal, b.dir.fileCount, b.dir.totalLines, b.promptChars]);
      }
    }
    const t = renderBuildReport(re, 'terminal');
    expect(t).toContain('Re-rendered from saved raw streams on');
    expect(t).toContain('no new Claude Code runs');
    expect(t).toContain('MATCH');
    fs.rmSync(saved.tasks[0].runs[0].with.rawFile);
    fs.rmSync(saved.tasks[0].runs[1].without.workDir, { recursive: true });
    const bad = await rerenderReport(saved, { originalRunAt: 'then' });
    expect(bad.tasks[0]!.runs[0]!.with.valid).toBe(false);
    expect(bad.tasks[0]!.runs[0]!.with.invalidReason).toContain('raw stream missing');
    expect(bad.tasks[0]!.runs[1]!.without.invalidReason).toContain('work dir missing');
    expect(bad.tasks[0]!.stats.tokensAllModels).toBeUndefined();
    expect(bad.tasks[0]!.runs[1]!.with.valid).toBe(true);
  });

  it('runNodeTests reports TAP counts and exit code', () => {
    const d = fs.mkdtempSync(path.join(tmp, 'tap-'));
    fs.writeFileSync(path.join(d, 'a.test.js'), "const t=require('node:test');t('ok',()=>{});t('bad',()=>{throw new Error('x')});\n");
    const r = runNodeTests(d);
    expect(r).toMatchObject({ exitCode: 1, passed: false, tests: 2, pass: 1, fail: 1 });
  });
});

describe('eva create', () => {
  it('builds one project with the EVA prompt and routed model, in the visible projects folder', async () => {
    const { runCreateCli } = await import('../../../core/evaluation/CreateCli.js');
    const seen: string[] = [];
    const runner: ClaudeRunner = async (args, o) => {
      seen.push(args[args.indexOf('--model') + 1]!);
      expect(args[1]).toContain('# Constraints'); // EVA's refined prompt, not the bare request
      fs.writeFileSync(path.join(o.cwd, 'index.html'), '<!doctype html>\n<main></main>\n');
      fs.writeFileSync(path.join(o.cwd, 'README.md'), '# Calc\n');
      return { stdout: stream('claude-sonnet-5-5', 800, 200, 3000, 0.02, 400), stderr: '', code: 0 };
    };
    const logs: string[] = [];
    const orig = console.log;
    console.log = (m: string) => logs.push(String(m));
    try {
      expect(await runCreateCli(['build a simple calculator web page'], runner)).toBe(0);
    } finally {
      console.log = orig;
    }
    expect(seen).toEqual(['claude-sonnet-5-5']);
    const out = logs.join('\n');
    expect(out).toMatch(/Created 2 file\(s\)/);
    expect(out).toContain(process.env.EVA_PROJECTS_DIR!);
    expect(out).toMatch(/README yes/);
  });

  it('needs a request', async () => {
    const { runCreateCli } = await import('../../../core/evaluation/CreateCli.js');
    expect(await runCreateCli([])).toBe(2);
  });
});

