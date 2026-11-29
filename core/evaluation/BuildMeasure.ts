/**
 * Exact measurements over a generated directory (it started empty, so every file is counted).
 * Nothing is executed unless `runTests` is set (then only `node --test` for a dir that has a test file).
 */

import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { countLines } from '../context/textStats.js';
import { loadInstructions } from '../instructions/InstructionLibrary.js';
import { scanSlop } from '../instructions/Unslop.js';
import { CodeReviewAuditor } from '../pragmatic/CodeReviewAuditor.js';

/** `node --test` result; counts come from the TAP summary lines (`# tests N`, `# pass N`, `# fail N`), undefined when absent. */
export interface TestRun { executed: true; exitCode: number | null; passed: boolean; tests?: number; pass?: number; fail?: number }
export interface DirMetrics {
  files: string[];
  fileCount: number;
  totalLines: number;
  totalChars: number;
  linesByExt: Record<string, number>;
  externalUrls: number;
  cdnUrls: string[];
  dependencies: number;
  readme: boolean;
  gitignore: boolean;
  testFile: boolean;
  inlineHandlers: number;
  semanticElements: number;
  slop: string[];
  /** Average CodeReviewAuditor score over .js/.ts/.mjs files; undefined = n/a (no such files). */
  reviewScore?: number;
  tests?: TestRun;
}

const CODE_EXT = /\.(?:js|ts|mjs)$/i;
const URL_RE = /https?:\/\/[^\s"'<>)]+/gi;
const CDN_RE = /cdn|unpkg|jsdelivr|googleapis/i;

function walk(dir: string, root: string, out: string[]): void {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, root, out);
    else out.push(path.relative(root, abs));
  }
}

const isText = (buf: Buffer): boolean => !buf.subarray(0, 8000).includes(0);
const extOf = (f: string): string => path.extname(f).toLowerCase() || '(none)';
const count = (text: string, re: RegExp): number => (text.match(re) ?? []).length;

function declaredDeps(dir: string): number {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf-8')) as Record<string, unknown>;
    const n = (k: string): number => (pkg[k] && typeof pkg[k] === 'object' ? Object.keys(pkg[k] as object).length : 0);
    return n('dependencies') + n('devDependencies');
  } catch {
    return 0;
  }
}

async function reviewAverage(dir: string, files: string[]): Promise<number | undefined> {
  const code = files.filter((f) => CODE_EXT.test(f));
  if (!code.length) return undefined;
  const auditor = new CodeReviewAuditor({ workspaceRoot: dir });
  const scores = await Promise.all(code.map(async (f) => (await auditor.auditFile(path.join(dir, f))).score));
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

function slopFindings(dir: string): string[] {
  const phrases = loadInstructions().instructions.flatMap((i) => i.bannedPhrases);
  return scanSlop([dir], phrases).findings.map((f) => `${path.relative(dir, f.file)}:${f.line} "${f.phrase}"`);
}

export function runNodeTests(dir: string): TestRun {
  const r = spawnSync('node', ['--test', '--test-reporter=tap'], { cwd: dir, timeout: 60_000, encoding: 'utf-8' });
  const tap = (k: string): number | undefined => {
    const m = new RegExp(`^# ${k} (\\d+)\\s*$`, 'm').exec(r.stdout ?? '');
    return m ? Number(m[1]) : undefined;
  };
  return { executed: true, exitCode: r.status, passed: r.status === 0, tests: tap('tests'), pass: tap('pass'), fail: tap('fail') };
}

interface TextTotals { lines: number; chars: number; byExt: Record<string, number>; urls: string[]; handlers: number; semantic: number }

function readTotals(dir: string, files: string[]): TextTotals {
  const t: TextTotals = { lines: 0, chars: 0, byExt: {}, urls: [], handlers: 0, semantic: 0 };
  for (const f of files) {
    const buf = fs.readFileSync(path.join(dir, f));
    if (!isText(buf)) continue;
    const text = buf.toString('utf-8');
    const ext = extOf(f);
    const lines = countLines(text);
    t.lines += lines;
    t.chars += text.length;
    t.byExt[ext] = (t.byExt[ext] ?? 0) + lines;
    if (/^\.(?:html|js|css)$/.test(ext)) t.urls.push(...(text.match(URL_RE) ?? []));
    if (ext === '.html') {
      t.handlers += count(text, /\son[a-z]+\s*=/gi);
      t.semantic += count(text, /<(?:nav|main|button|label)\b/gi);
    }
  }
  return t;
}

export async function measureDir(dir: string, opts: { runTests?: boolean } = {}): Promise<DirMetrics> {
  const found: string[] = [];
  walk(dir, dir, found);
  const files = found.sort();
  const t = readTotals(dir, files);
  const testFile = files.some((f) => /test|spec/i.test(path.basename(f)));
  return {
    files,
    fileCount: files.length,
    totalLines: t.lines,
    totalChars: t.chars,
    linesByExt: t.byExt,
    externalUrls: t.urls.length,
    cdnUrls: t.urls.filter((u) => CDN_RE.test(u.split('/')[2] ?? '')),
    dependencies: declaredDeps(dir),
    readme: files.some((f) => /^readme/i.test(path.basename(f))),
    gitignore: files.some((f) => path.basename(f) === '.gitignore'),
    testFile,
    inlineHandlers: t.handlers,
    semanticElements: t.semantic,
    slop: slopFindings(dir),
    reviewScore: await reviewAverage(dir, files),
    ...(opts.runTests && testFile ? { tests: runNodeTests(dir) } : {}),
  };
}
