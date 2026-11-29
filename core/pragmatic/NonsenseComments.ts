/**
 * Commented-out code and task markers (TODO, FIXME, HACK, XXX), found from real comment trivia.
 * Rule "comment-parses-as-code": a run of standalone `//` lines (or one non-JSDoc block comment) is stripped of
 * its markers and parsed with ts.createSourceFile. It is code only when (a) the parse has zero syntax
 * diagnostics (sf.parseDiagnostics: the parser's own list, internal but stable; createProgram would add
 * semantic noise such as "cannot find name") and (b) at least one statement is a declaration, call written
 * without a space before "(", assignment, ++/--, new-with-args, return-with-value, if/for/while/try/throw/import/class.
 * The last non-empty line must also end in ; { } or ) (semicolon-less commented code is missed on purpose: it cannot be told from syntax examples).
 * Bare identifiers, labels ("Note: x"), property chains and lone break/continue never count.
 */

import ts from 'typescript';
import { lineOf, ownedLoc, type NonsenseFinding } from './NonsenseTypes.js';

const MAX_RUN = 200;
// Rule: a marker word counts at the start of a comment line ("// TODO fix") or anywhere when followed by ':' or '('.
// Prose such as "the TODO list" does not.
const MARKER = /^[\s/*]*(TODO|FIXME|HACK|XXX)\b|\b(TODO|FIXME|HACK|XXX)(?=[:(])/;

export interface Comment {
  range: ts.CommentRange;
  standalone: boolean;
}

export function collectComments(sf: ts.SourceFile): Comment[] {
  const seen = new Map<number, ts.CommentRange>();
  const add = (pos: number): void => {
    for (const r of ts.getLeadingCommentRanges(sf.text, pos) ?? []) seen.set(r.pos, r);
    for (const r of ts.getTrailingCommentRanges(sf.text, pos) ?? []) seen.set(r.pos, r);
  };
  const walk = (n: ts.Node): void => {
    add(n.getFullStart());
    add(n.getEnd());
    n.getChildren(sf).forEach(walk);
  };
  walk(sf);
  return [...seen.values()]
    .sort((a, b) => a.pos - b.pos)
    .map((range) => {
      const lineStart = sf.getPositionOfLineAndCharacter(lineOf(sf, range.pos) - 1, 0);
      return { range, standalone: sf.text.slice(lineStart, range.pos).trim() === '' };
    });
}

const stripLine = (l: string): string => l.replace(/^\s*\/\/+ ?/, '');
const stripBlock = (c: string): string =>
  c
    .replace(/^\/\*+/, '')
    .replace(/\*+\/$/, '')
    .split('\n')
    .map((l) => l.replace(/^\s*\* ?/, ''))
    .join('\n');

const isLicense = (text: string): boolean => /\b(copyright|licen[sc]e[ds]?|SPDX-License)\b/i.test(text.split('\n').slice(0, 3).join(' '));

const isAssignment = (k: ts.SyntaxKind): boolean => k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment;

function realExpression(e: ts.Expression): boolean {
  if (ts.isCallExpression(e)) return !e.typeArguments && e.expression.getEnd() === e.arguments.pos - 1;
  if (ts.isNewExpression(e)) return (e.arguments?.length ?? 0) > 0;
  if (ts.isBinaryExpression(e)) return isAssignment(e.operatorToken.kind);
  if (ts.isPrefixUnaryExpression(e) || ts.isPostfixUnaryExpression(e)) return e.operator === ts.SyntaxKind.PlusPlusToken || e.operator === ts.SyntaxKind.MinusMinusToken;
  return ts.isAwaitExpression(e) && realExpression(e.expression);
}

function realStatement(s: ts.Statement): boolean {
  if (ts.isExpressionStatement(s)) return realExpression(s.expression);
  if (ts.isReturnStatement(s)) return !!s.expression;
  if (ts.isVariableStatement(s)) return s.declarationList.declarations.every((d) => d.initializer);
  if (ts.isBlock(s) || ts.isEmptyStatement(s) || ts.isLabeledStatement(s) || ts.isBreakOrContinueStatement(s)) return false;
  return true;
}

/** True when `text` parses cleanly and contains at least one real statement. */
export function looksLikeCode(text: string): boolean {
  if (text.trim() === '') return false;
  const sf = ts.createSourceFile('c.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const diags = (sf as unknown as { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics;
  return diags.length === 0 && sf.statements.some((s) => realStatement(s));
}

interface Run {
  startLine: number;
  lines: string[];
  start: number;
  end: number;
}

function groupRuns(sf: ts.SourceFile, comments: Comment[]): Run[] {
  const runs: Run[] = [];
  let cur: Run | undefined;
  for (const { range, standalone } of comments) {
    const raw = sf.text.slice(range.pos, range.end);
    if (!standalone || /^\/(\/\/|\*[*!])/.test(raw)) {
      cur = undefined; // trailing, triple-slash directive, JSDoc or /*! banner
      continue;
    }
    const line = lineOf(sf, range.pos);
    if (range.kind === ts.SyntaxKind.MultiLineCommentTrivia) {
      runs.push({ startLine: line, lines: stripBlock(raw).split('\n'), start: range.pos, end: range.end });
      cur = undefined;
    } else if (cur && cur.startLine + cur.lines.length === line) {
      cur.lines.push(stripLine(raw));
      cur.end = range.end;
    } else {
      cur = { startLine: line, lines: [stripLine(raw)], start: range.pos, end: range.end };
      runs.push(cur);
    }
  }
  return runs;
}

/** Real commented-out code ends like code (; { } or )); a bare "// export { x } from './y'" is almost always a syntax example in prose. */
const endsLikeCode = (lines: string[]): boolean => /[;{})]\s*$/.test(lines.filter((l) => l.trim()).pop() ?? '');

/** First suffix of a block comment (dropping leading prose lines) that is code; returns how many leading lines to skip. */
function codeOffset(lines: string[]): number {
  if (lines.length > MAX_RUN || !endsLikeCode(lines)) return -1;
  for (let i = 0; i < lines.length; i++) if (looksLikeCode(lines.slice(i).join('\n'))) return i;
  return -1;
}

/** Runs longer than this only get the cheaper suffix search. */
const SLICE_SEARCH_MAX = 60;

/** Longest contiguous slice [i, j) of lines[from..to) that ends like code and parses as code. */
function longestCodeSlice(lines: string[], from: number, to: number): [number, number] | undefined {
  for (let len = to - from; len > 0; len--) {
    for (let i = from; i + len <= to; i++) {
      const slice = lines.slice(i, i + len);
      if (endsLikeCode(slice) && looksLikeCode(slice.join('\n'))) return [i, i + len];
    }
  }
  return undefined;
}

/** Every disjoint code slice in a run of // lines, so code followed or surrounded by prose comments is still found. */
function codeSlices(lines: string[], from = 0, to = lines.length): [number, number][] {
  if (to <= from) return [];
  if (lines.length > SLICE_SEARCH_MAX) {
    const skip = codeOffset(lines);
    return skip < 0 ? [] : [[skip, lines.length]];
  }
  const s = longestCodeSlice(lines, from, to);
  return s ? [...codeSlices(lines, from, s[0]), s, ...codeSlices(lines, s[1], to)] : [];
}

function finding(file: string, line: number, endLine: number, loc: number, first: string): NonsenseFinding {
  return { file, line, endLine, kind: 'commented-code', rule: 'comment-parses-as-code', detail: `${endLine - line + 1} line(s): ${first.trim().slice(0, 70)}`, loc };
}

export function commentedCode(sf: ts.SourceFile, file: string, comments: Comment[]): NonsenseFinding[] {
  const out: NonsenseFinding[] = [];
  for (const run of groupRuns(sf, comments)) {
    if (isLicense(run.lines.join('\n'))) continue;
    if (sf.text.startsWith('/*', run.start)) {
      const skip = codeOffset(run.lines);
      if (skip >= 0) out.push(finding(file, run.startLine, lineOf(sf, run.end), ownedLoc(sf, run.start, run.end), run.lines[skip]!));
      continue;
    }
    for (const [i, j] of codeSlices(run.lines)) out.push(finding(file, run.startLine + i, run.startLine + j - 1, j - i, run.lines[i]!));
  }
  return out;
}

export function markers(sf: ts.SourceFile, file: string, comments: Comment[]): NonsenseFinding[] {
  const out: NonsenseFinding[] = [];
  for (const { range } of comments) {
    let offset = range.pos;
    for (const text of sf.text.slice(range.pos, range.end).split('\n')) {
      const m = MARKER.exec(text);
      if (m) {
        const marker = (m[1] ?? m[2])!;
        const rest = text.slice(text.indexOf(marker)).replace(/\*\/\s*$/, '').trim();
        const line = lineOf(sf, offset);
        out.push({ file, line, endLine: line, kind: 'todo', rule: marker, detail: rest.slice(0, 100), loc: 0 });
      }
      offset += text.length + 1;
    }
  }
  return out;
}
