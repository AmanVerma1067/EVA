/** Shared types and line helpers for the nonsense finder (commented-out code, stubs, unreachable code, ...). */

import ts from 'typescript';

export type NonsenseKind = 'commented-code' | 'todo' | 'unreachable' | 'debugger' | 'constant-condition' | 'stub' | 'inline-noop' | 'console';

export const NONSENSE_KINDS: readonly NonsenseKind[] = ['commented-code', 'todo', 'unreachable', 'debugger', 'constant-condition', 'stub', 'inline-noop', 'console'];

/** Kinds that block the quality gate when a change introduces them. */
export const BLOCKING_KINDS: readonly NonsenseKind[] = ['commented-code', 'unreachable', 'debugger', 'constant-condition'];

export interface NonsenseFinding {
  file: string;
  line: number;
  endLine: number;
  kind: NonsenseKind;
  /** The exact rule that produced the finding (e.g. TS7027, stub-empty-body, TODO). */
  rule: string;
  detail: string;
  /** Lines that disappear if the finding is deleted (0 when the span shares lines with other code). */
  loc: number;
}

export const lineOf = (sf: ts.SourceFile, pos: number): number => sf.getLineAndCharacterOfPosition(pos).line + 1;

/** Number of lines [start,end) occupies when nothing else shares its first or last line, else 0. */
export function ownedLoc(sf: ts.SourceFile, start: number, end: number): number {
  const first = lineOf(sf, start);
  const last = lineOf(sf, end);
  const starts = sf.getLineStarts();
  const before = sf.text.slice(starts[first - 1]!, start);
  const after = sf.text.slice(end, last < starts.length ? starts[last] : sf.text.length);
  return before.trim() === '' && after.trim() === '' ? last - first + 1 : 0;
}
