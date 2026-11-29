/** Deterministic split suggestions for oversized files (rules a, b) and hubs (d). */

import type { IndexedSymbol } from '../context/RepoIndexer.js';
import { OVERSIZED_FILE_LINES, OVERSIZED_SYMBOL_LINES, TOP_SYMBOLS, type Section, type SplitSuggestion, type SymbolSize } from './StructureTypes.js';

const clip = (t: string): string => (t.length > 60 ? `${t.slice(0, 57)}...` : t);
const RULE = /^(\s*)\/\/\s*[=\-#*]{3,}\s*$/;
const INLINE = /^(\s*)\/\/\s*[=\-#*]{3,}\s*(.+?)\s*[=\-#*]*\s*$/;
const NUMBERED = /^(\s*)\/\/\s*\d+[.)]\s+(\S.*)$/;
const PLAIN = /^\s*\/\/\s*(\S.*)$/;

/** Header at line index i: returns title and how many lines it spans, or null. */
function headerAt(lines: string[], i: number): { indent: number; title: string; span: number } | null {
  const line = lines[i]!;
  if (RULE.test(line)) {
    const mid = PLAIN.exec(lines[i + 1] ?? '');
    if (mid && RULE.test(lines[i + 2] ?? '')) return { indent: RULE.exec(line)![1]!.length, title: mid[1]!.trim(), span: 3 };
    return null;
  }
  const inl = INLINE.exec(line);
  if (inl) return { indent: inl[1]!.length, title: inl[2]!, span: 1 };
  const num = NUMBERED.exec(line);
  return num ? { indent: num[1]!.length, title: num[2]!.trim(), span: 1 } : null;
}

/** Section headers (`// ====`, `// === Title ===`, `// 1. Title`) within [from, to] (1-based), optionally at indent 0 only. */
export function findSections(lines: string[], from: number, to: number, topLevelOnly: boolean): Section[] {
  const heads: { title: string; line: number }[] = [];
  for (let i = from - 1; i < Math.min(to, lines.length); i++) {
    const h = headerAt(lines, i);
    if (!h) continue;
    if (!topLevelOnly || h.indent === 0) heads.push({ title: h.title, line: i + 1 });
    i += h.span - 1;
  }
  return heads.map((h, k) => ({ title: h.title, startLine: h.line, endLine: k + 1 < heads.length ? heads[k + 1]!.line - 1 : to }));
}

export const sizeOf = (s: IndexedSymbol): SymbolSize => ({ name: s.name, kind: s.kind, startLine: s.startLine, endLine: s.endLine, lines: s.endLine - s.startLine + 1 });

/** Symbols not strictly contained in another symbol. */
export function topLevel(symbols: IndexedSymbol[]): IndexedSymbol[] {
  return symbols.filter((s) => !symbols.some((o) => o !== s && o.startLine <= s.startLine && o.endLine >= s.endLine && (o.startLine < s.startLine || o.endLine > s.endLine)));
}

const bySize = (a: SymbolSize, b: SymbolSize): number => b.lines - a.lines || a.startLine - b.startLine;

export const topSymbols = (symbols: IndexedSymbol[]): SymbolSize[] => topLevel(symbols).map(sizeOf).sort(bySize).slice(0, TOP_SYMBOLS);

/** Callable symbols (function/method/variable) over the size limit; classes are containers, so their methods are listed instead. */
export const bigSymbols = (symbols: IndexedSymbol[]): SymbolSize[] =>
  symbols.filter((s) => s.kind !== 'class' && s.kind !== 'interface' && s.kind !== 'type').map(sizeOf).filter((s) => s.lines > OVERSIZED_SYMBOL_LINES).sort(bySize);

/** Rule (a), section variant: one module per section comment. */
function sectionSuggestion(file: string, sections: Section[]): SplitSuggestion {
  const parts = sections.map((s) => `"${clip(s.title)}" (lines ${s.startLine}-${s.endLine}, ${s.endLine - s.startLine + 1} lines)`);
  return { rule: 'sections', file, text: `rule (a) section comments: split ${file} into ${sections.length} modules, one per section: ${parts.join('; ')}` };
}

/** Top-level symbols; one over the file limit (a big class) is replaced by its own members. */
function splitUnits(symbols: IndexedSymbol[]): IndexedSymbol[] {
  const units = topLevel(symbols).flatMap((s) => {
    if (s.endLine - s.startLine + 1 <= OVERSIZED_FILE_LINES) return [s];
    const inner = topLevel(symbols.filter((o) => o !== s && o.startLine >= s.startLine && o.endLine <= s.endLine));
    return inner.length ? inner : [s];
  });
  return units.sort((a, b) => a.startLine - b.startLine);
}

/** Rule (a), fallback: contiguous groups of top-level symbols, each at most OVERSIZED_FILE_LINES lines. */
function groupSuggestion(file: string, symbols: IndexedSymbol[]): SplitSuggestion {
  const groups: IndexedSymbol[][] = [];
  for (const s of splitUnits(symbols)) {
    const cur = groups[groups.length - 1];
    if (cur && s.endLine - cur[0]!.startLine + 1 <= OVERSIZED_FILE_LINES) cur.push(s);
    else groups.push([s]);
  }
  const parts = groups.map((g) => `[${g.map((s) => s.name).join(', ')}] (lines ${g[0]!.startLine}-${g[g.length - 1]!.endLine})`);
  return { rule: 'symbol-groups', file, text: `rule (a) contiguous symbol groups (<=${OVERSIZED_FILE_LINES} lines each): ${groups.length} groups: ${parts.join('; ')}` };
}

/** Rule (b): a single oversized function. */
function functionSuggestion(file: string, lines: string[], s: SymbolSize): SplitSuggestion {
  const secs = findSections(lines, s.startLine, s.endLine, false);
  const inner = secs.length ? `; section comments inside: ${secs.map((x) => `"${clip(x.title)}" (${x.startLine}-${x.endLine})`).join(', ')}` : '; no section comments inside';
  return { rule: 'split-function', file, text: `rule (b) split this function: ${s.name} is ${s.lines} lines (${s.startLine}-${s.endLine})${inner}` };
}

export function suggestSplits(file: string, text: string, symbols: IndexedSymbol[], fileLines: number): SplitSuggestion[] {
  const lines = text.split('\n');
  const out: SplitSuggestion[] = [];
  if (fileLines > OVERSIZED_FILE_LINES) {
    const secs = findSections(lines, 1, fileLines, true);
    out.push(secs.length >= 2 ? sectionSuggestion(file, secs) : groupSuggestion(file, symbols));
  }
  for (const s of bigSymbols(symbols)) out.push(functionSuggestion(file, lines, s));
  return out;
}
