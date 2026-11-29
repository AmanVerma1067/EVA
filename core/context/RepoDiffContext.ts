/**
 * EVA diff context (Phase 18): the changed hunks vs HEAD, the smallest symbols enclosing each change, and the
 * relevant lines of failing test output, packed into a token budget. Token numbers are ESTIMATES.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { estimateTokens, fence, indexRepo, Sources, textSize, type ContextItem, type DiffContextResult, type IndexedFile, type IndexedSymbol, type IndexOptions } from './RepoIndexer.js';

function git(root: string, args: string[]): string {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
}

const FAIL_RE = /error|fail|✗|×|expected|received|assert|\bat .*:\d+|FAIL|Cannot|TypeError|ReferenceError/i;

function trimFailure(out: string, maxTokens: number): string {
  const lines = out.split('\n');
  const keep = new Set<number>();
  lines.forEach((l, i) => {
    if (FAIL_RE.test(l)) for (let j = Math.max(0, i - 1); j <= Math.min(lines.length - 1, i + 1); j++) keep.add(j);
  });
  const picked: string[] = [];
  let tokens = 0;
  for (const i of [...keep].sort((a, b) => a - b)) {
    const c = estimateTokens(lines[i]) + 1;
    if (tokens + c > maxTokens) break;
    picked.push(lines[i]);
    tokens += c;
  }
  return picked.join('\n');
}

interface FileChange {
  hunks: string[];
  lines: Set<number>;
}

/** Appends one body line of a hunk to the file's change record; returns the next new-side line number. */
function recordHunkLine(cur: FileChange, line: string, newLine: number): number {
  cur.hunks[cur.hunks.length - 1] += '\n' + line;
  if (line.startsWith('+')) {
    cur.lines.add(newLine);
    return newLine + 1;
  }
  if (line.startsWith('-')) {
    cur.lines.add(newLine); // deletion: attribute to the line now at that position
    return newLine;
  }
  return newLine + 1;
}

/** Parses a unified diff into per-file raw hunks plus the changed new-side line numbers. */
function parseUnifiedDiff(diff: string): Map<string, FileChange> {
  const changed = new Map<string, FileChange>();
  let cur: FileChange | undefined;
  let newLine = 0;
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git')) {
      cur = undefined;
    } else if (line.startsWith('+++ ')) {
      const p = line.slice(4);
      cur = p === '/dev/null' ? undefined : { hunks: [], lines: new Set() };
      if (cur) changed.set(p.replace(/^b\//, ''), cur);
    } else if (cur && line.startsWith('@@')) {
      newLine = Number(/\+(\d+)/.exec(line)?.[1] ?? 0);
      cur.hunks.push(line);
    } else if (cur?.hunks.length) {
      newLine = recordHunkLine(cur, line, newLine);
    }
  }
  return changed;
}

/** The smallest symbol enclosing each changed line (methods beat their class). */
function enclosingSymbols(f: IndexedFile, lines: Set<number>): IndexedSymbol[] {
  const enclosing = new Map<string, IndexedSymbol>();
  for (const ln of lines) {
    const best = f.symbols.filter((s) => s.startLine <= ln && s.endLine >= ln).sort((a, b) => a.endLine - a.startLine - (b.endLine - b.startLine))[0];
    if (best) enclosing.set(best.name, best);
  }
  return [...enclosing.values()];
}

/** Exact size of a changed file's full content on disk (0 for a deleted file). */
function changedFileSize(root: string, rel: string): { chars: number; lines: number } {
  const abs = path.join(root, rel);
  return fs.existsSync(abs) ? textSize(fs.readFileSync(abs, 'utf-8')) : { chars: 0, lines: 0 };
}

/** The "Failing output" block (relevant lines only) and its line count, or undefined when there is nothing to show. */
function failureBlock(failingOutput: string | undefined, budget: number): { block: string; lines: number } | undefined {
  if (!failingOutput?.trim()) return undefined;
  const body = trimFailure(failingOutput, Math.max(200, Math.floor(budget * 0.2)));
  return body ? { block: `\n## Failing output (relevant lines only)\n\`\`\`\n${body}\n\`\`\`\n`, lines: body.split('\n').length } : undefined;
}

export function buildDiffContext(repoRoot: string, opts: IndexOptions & { failingOutput?: string; budgetTokens?: number } = {}): DiffContextResult {
  const t0 = Date.now();
  const budget = opts.budgetTokens ?? 8000;
  const root = path.resolve(repoRoot);
  const index = indexRepo(root, opts);
  const t1 = Date.now();
  const byPath = new Map(index.files.map((f) => [f.path, f]));
  const src = new Sources(root);
  const changed = parseUnifiedDiff(git(root, ['diff', 'HEAD', '-U3', '--no-color']));

  const items: ContextItem[] = [];
  const parts: string[] = ['# EVA diff context\n'];
  let used = estimateTokens(parts[0]);
  let changedFilesChars = 0;
  let changedFilesLines = 0;
  const add = (block: string): boolean => {
    const c = estimateTokens(block);
    if (used + c > budget) return false;
    parts.push(block);
    used += c;
    return true;
  };

  for (const [rel, info] of changed) {
    const f = byPath.get(rel);
    const size = changedFileSize(root, rel);
    changedFilesChars += size.chars;
    changedFilesLines += size.lines;
    const hunkBlock = `\n### diff ${rel}\n\`\`\`diff\n${info.hunks.join('\n')}\n\`\`\`\n`;
    if (add(hunkBlock) && info.lines.size) items.push({ path: rel, kind: 'diff', lines: [Math.min(...info.lines), Math.max(...info.lines)], score: 1 });
    if (!f) continue;
    for (const sym of enclosingSymbols(f, info.lines)) {
      const block = `\n### ${rel}:${sym.startLine}-${sym.endLine} \`${sym.name}\` (enclosing changed code)\n${fence(rel, src.slice(rel, sym.startLine, sym.endLine))}\n`;
      if (add(block)) items.push({ path: rel, symbol: sym.name, kind: 'full', lines: [sym.startLine, sym.endLine], score: 1 });
    }
  }

  const failure = failureBlock(opts.failingOutput, budget);
  if (failure && add(failure.block)) items.push({ path: '(failing output)', kind: 'failure', lines: [1, failure.lines], score: 1 });

  const text = parts.join('');
  const t2 = Date.now();
  return {
    text,
    ...textSize(text),
    items,
    timings: { indexMs: index.indexMs, rankMs: t2 - t1, totalMs: t2 - t0 },
    cache: index.cache,
    changedFilesChars,
    changedFilesLines,
    changedFiles: [...changed.keys()],
  };
}
