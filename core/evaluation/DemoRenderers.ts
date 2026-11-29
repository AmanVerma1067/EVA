/**
 * Demo report presentation: number formatting, headline cards, method notes, and the terminal / Markdown / HTML
 * renderers. Pure functions of a DemoReport (the report itself is built in DemoComparison.ts).
 * Nothing here computes a statistic: every number comes from Stats.ts / ClaudeStream.ts via the report.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { DemoReport, Headline, MetricStat, PairRecord, RunRecord, TaskReport } from './DemoComparison.js';
import { METRICS } from './DemoComparison.js';

// ---------------------------------------------------------------- formatting

export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
export const usd = (n: number): string => `$${n < 0.01 ? n.toFixed(4) : n.toFixed(2)}`;
export const secs = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;
export const num = (n: number): string => Math.round(n).toLocaleString('en-US');
export const trunc = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+$/, '')}…` : s);

type Unit = (typeof METRICS)[number]['unit'];
const fmtVal = (unit: Unit, v: number): string => (unit === 'usd' ? usd(v) : unit === 'ms' ? secs(v) : unit === 'turns' ? v.toFixed(1) : num(v));
const signed = (unit: Unit, v: number): string => `${v < 0 ? '-' : ''}${fmtVal(unit, Math.abs(v))}`;
const p1 = (v: number): string => `${v.toFixed(1)}%`;
const unitOf = (k: MetricStat['metric']): Unit => METRICS.find((m) => m.key === k)!.unit;
const labelOf = (r: DemoReport, k: MetricStat['metric']): string =>
  METRICS.find((m) => m.key === k)!.label + (k === 'timeMs' && r.machines === 'two-machines' ? ' [not comparable across machines]' : '');
const NO_CI = 'n=1: no confidence interval';

function savingsText(s: MetricStat): string {
  if (!s.cmp) return '-';
  const i = s.cmp.relativeSavingsPct;
  return i.ci95 ? `${p1(i.mean)} (95% CI ${p1(i.ci95[0])} to ${p1(i.ci95[1])})` : `${p1(i.mean)} (${NO_CI})`;
}

function diffText(s: MetricStat): string {
  if (!s.cmp) return '-';
  const u = unitOf(s.metric);
  const d = s.cmp.difference;
  return d.ci95 ? `${signed(u, d.mean)} (95% CI ${signed(u, d.ci95[0])} to ${signed(u, d.ci95[1])})` : `${signed(u, d.mean)} (${NO_CI})`;
}

const sigText = (s: MetricStat): string => (!s.cmp ? '-' : s.cmp.relativeSavingsPct.significant === undefined ? 'n/a (n=1)' : s.cmp.relativeSavingsPct.significant ? 'yes' : 'no');

const STAT_HEAD = ['Metric', 'n', 'Without EVA (mean)', 'With EVA (mean)', 'Difference without - with (mean, 95% CI)', 'Savings per pair (mean, 95% CI)', 'Ratio-of-sums savings', 'Significant (CI excludes 0)'];
const statRows = (r: DemoReport, stats: MetricStat[]): string[][] =>
  stats.map((s) => [
    labelOf(r, s.metric), String(s.n),
    s.cmp ? fmtVal(unitOf(s.metric), s.cmp.meanWithout) : '-', s.cmp ? fmtVal(unitOf(s.metric), s.cmp.meanWith) : '-',
    diffText(s), savingsText(s), s.cmp ? p1(s.cmp.ratioOfSumsSavingsPct) : s.note ?? '-', sigText(s),
  ]);

const packTokText = (p: { mean: number; min: number; max: number; n: number }): string =>
  `${num(p.mean)} tokens (range ${num(p.min)} to ${num(p.max)}, n=${p.n})`;

const range = (xs: number[], f: (n: number) => string = num): string => (Math.min(...xs) === Math.max(...xs) ? f(xs[0]) : `${f(Math.min(...xs))} to ${f(Math.max(...xs))}`);

// ---------------------------------------------------------------- headlines + methods

export function headlines(r: DemoReport): Headline[] {
  const h: Headline[] = [];
  const o = r.overall;
  if (o && o.validPairs > 0) {
    for (const s of o.stats) {
      if (!s.cmp) continue;
      const u = unitOf(s.metric);
      h.push({ label: `${labelOf(r, s.metric)}: savings`, value: p1(s.cmp.relativeSavingsPct.mean), tag: 'MEASURED', note: `${fmtVal(u, s.cmp.meanWithout)} without vs ${fmtVal(u, s.cmp.meanWith)} with EVA (mean per pair); ${savingsText(s)}; n=${s.n} pairs; significant: ${sigText(s)}` });
    }
    if (o.packTokens) h.push({ label: 'EVA pack size in tokens (exact)', value: `${num(o.packTokens.mean)} tokens`, tag: 'MEASURED', note: `first-turn input with EVA minus without, Claude's tokenizer; range ${num(o.packTokens.min)} to ${num(o.packTokens.max)}, n=${o.packTokens.n} pairs` });
  } else {
    h.push({ label: 'Measured comparison', value: 'No measured comparison yet: run `eva demo --live`', tag: 'MEASURED', note: r.live ? 'live runs were attempted but no pair of valid runs exists; see failed runs below' : 'offline report: only exact counts below' });
  }
  h.push(
    { label: 'EVA prep time', value: `${range(r.tasks.map((t) => t.pack.prepMs))} ms`, tag: 'MEASURED', note: 'wall time to build the pack, per task' },
    { label: 'EVA pack size (characters)', value: range(r.tasks.map((t) => t.pack.chars)), tag: 'EXACT COUNT', note: `${range(r.tasks.map((t) => t.pack.lines))} lines, from ${range(r.tasks.map((t) => t.pack.files))} files; per task` },
    { label: 'Repo source size (characters)', value: num(r.repoSource.chars), tag: 'EXACT COUNT', note: `${num(r.repoSource.lines)} lines in ${num(r.repoSource.files)} indexed source files` },
  );
  if (r.repo) {
    h.push(
      { label: 'Deletable dead code', value: `${r.repo.deadCode.deletableLoc} LOC`, tag: 'EXACT COUNT', note: `${r.repo.deadCode.findings} findings in ${r.repo.deadCode.filesAnalyzed} files` },
      { label: 'Duplicated code', value: `${r.repo.duplicates.duplicatedLoc} LOC`, tag: 'EXACT COUNT', note: `${r.repo.duplicates.blocks} duplicate blocks` },
      { label: 'Average review score (EVA rubric)', value: `${r.repo.review.avgScore}/100`, tag: 'MEASURED', note: `${r.repo.review.files} source files, EVA's own AST-based rubric` },
      { label: 'Quality gate', value: r.repo.gate.passed ? 'PASS' : 'FAIL', tag: 'MEASURED', note: r.repo.gate.testsRan ? 'tests included' : 'tests not run (use --tests)' },
    );
  }
  return h;
}

export function methods(r: DemoReport): string[] {
  const flags = '`claude -p <prompt> --output-format stream-json --verbose --no-session-persistence --restricted --strict-mcp-config --disable-slash-commands --tools Read,Grep,Glob [--model <m>]`';
  const m = [
    'Source of truth: Claude Code\'s own usage reports (Claude\'s real tokenizer). No token count in this report is calculated from characters, and no baseline agent is simulated.',
    `Flags, identical for every run on both sides and both machines: ${flags}. cwd = the repo, stdin closed, prompt passed as an argument, per-run timeout 5 min. --strict-mcp-config loads no MCP servers, --disable-slash-commands turns off skills and commands. --restricted does NOT stop the user's managed plugins from loading; the init event in each raw stream (fingerprint.pluginCount) records what was loaded.`,
    'WITHOUT EVA prompt = the task prompt alone. WITH EVA prompt = the task prompt + blank line + the EVA context pack. The two prompts differ only by the pack.',
    'Per run: inputTotal = usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens (from result.usage; total input tokens processed across all turns, independent of caching).',
    "Per run: tokens = Σ over all models Claude Code used (result.modelUsage): input + cache read + cache creation + output; includes Claude Code's own background calls (e.g. claude-haiku-5-5). This is the token metric of every headline and statistic (tokensAllModels; if modelUsage is absent it falls back to the main-model value, recorded as tokensAllModelsSource).",
    'Per run, also shown: tokensTotal = inputTotal + usage.output_tokens, the main model only (result.usage). Cross-check: inputTotal must equal inputSumOfTurns, the sum of the main model\'s per-turn input (MATCH/DIFF per run in the per-run table).',
    'packTokensExact stays first-turn, main-model based: the pack only enters the main model\'s prompt.',
    'Per run: peakContext = max over unique assistant messages of (input_tokens + cache_creation_input_tokens + cache_read_input_tokens), the largest context window occupancy in any single turn. Assistant events are deduplicated by message.id (last usage kept). If modelUsage[model].contextWindow is reported, peakContextPct = peakContext / contextWindow x 100.',
    'Per run: firstTurnInput = the same sum for the first unique assistant message. costUsd = total_cost_usd, timeMs = duration_ms, turns = num_turns, toolCalls = count of tool_use blocks across unique assistant messages.',
    'A run is valid only if is_error is false and inputTotal > 0. Invalid runs are listed and excluded from every statistic (with their pair partner).',
    'Exact pack size in tokens: for a pair whose two prompts differ ONLY by the EVA context block, packTokensExact = firstTurnInput(with EVA) - firstTurnInput(without EVA). Reported per pair, with mean and range per task.',
    'Pairing: pair r of task i = run r without EVA and run r with EVA. On a single machine the side that runs first alternates every run (run 1 without first), recorded per pair.',
    'Statistics (core/evaluation/Stats.ts), per metric: difference d_r = without_r - with_r; savings p_r = (1 - with_r / without_r) x 100 per pair; ratio-of-sums savings = (1 - sum(with) / sum(without)) x 100. Mean, sample standard deviation (n - 1 denominator), standard error = SD / sqrt(n), 95% confidence interval = mean +/- t(0.975, n - 1) x SE, with t from the standard Student-t table (between table rows the next lower df is used: slightly wider, conservative). Significant = the 95% CI excludes 0. With n = 1 the value is shown with "no confidence interval". Overall rows pool all valid pairs across tasks (savings % is scale-free; the pooled means are dominated by larger tasks).',
    'Exact counts: characters = JavaScript string length of the text; lines = newline-separated lines (a trailing newline adds none). EVA pack files = distinct files with code in the pack (repo-map lines excluded). Repo source = indexed source files (ts/js/py/go/java/rb, up to 300KB each). EVA prep time is wall-clock milliseconds.',
    'Answer quality is NOT scored automatically. Compare the saved answers side by side in the HTML report and judge them yourself.',
  ];
  if (r.machineB) m.push(`Two-machine mode: WITHOUT runs come from baseline.json (raw streams parsed here by the same parser, machine host hash ${r.machineB.hostHash}, ${r.machineB.cpu}, ${r.machineB.os}, claude ${r.machineB.claude}); WITH runs ran here (host hash ${r.machineA.hostHash}). Tokens are comparable across machines; time is not.`);
  if (r.repo) m.push('Repo-level: dead code = TypeScript unused diagnostics plus unimported exports; duplicates = repeated code blocks; review score = EVA\'s own AST-based CodeReviewAuditor rubric over non-test files (not an external standard); quality gate = EVA QualityGate (tests only with --tests).');
  return m;
}

// ---------------------------------------------------------------- shared rows

export function runErrors(r: DemoReport): string[] {
  const bad = (t: TaskReport, p: PairRecord, side: 'without' | 'with', rec: RunRecord) => (rec.parsed.valid ? [] : [`${t.task.id} run ${p.run} ${side.toUpperCase()}: ${rec.parsed.invalidReason}`]);
  return r.tasks.flatMap((t) => t.pairs.flatMap((p) => [...bad(t, p, 'without', p.without), ...bad(t, p, 'with', p.with)]));
}

const machineLine = (r: DemoReport): string =>
  r.machines === 'two-machines' ? `TWO machines (A with EVA: ${r.machineA.cpu}; B without EVA: ${r.machineB!.cpu})`
  : r.machines === 'same-machine' ? 'SAME machine for every run'
  : 'offline only, no live runs';

const peak = (x: RunRecord): string => (!x.parsed.valid ? 'INVALID' : `${num(x.parsed.peakContext)}${x.parsed.peakContextPct !== undefined ? ` (${x.parsed.peakContextPct.toFixed(1)}%)` : ''}`);
const cell = (x: RunRecord, f: (p: RunRecord['parsed']) => string): string => (x.parsed.valid ? f(x.parsed) : 'INVALID');

const crossOf = (x: RunRecord): string => (!x.parsed.valid ? 'INVALID' : x.parsed.inputTotal === x.parsed.inputSumOfTurns ? 'MATCH' : `DIFF (${num(x.parsed.inputTotal)} vs ${num(x.parsed.inputSumOfTurns)})`);
const RUN_HEAD = ['Task', 'Run', 'Order', 'Tokens all models w/o', 'Tokens all models EVA', 'Main-model tokens w/o', 'Main-model tokens EVA', 'Input=sum of turns w/o', 'Input=sum of turns EVA', 'Input w/o', 'Input EVA', 'Peak ctx w/o', 'Peak ctx EVA', 'Pack tokens (exact)', 'Time w/o', 'Time EVA', 'Cost w/o', 'Cost EVA'];
const runRows = (r: DemoReport): string[][] =>
  r.tasks.flatMap((t) => t.pairs.map((p) => [
    t.task.id, String(p.run), p.order,
    cell(p.without, (x) => num(x.tokensAllModels)), cell(p.with, (x) => num(x.tokensAllModels)),
    cell(p.without, (x) => num(x.tokensTotal)), cell(p.with, (x) => num(x.tokensTotal)),
    crossOf(p.without), crossOf(p.with),
    cell(p.without, (x) => num(x.inputTotal)), cell(p.with, (x) => num(x.inputTotal)),
    peak(p.without), peak(p.with),
    p.packTokensExact === undefined ? '-' : num(p.packTokensExact),
    cell(p.without, (x) => secs(x.timeMs)), cell(p.with, (x) => secs(x.timeMs)),
    cell(p.without, (x) => usd(x.costUsd)), cell(p.with, (x) => usd(x.costUsd)),
  ]));

const countRows = (r: DemoReport): string[][] =>
  r.tasks.map((t) => [t.task.id, `${t.pack.prepMs} ms`, num(t.pack.chars), num(t.pack.lines), String(t.pack.files), t.packTokens ? packTokText(t.packTokens) : '-']);
const COUNT_HEAD = ['Task', 'EVA prep time', 'Pack characters (exact)', 'Pack lines (exact)', 'Pack files', 'Pack tokens (exact, measured)'];

const repoLines = (r: DemoReport): string[] => {
  if (!r.repo) return [];
  const k = r.repo.deadCode.byKind;
  return [
    `dead code (exact count): ${r.repo.deadCode.deletableLoc} deletable LOC (imports ${k.import.loc}, locals ${k.local.loc}, params ${k.parameter.loc}, unused exports ${k.export.loc})`,
    `duplicates (exact count): ${r.repo.duplicates.duplicatedLoc} LOC in ${r.repo.duplicates.blocks} blocks`,
    `review score (EVA's own rubric): avg ${r.repo.review.avgScore}/100 over ${r.repo.review.files} files; worst: ${r.repo.review.worst.map((w) => `${w.file} ${w.score}`).join(', ')}`,
    `quality gate: ${r.repo.gate.passed ? 'PASS' : 'FAIL'} (${r.repo.gate.checks.map((c) => `${c.name}${c.skipped ? ' skipped' : c.passed ? ' ok' : ' FAIL'}`).join(', ')})`,
  ];
};

const MODEL_HEAD = ['Task', 'Run', 'Side', 'Model', 'Input', 'Cache read', 'Cache write', 'Output', 'Tokens'];
const modelRows = (r: DemoReport): string[][] =>
  r.tasks.flatMap((t) => t.pairs.flatMap((p) => (['without', 'with'] as const).flatMap((side) => p[side].parsed.modelBreakdown.map((m) =>
    [t.task.id, String(p.run), side, m.model, num(m.inputTokens), num(m.cacheReadTokens), num(m.cacheWriteTokens), num(m.outputTokens), num(m.tokens)]))));
const rerenderLine = (r: DemoReport): string | undefined =>
  r.rerender ? `Re-rendered from saved raw streams on ${r.rerender.at}; no new Claude Code runs. Original run time: ${r.rerender.originalRunAt}.` : undefined;

// ---------------------------------------------------------------- terminal

const pad = (s: string, n: number, right = false): string => (right ? s.padStart(n) : s.padEnd(n));
function table(head: string[], rows: string[][]): string {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r: string[]) => r.map((c, i) => pad(c, w[i], i > 0)).join('  ');
  return [line(head), w.map((x) => '-'.repeat(x)).join('  '), ...rows.map(line)].join('\n');
}

export function renderTerminal(r: DemoReport): string {
  const rr = rerenderLine(r);
  const out: string[] = ['', 'EVA vs no EVA', `repo ${r.repoRoot}  model ${r.model}  ${machineLine(r)}`, ...(rr ? [rr] : []), ''];
  out.push(...r.headlines.map((h) => `  ${pad(h.label, 46)} ${h.value}  [${h.tag}]\n      ${h.note}`), '');
  if (r.warnings.length) out.push('Warnings:', ...r.warnings.map((w) => `  ! ${w}`), '');
  out.push('Exact counts per task', table(COUNT_HEAD, countRows(r)), '');
  const feats = r.tasks.filter((t) => t.yagni);
  if (feats.length) out.push('YAGNI decision (feature tasks)', table(['task', 'rung', 'decision'], feats.map((t) => [trunc(t.task.id, 28), t.yagni!.step, t.yagni!.decision])), '');
  if (r.overall) {
    out.push(`Measured comparison: ${r.overall.validPairs} valid pairs of ${r.overall.totalPairs} (${r.runs} runs per task)`);
    if (r.overall.validPairs) out.push('Overall', table(STAT_HEAD, statRows(r, r.overall.stats)), '');
    for (const t of r.tasks) if (t.stats.some((s) => s.n > 0)) out.push(`Task ${t.task.id}`, table(STAT_HEAD, statRows(r, t.stats)), '');
    out.push('Per run (raw streams in raw/<task>.run<r>.<side>.jsonl next to the report)', table(RUN_HEAD, runRows(r)), '');
    if (modelRows(r).length) out.push('Tokens per model (all models Claude Code used)', table(MODEL_HEAD, modelRows(r)), '');
    const errs = runErrors(r);
    if (errs.length) out.push('Invalid runs:', ...errs.map((e) => `  ${e}`), '');
    out.push('Answer quality is NOT scored automatically: compare the saved answers yourself.', '');
  }
  if (r.repo) out.push('Repo level', ...repoLines(r).map((l) => `  ${l}`), '');
  out.push('Method', ...r.methods.map((m) => `  - ${m}`), '');
  return out.join('\n');
}

// ---------------------------------------------------------------- markdown

const mdRow = (c: string[]): string => `| ${c.map((x) => x.replace(/\|/g, '\\|')).join(' | ')} |`;
const mdTable = (head: string[], rows: string[][]): string[] => [mdRow(head), `|${head.map(() => '---').join('|')}|`, ...rows.map(mdRow)];

export function renderMarkdown(r: DemoReport): string {
  const L: string[] = ['# EVA vs no EVA', '', `Repo \`${r.repoRoot}\`, model \`${r.model}\`, generated ${r.generatedAt}. Machines: ${machineLine(r)}.`, '', ...(rerenderLine(r) ? [`> ${rerenderLine(r)}`, ''] : []), '## Headline numbers', '', ...mdTable(['Metric', 'Value', 'Basis', 'Detail'], r.headlines.map((h) => [h.label, `**${h.value}**`, h.tag, h.note])), ''];
  if (r.warnings.length) L.push('## Warnings', '', ...r.warnings.map((w) => `- ${w}`), '');
  L.push('## Exact counts per task', '', ...mdTable(COUNT_HEAD, countRows(r)), '');
  const feats = r.tasks.filter((t) => t.yagni);
  if (feats.length) L.push('## YAGNI decisions', '', ...mdTable(['Task', 'Rung', 'Decision'], feats.map((t) => [t.task.title, t.yagni!.step, t.yagni!.decision])), '');
  if (r.overall) {
    L.push(`## Measured comparison (${r.overall.validPairs} valid pairs of ${r.overall.totalPairs}, ${r.runs} runs per task)`, '');
    if (r.overall.validPairs) L.push('### Overall', '', ...mdTable(STAT_HEAD, statRows(r, r.overall.stats)), '');
    for (const t of r.tasks) if (t.stats.some((s) => s.n > 0)) L.push(`### ${t.task.title}`, '', ...mdTable(STAT_HEAD, statRows(r, t.stats)), '');
    const links = (p: PairRecord) => [p.without.rawFile && `[w/o](${p.without.rawFile})`, p.with.rawFile && `[EVA](${p.with.rawFile})`].filter(Boolean).join(' ') || '-';
    L.push('## Per run', '', ...mdTable([...RUN_HEAD, 'Raw evidence'], r.tasks.flatMap((t) => t.pairs).map((p, i) => [...runRows(r)[i], links(p)])), '');
    if (modelRows(r).length) L.push('### Tokens per model', '', ...mdTable(MODEL_HEAD, modelRows(r)), '');
    const errs = runErrors(r);
    if (errs.length) L.push('### Invalid runs', '', ...errs.map((e) => `- ${e}`), '');
    L.push('Answer quality is NOT scored automatically. The HTML report shows both answers side by side.', '');
  }
  if (r.repo) L.push('## Repo-level', '', ...repoLines(r).map((l) => `- ${l}`), '');
  L.push('## Method', '', ...r.methods.map((m) => `- ${m}`), '');
  return L.join('\n');
}

// ---------------------------------------------------------------- html

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const htmlTable = (head: string[], rows: string[][], raw = false): string =>
  `<table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map((row) => `<tr>${row.map((c) => `<td>${raw ? c : esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;

interface Bar { name: string; value: number; label: string; cls: string }
function chart(title: string, rows: { label: string; bars: Bar[] }[]): string {
  const max = Math.max(1, ...rows.flatMap((x) => x.bars.map((b) => b.value)));
  const body = rows.map((x) => `<div class="row"><div class="rl">${esc(x.label)}</div><div class="bars">${x.bars.map((b) => `<div class="bar"><span class="fill ${b.cls}" style="width:${Math.max(0.5, (b.value / max) * 100).toFixed(1)}%"></span><span class="bv">${esc(b.name)} ${esc(b.label)}</span></div>`).join('')}</div></div>`).join('');
  return `<section><h2>${esc(title)}</h2>${body}</section>`;
}

const link = (rec: RunRecord, text: string): string => (rec.rawFile ? `<a href="${esc(rec.rawFile)}">${text}</a>` : text);

function answers(r: DemoReport): string {
  const items = r.tasks.flatMap((t) => t.pairs.map((p) => `<details><summary>${esc(t.task.title)}, run ${p.run}${p.valid ? '' : ' (INVALID pair)'}</summary><div class="ans"><div><h3>Without EVA</h3><pre>${esc(p.without.parsed.answer || p.without.parsed.invalidReason || '')}</pre></div><div><h3>With EVA</h3><pre>${esc(p.with.parsed.answer || p.with.parsed.invalidReason || '')}</pre></div></div></details>`));
  return items.length ? `<section><h2>Answers side by side</h2><p><strong>Answer quality is NOT scored automatically.</strong> Read both answers and judge them yourself.</p>${items.join('')}</section>` : '';
}

export function renderHtml(r: DemoReport): string {
  const cards = r.headlines.map((h) => `<div class="card"><div class="cv">${esc(h.value)}</div><div class="cl">${esc(h.label)}</div><div class="ct ${h.tag.replace(' ', '-')}">${h.tag}</div><div class="cn">${esc(h.note)}</div></div>`).join('');
  const withCmp = r.tasks.filter((t) => t.stats[0]?.cmp);
  const charts = withCmp.length
    ? chart('Mean tokens per pair, all models (MEASURED)', withCmp.map((t) => ({ label: t.task.title, bars: [
      { name: 'without EVA', value: t.stats[0].cmp!.meanWithout, label: num(t.stats[0].cmp!.meanWithout), cls: 'b-without' },
      { name: 'with EVA', value: t.stats[0].cmp!.meanWith, label: num(t.stats[0].cmp!.meanWith), cls: 'b-eva' },
    ] })))
    : '';
  const o = r.overall;
  const live = o
    ? `<section><h2>Measured comparison (${o.validPairs} valid pairs of ${o.totalPairs}, ${r.runs} runs per task)</h2>${o.validPairs ? `<h3>Overall</h3>${htmlTable(STAT_HEAD, statRows(r, o.stats))}` : ''}${r.tasks.filter((t) => t.stats.some((s) => s.n > 0)).map((t) => `<h3>${esc(t.task.title)}</h3>${htmlTable(STAT_HEAD, statRows(r, t.stats))}`).join('')}</section>
${modelRows(r).length ? `<section><h2>Tokens per model</h2>${htmlTable(MODEL_HEAD, modelRows(r))}</section>` : ''}
<section><h2>Per run, with raw evidence</h2>${htmlTable([...RUN_HEAD, 'Raw evidence'], r.tasks.flatMap((t) => t.pairs).map((p, i) => [...runRows(r)[i].map(esc), `${link(p.without, 'without')} ${link(p.with, 'with')}`]), true)}</section>`
    : '';
  const errs = runErrors(r);
  const repoBlock = r.repo ? `<section><h2>Repo-level quality</h2><ul>${repoLines(r).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EVA vs no EVA</title>
<style>
:root{--bg:#fff;--fg:#14161a;--mut:#5b6270;--card:#f2f4f8;--eva:#0a7d4f;--without:#c2410c;--line:#d9dde5}
@media (prefers-color-scheme:dark){:root{--bg:#0f1115;--fg:#eef0f4;--mut:#9aa3b2;--card:#1b1f27;--eva:#34d399;--without:#fb923c;--line:#2d3340}}
body{margin:0;padding:32px;background:var(--bg);color:var(--fg);font:20px/1.45 system-ui,-apple-system,Segoe UI,sans-serif}
h1{font-size:2.2em;margin:0 0 4px}h2{font-size:1.5em;margin:36px 0 12px}h3{font-size:1em;margin:16px 0 6px}.sub{color:var(--mut);font-size:.8em}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin-top:24px}
.card{background:var(--card);border-radius:12px;padding:16px 20px}.cv{font-size:1.8em;font-weight:700}.cl{font-weight:600}.cn{color:var(--mut);font-size:.75em}
.ct{display:inline-block;font-size:.6em;font-weight:700;letter-spacing:.06em;padding:1px 8px;border-radius:99px;border:1px solid var(--line);margin:4px 0}
.ct.MEASURED{color:var(--eva)}.ct.EXACT-COUNT{color:var(--mut)}
.row{display:grid;grid-template-columns:minmax(180px,28%) 1fr;gap:12px;margin:10px 0;align-items:center}.rl{font-size:.8em}
.bar{position:relative;height:30px;margin:3px 0;background:var(--card);border-radius:6px;overflow:hidden}
.fill{position:absolute;inset:0 auto 0 0;display:block}.b-eva{background:var(--eva)}.b-without{background:var(--without)}
.bv{position:absolute;left:10px;top:0;line-height:30px;font-size:.75em;font-weight:600;color:var(--fg);text-shadow:0 0 4px var(--bg),0 0 4px var(--bg)}
table{border-collapse:collapse;width:100%;font-size:.7em;margin-bottom:12px}td,th{padding:6px 8px;border-bottom:1px solid var(--line);text-align:right}td:first-child,th:first-child{text-align:left}
.err,.warn{color:var(--without)}li{margin:6px 0}a{color:var(--eva)}
details{background:var(--card);border-radius:8px;padding:8px 14px;margin:8px 0}summary{cursor:pointer;font-weight:600}
.ans{display:grid;grid-template-columns:1fr 1fr;gap:16px}pre{white-space:pre-wrap;font:.7em/1.4 ui-monospace,monospace}
</style></head><body>
<h1>EVA vs no EVA</h1>
<div class="sub">${esc(r.repoRoot)} &middot; model ${esc(r.model)} &middot; machines: ${esc(machineLine(r))} &middot; ${esc(r.generatedAt)}</div>
${rerenderLine(r) ? `<p class="sub"><strong>${esc(rerenderLine(r)!)}</strong></p>` : ''}
<div class="cards">${cards}</div>
${r.warnings.length ? `<section><h2>Warnings</h2><ul class="warn">${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></section>` : ''}
${charts}
<section><h2>Exact counts per task</h2>${htmlTable(COUNT_HEAD, countRows(r))}</section>
${live}
${errs.length ? `<section><h2>Invalid runs</h2><ul class="err">${errs.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></section>` : ''}
${answers(r)}
${repoBlock}
<section id="methods"><h2>Method</h2><ul>${r.methods.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></section>
</body></html>
`;
}

export function writeReport(r: DemoReport, outDir: string): string[] {
  fs.mkdirSync(outDir, { recursive: true });
  const files: [string, string][] = [['report.json', JSON.stringify(r, null, 2)], ['report.md', renderMarkdown(r)], ['report.html', renderHtml(r)]];
  return files.map(([name, body]) => {
    const p = path.join(outDir, name);
    fs.writeFileSync(p, body);
    return p;
  });
}
