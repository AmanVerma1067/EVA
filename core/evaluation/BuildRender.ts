/** Renderers for the build comparison report: terminal, Markdown and self-contained HTML. */

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { BuildReport, RunResult, TaskReport } from './BuildComparison.js';
import { STAT_KEYS } from './BuildComparison.js';
import { modelNote, servedModels, statLine, taskRows, type Row } from './BuildRows.js';

export type Format = 'terminal' | 'markdown' | 'html';

const OFFLINE = 'No measured comparison yet: run eva build --live';
const FLAGS = '-p <prompt> --output-format stream-json --verbose --no-session-persistence --restricted --strict-mcp-config --disable-slash-commands --tools Read,Write,Edit,Glob,Grep --permission-mode acceptEdits [--model <id>]';
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
type SideKey = 'without' | 'with';
const SIDES: SideKey[] = ['without', 'with'];

const METHOD = [
  `Flags (identical on both sides except the prompt and --model): ${FLAGS}. No Bash tool, so no command execution; --restricted confines file tools to the working directory. Stdin is closed, per-run timeout 10 minutes.`,
  'WITHOUT EVA: prompt = the task text verbatim; no --model (Claude Code default) unless --model is given, then both sides use it. WITH EVA: prompt = refinePrompt(task, includeContext: false); model = routeTask(task, worker) or the --model override, walking the route fallbacks on model-unavailable errors.',
  'Each side runs in its own fresh empty directory; sides run sequentially and the first side alternates by run (odd runs: without first).',
  "tokens = Σ over all models Claude Code used (result.modelUsage): input + cache read + cache creation + output; includes Claude Code's own background calls (e.g. claude-haiku-5-5)",
  "Also shown: tokens, main model only = result.usage input + cache creation + cache read + output (ClaudeStream.ts tokensTotal), and the cross-check inputTotal == inputSumOfTurns (the main model's result.usage input against the sum of its per-turn usage). If modelUsage is absent the all-model value falls back to the main-model value and the table says so. Cost, time, turns, tool calls and peak context come from Claude Code's own report.",
  '--disable-slash-commands turns off skills and commands; --restricted does not stop the user\'s managed plugins from loading, so the init event in the raw stream is the record of what was loaded.',
  'Files, lines (countLines, as an editor shows them), characters, URLs, handlers, semantic elements, dependencies, slop findings (unslop banned phrases) and review score (CodeReviewAuditor, .js/.ts/.mjs only) are exact counts over the generated directory. URL count includes every http:// or https:// occurrence in .html/.js/.css (also namespace URLs such as xmlns).',
  'Table values are means over runs. Savings % = (1 - with / without) x 100 and can be negative (EVA used more); it is never clamped. Statistics use pairedComparison (paired t interval); with n=1 there is no confidence interval.',
  'Generated code is not executed unless --run-tests was given (`node --test --test-reporter=tap`, 60 s timeout, only when a test file exists; tests/pass/fail are the TAP summary lines `# tests`, `# pass`, `# fail`; it executes generated code, and Claude had no shell during the build, so it could not run tests itself). Work dirs default to <os.tmpdir()>/eva-build/<run stamp>/<task>/run<r>/<side>, outside any package tree, so an ancestor package.json cannot change how the generated code loads. Answer and code quality beyond these counts is for a human to judge by opening both folders.',
];

function tableText(rows: Row[]): string[] {
  const head = ['Metric', 'Without EVA', 'With EVA', 'Delta', 'Savings'];
  const all = [head, ...rows.map((r) => [r.label, r.without, r.with, r.delta, r.savings])];
  const w = head.map((_, i) => Math.max(...all.map((r) => r[i]!.length)));
  return all.map((r) => r.map((c, i) => c.padEnd(w[i]!)).join('  ').trimEnd());
}

const tree = (r: RunResult, side: SideKey): string => r[side].dir.files.map((f) => `  ${f}`).join('\n') || '  (no files)';
const statLines = (t: TaskReport): string[] => STAT_KEYS.map((k) => statLine(k, t.stats[k]));
const planLines = (t: TaskReport): string[] => [
  `Routed model: ${t.plan.model} (tier ${t.plan.tier}); reasons: ${t.plan.reasons.join('; ')}`,
  `Refined prompt: ${t.plan.chars} chars, ${t.plan.lines} lines; instructions: ${t.plan.selected.map((s) => `${s.name} (${s.reason})`).join(', ') || 'none'}`,
];
const sideModels = (t: TaskReport): string => `Models served: without EVA ${servedModels(t, 'without')}; with EVA ${servedModels(t, 'with')}`;

function taskText(t: TaskReport): string[] {
  const out = [`== ${t.id}: ${t.task}`, ...planLines(t)];
  if (!t.runs.length) return [...out, OFFLINE, ''];
  const note = modelNote(t);
  out.push(sideModels(t), ...(note ? [`NOTE: ${note}`] : []), '', ...tableText(taskRows(t)), '', ...statLines(t));
  for (const r of t.runs) out.push('', `Run ${r.run} (first: ${r.first}) files without EVA:`, tree(r, 'without'), `Run ${r.run} files with EVA:`, tree(r, 'with'));
  return [...out, ''];
}

function pooledText(r: BuildReport): string[] {
  const n = r.tasks.reduce((a, t) => a + t.runs.length, 0);
  return n ? ['Pooled over all pairs:', ...STAT_KEYS.map((k) => statLine(k, r.pooled[k]))] : [];
}

const rerenderLine = (r: BuildReport): string | undefined =>
  r.rerender ? `Re-rendered from saved raw streams on ${r.rerender.at}; no new Claude Code runs. Original run time: ${r.rerender.originalRunAt}.` : undefined;

function renderTerminal(r: BuildReport): string {
  const rr = rerenderLine(r);
  const head = [`EVA build comparison (${r.live ? `live, ${r.runs} run(s) per task` : 'offline'})`, ...(rr ? [rr] : []), ...(r.warnings ?? []).map((w) => `WARNING: ${w}`), ''];
  return [...head, ...r.tasks.flatMap(taskText), ...pooledText(r), ''].join('\n');
}

const mdTable = (rows: Row[]): string =>
  ['| Metric | Without EVA | With EVA | Delta | Savings |', '|---|---|---|---|---|', ...rows.map((x) => `| ${x.label} | ${x.without} | ${x.with} | ${x.delta} | ${x.savings} |`)].join('\n');

function answers(t: TaskReport): string[] {
  return t.runs.flatMap((r) => SIDES.map((s) => `<details><summary>Run ${r.run}: final answer ${s} EVA</summary>\n\n\`\`\`\n${r[s].answer}\n\`\`\`\n</details>`));
}

function taskMd(t: TaskReport): string {
  const head = [`## ${t.id}`, '', `Task: ${t.task}`, '', ...planLines(t).map((l) => `- ${l}`), ''];
  if (!t.runs.length) return [...head, OFFLINE, ''].join('\n');
  const note = modelNote(t);
  const trees = t.runs.map((r) => `Run ${r.run} without EVA:\n\n\`\`\`\n${tree(r, 'without')}\n\`\`\`\n\nRun ${r.run} with EVA:\n\n\`\`\`\n${tree(r, 'with')}\n\`\`\``);
  return [...head, `- ${sideModels(t)}`, ...(note ? [`- NOTE: ${note}`] : []), '', mdTable(taskRows(t)), '', ...statLines(t).map((l) => `- ${l}`), '', '### Generated files', '', ...trees, '', ...answers(t), ''].join('\n');
}

function renderMarkdown(r: BuildReport): string {
  const pooled = pooledText(r).map((l) => `- ${l}`);
  const rr = rerenderLine(r);
  return ['# EVA build comparison', '', ...(rr ? [`> ${rr}`, ''] : []), ...(r.warnings ?? []).map((w) => `> WARNING: ${w}\n`), ...r.tasks.map(taskMd), ...pooled, '', '## Method', '', ...METHOD.map((m) => `- ${m}`), ''].join('\n');
}

const CSS = `:root{--bg:#fff;--fg:#14171a;--mut:#5b6670;--line:#d5dbe0;--card:#f4f6f8;--acc:#0b6bcb}
@media (prefers-color-scheme:dark){:root{--bg:#101418;--fg:#eef1f4;--mut:#9aa6b2;--line:#2b343d;--card:#1a2027;--acc:#6db3ff}}
body{margin:0;padding:32px;background:var(--bg);color:var(--fg);font:20px/1.5 system-ui,sans-serif}
h1{font-size:2.2em}h2{margin-top:2em;font-size:1.6em}table{border-collapse:collapse;width:100%;margin:1em 0}
td,th{border:1px solid var(--line);padding:6px 10px;text-align:left;vertical-align:top}th{background:var(--card)}
pre{background:var(--card);padding:12px;overflow:auto;white-space:pre-wrap}.note{border-left:6px solid var(--acc);padding:8px 14px;background:var(--card)}
a{color:var(--acc)}summary{cursor:pointer}`;

function htmlTable(rows: Row[]): string {
  const tr = (c: string[], tag: string): string => `<tr>${c.map((x) => `<${tag}>${esc(x)}</${tag}>`).join('')}</tr>`;
  return `<table>${tr(['Metric', 'Without EVA', 'With EVA', 'Delta', 'Savings'], 'th')}${rows.map((x) => tr([x.label, x.without, x.with, x.delta, x.savings], 'td')).join('')}</table>`;
}

const rel = (p: string, outDir: string): string => path.relative(outDir, p).split(path.sep).join('/');
function htmlTrees(t: TaskReport, outDir: string): string {
  return t.runs.map((r) => SIDES.map((s) =>
    `<h3>Run ${r.run}, ${s} EVA: <a href="${esc(rel(r[s].workDir, outDir))}/">${esc(rel(r[s].workDir, outDir))}</a></h3><pre>${esc(tree(r, s))}</pre>`).join('')).join('');
}
function htmlAnswers(t: TaskReport): string {
  return t.runs.flatMap((r) => SIDES.map((s) => `<details><summary>Run ${r.run}: final answer ${s} EVA</summary><pre>${esc(r[s].answer)}</pre></details>`)).join('');
}

function taskHtml(t: TaskReport, outDir: string): string {
  const head = `<h2>${esc(t.id)}</h2><p>${esc(t.task)}</p><ul>${planLines(t).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
  if (!t.runs.length) return `${head}<p class="note">${OFFLINE}</p>`;
  const note = modelNote(t);
  const stats = `<ul>${statLines(t).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
  return `${head}<p>${esc(sideModels(t))}</p>${note ? `<p class="note">${esc(note)}</p>` : ''}${htmlTable(taskRows(t))}${stats}<h3>Generated files</h3>${htmlTrees(t, outDir)}${htmlAnswers(t)}`;
}

function renderHtml(r: BuildReport, outDir: string): string {
  const pooled = pooledText(r);
  const rr = rerenderLine(r);
  const body = ['<h1>EVA build comparison</h1>', rr ? `<p class="note">${esc(rr)}</p>` : '', ...(r.warnings ?? []).map((w) => `<p class="note">WARNING: ${esc(w)}</p>`), ...r.tasks.map((t) => taskHtml(t, outDir)), pooled.length ? `<h2>Pooled</h2><pre>${esc(pooled.join('\n'))}</pre>` : '', `<h2>Method</h2><ul>${METHOD.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EVA build comparison</title><style>${CSS}</style></head><body>${body.join('')}</body></html>`;
}

export function renderBuildReport(r: BuildReport, format: Format, outDir = '.'): string {
  return format === 'terminal' ? renderTerminal(r) : format === 'markdown' ? renderMarkdown(r) : renderHtml(r, outDir);
}

/** Writes report.json / .md / .html into outDir; returns the paths. */
export function writeBuildReport(r: BuildReport, outDir: string): string[] {
  fs.mkdirSync(outDir, { recursive: true });
  const files: Array<[string, string]> = [['report.json', JSON.stringify(r, null, 2)], ['report.md', renderMarkdown(r)], ['report.html', renderHtml(r, outDir)]];
  return files.map(([name, text]) => {
    const p = path.join(outDir, name);
    fs.writeFileSync(p, text);
    return p;
  });
}
