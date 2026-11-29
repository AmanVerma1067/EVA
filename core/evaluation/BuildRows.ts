/** Metric rows for the build report: one definition shared by the terminal, Markdown and HTML renderers. */

import type { BuildReport, RunResult, SideResult, TaskReport } from './BuildComparison.js';

export interface Row { label: string; without: string; with: string; delta: string; savings: string }
type Num = (s: SideResult) => number | undefined;

const fmt = (v: number | undefined, digits = 0): string => (v === undefined ? 'n/a' : v.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }));
const meanOf = (runs: RunResult[], side: 'without' | 'with', f: Num): number | undefined => {
  const xs = runs.map((r) => f(r[side])).filter((x): x is number => x !== undefined);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined;
};

function numRow(label: string, runs: RunResult[], f: Num, digits = 0): Row {
  const a = meanOf(runs, 'without', f);
  const b = meanOf(runs, 'with', f);
  const both = a !== undefined && b !== undefined;
  const sign = (d: number): string => `${d > 0 ? '+' : ''}${fmt(d, digits)}`;
  return {
    label, without: fmt(a, digits), with: fmt(b, digits),
    delta: both ? sign(b - a) : 'n/a',
    savings: both && a > 0 ? `${((1 - b / a) * 100).toFixed(1)}%` : 'n/a',
  };
}

const yesNo = (runs: RunResult[], side: 'without' | 'with', f: (s: SideResult) => boolean): string => {
  const k = runs.filter((r) => f(r[side])).length;
  return k === runs.length ? 'yes' : k === 0 ? 'no' : `${k}/${runs.length} runs`;
};
function boolRow(label: string, runs: RunResult[], f: (s: SideResult) => boolean): Row {
  return { label, without: yesNo(runs, 'without', f), with: yesNo(runs, 'with', f), delta: '', savings: '' };
}
function textRow(label: string, runs: RunResult[], f: (s: SideResult) => string): Row {
  const j = (side: 'without' | 'with'): string => runs.map((r) => f(r[side])).join(' | ') || '-';
  return { label, without: j('without'), with: j('with'), delta: '', savings: '' };
}

const extLines = (s: SideResult): string => Object.entries(s.dir.linesByExt).map(([e, n]) => `${e} ${n}`).join(', ') || '-';
const testText = (s: SideResult): string => {
  const t = s.dir.tests;
  if (!t) return 'not run';
  const c = t.tests === undefined ? 'no TAP summary' : `tests ${t.tests}, pass ${t.pass ?? '?'}, fail ${t.fail ?? '?'}`;
  return `${t.passed ? 'PASS' : 'FAIL'}: ${c}, exit ${t.exitCode}`;
};

const haikuTokens = (s: SideResult): number => s.modelBreakdown.filter((m) => /haiku/i.test(m.model)).reduce((a, m) => a + m.tokens, 0);
const perModel = (s: SideResult): string => s.modelBreakdown.map((m) => `${m.model} ${fmt(m.tokens)}`).join(', ') || 'none reported';
export const crossCheck = (s: SideResult): string => (!s.valid ? 'n/a (invalid)' : s.inputTotal === s.inputSumOfTurns ? `MATCH (${fmt(s.inputTotal)})` : `DIFF (${fmt(s.inputTotal)} vs ${fmt(s.inputSumOfTurns)})`);

export function taskRows(t: TaskReport): Row[] {
  const r = t.runs;
  const rows: Row[] = [
    numRow('Tokens, all models (Claude Code, headline metric)', r, (s) => s.tokensAllModels),
    numRow('Tokens, main model only (result.usage)', r, (s) => s.tokensTotal),
    numRow('Tokens, claude-haiku (background calls)', r, haikuTokens),
    textRow('Tokens per model (input + cache read + cache write + output)', r, perModel),
    textRow('Token source', r, (s) => s.tokensAllModelsSource),
    textRow('Cross-check inputTotal == inputSumOfTurns', r, crossCheck),
    numRow('Input tokens (main model)', r, (s) => s.inputTotal),
    numRow('Output tokens', r, (s) => s.outputTokens),
    numRow('Peak context', r, (s) => s.peakContext),
    numRow('Cost (USD, Claude Code report)', r, (s) => s.costUsd, 4),
    numRow('Time (ms, Claude Code report)', r, (s) => s.timeMs),
    numRow('Turns', r, (s) => s.turns, 1),
    numRow('Tool calls', r, (s) => s.toolCalls, 1),
    numRow('Files created', r, (s) => s.dir.fileCount, 1),
    numRow('Total lines (text files)', r, (s) => s.dir.totalLines, 1),
    numRow('Total characters', r, (s) => s.dir.totalChars, 1),
    textRow('Lines per extension', r, extLines),
    numRow('External URLs (http/https in html/js/css)', r, (s) => s.dir.externalUrls, 1),
    textRow('CDN-like URLs', r, (s) => s.dir.cdnUrls.join(' ') || 'none'),
    numRow('Dependencies declared', r, (s) => s.dir.dependencies, 1),
    boolRow('README present', r, (s) => s.dir.readme),
    boolRow('.gitignore present', r, (s) => s.dir.gitignore),
    boolRow('Test file present', r, (s) => s.dir.testFile),
    numRow('Inline event handlers (html)', r, (s) => s.dir.inlineHandlers, 1),
    numRow('Semantic elements (nav, main, button, label)', r, (s) => s.dir.semanticElements, 1),
    numRow('Slop findings', r, (s) => s.dir.slop.length, 1),
    textRow('Slop locations', r, (s) => s.dir.slop.join('; ') || 'none'),
    numRow('Avg review score (.js/.ts/.mjs)', r, (s) => s.dir.reviewScore, 1),
    numRow('Prompt chars', r, (s) => s.promptChars),
    numRow('Prompt lines', r, (s) => s.promptLines),
  ];
  if (anyTests(t)) rows.push(textRow('node --test (executes generated code; Claude had no shell during the build, so it could not run tests itself)', r, testText));
  return rows;
}
const anyTests = (t: TaskReport): boolean => t.runs.some((r) => r.without.dir.tests || r.with.dir.tests);

export const servedModels = (t: TaskReport, side: 'without' | 'with'): string => [...new Set(t.runs.map((r) => r[side].servedModel))].join(', ') || '-';

/** Note whenever the served models differ between the sides. */
export function modelNote(t: TaskReport): string | undefined {
  const w = servedModels(t, 'without');
  const e = servedModels(t, 'with');
  if (!t.runs.length || w === e) return undefined;
  return `with-EVA side used the routed model ${e}; baseline used Claude Code's default ${w}; per-token comparison mixes prompt and model effects; rerun with --model <id> to isolate`;
}

export function statLine(key: string, c: { n: number; relativeSavingsPct: { mean: number; ci95?: [number, number] }; difference: { mean: number } } | undefined): string {
  if (!c) return `${key}: n/a (baseline not positive)`;
  const s = c.relativeSavingsPct;
  const ci = s.ci95 ? `95% CI ${s.ci95[0].toFixed(1)}% to ${s.ci95[1].toFixed(1)}%` : 'n=1: no confidence interval';
  return `${key}: paired difference (without - with) ${fmt(c.difference.mean, 4)}, relative savings ${s.mean.toFixed(1)}% (${ci}), n=${c.n}`;
}

export const hasRuns = (r: BuildReport): boolean => r.live && r.tasks.some((t) => t.runs.length);
