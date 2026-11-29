/**
 * Duplicate-code detection: normalized sliding windows of identical lines across (and within) files.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { isTestPath, listSourceFiles } from './RepoFiles.js';

export interface DuplicateOccurrence {
  file: string;
  /** 1-based first line in the original file. */
  start: number;
  end: number;
}

export interface DuplicateBlock {
  /** Normalized (non-blank, non-comment) lines in the duplicated block. */
  lines: number;
  occurrences: DuplicateOccurrence[];
}

export interface DuplicateReport {
  blocks: DuplicateBlock[];
  /** Non-blank, non-comment lines in second-and-later copies of any block (unique lines: removable by consolidating copies). */
  duplicatedLoc: number;
  filesAnalyzed: number;
  ms: number;
}

export interface DuplicateOptions {
  minLines?: number;
  includeTests?: boolean;
  files?: string[];
}

interface Kept {
  text: string;
  line: number;
}

function normalize(code: string): Kept[] {
  const out: Kept[] = [];
  let inBlock = false;
  code.split('\n').forEach((raw, i) => {
    const t = raw.trim().replace(/\s+/g, ' ');
    if (inBlock) {
      if (t.includes('*/')) inBlock = false;
      return;
    }
    if (!t || t.startsWith('//')) return;
    if (t.startsWith('/*')) {
      if (!t.includes('*/')) inBlock = true;
      return;
    }
    if (t.startsWith('*')) return;
    out.push({ text: t, line: i + 1 });
  });
  return out;
}

// windows made only of imports or bracket/punctuation lines are boilerplate, not duplication worth reporting
const trivial = (w: Kept[]): boolean => w.every((k) => k.text.length <= 3 || /^(import |export \{|\} from )/.test(k.text));

export function findDuplicates(repoRoot: string, opts: DuplicateOptions = {}): DuplicateReport {
  const t0 = Date.now();
  const root = path.resolve(repoRoot);
  const N = opts.minLines ?? 6;
  const rels = (opts.files ?? listSourceFiles(root)).filter((f) => opts.includeTests || !isTestPath(f));
  const kept = rels.map((f) => normalize(fs.readFileSync(path.join(root, f), 'utf-8')));

  const windows = new Map<string, Array<[number, number]>>();
  kept.forEach((lines, fi) => {
    for (let i = 0; i + N <= lines.length; i++) {
      const w = lines.slice(i, i + N);
      if (trivial(w)) continue;
      const key = w.map((k) => k.text).join('\n');
      const list = windows.get(key) ?? [];
      list.push([fi, i]);
      windows.set(key, list);
    }
  });

  const covered = kept.map((l) => new Array<boolean>(l.length).fill(false));
  const blocks: DuplicateBlock[] = [];
  const extra = new Set<string>(); // lines in non-first copies, deduped so overlapping blocks are not double counted
  for (let fi = 0; fi < kept.length; fi++) {
    for (let i = 0; i + N <= kept[fi]!.length; i++) {
      if (covered[fi]![i]) continue;
      const key = kept[fi]!.slice(i, i + N).map((k) => k.text).join('\n');
      let occs = (windows.get(key) ?? []).filter(([f, s]) => !(f === fi && Math.abs(s - i) < N && s !== i));
      if (occs.length < 2) continue;
      let len = N;
      for (;;) {
        const nextText = kept[fi]![i + len]?.text;
        const next = nextText === undefined ? [] : occs.filter(([f, s]) => kept[f]![s + len]?.text === nextText);
        if (next.length < 2) break;
        occs = next;
        len++;
      }
      for (const [f, s] of occs) for (let k = s; k <= s + len - N; k++) covered[f]![k] = true;
      occs.slice(1).forEach(([f, s]) => kept[f]!.slice(s, s + len).forEach((k) => extra.add(`${f}:${k.line}`)));
      blocks.push({
        lines: len,
        occurrences: occs.map(([f, s]) => ({ file: rels[f]!, start: kept[f]![s]!.line, end: kept[f]![s + len - 1]!.line })),
      });
    }
  }
  blocks.sort((a, b) => b.lines * (b.occurrences.length - 1) - a.lines * (a.occurrences.length - 1));
  return {
    blocks,
    duplicatedLoc: extra.size,
    filesAnalyzed: rels.length,
    ms: Date.now() - t0,
  };
}
