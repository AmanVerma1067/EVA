/**
 * `eva nonsense`: code that should not be in a professional repo. Complements deadcode/dupes/review/unslop.
 * Rules (each finding carries its rule id): commented-out code and TODO markers (NonsenseComments.ts),
 * TS7027 unreachable code (checker, allowUnreachableCode:false), debugger statements, literal conditions,
 * stub functions, inline no-op callbacks and object-literal members, console.log/debug outside CLI paths.
 */

import * as path from 'node:path';
import ts from 'typescript';
import { collectComments, commentedCode, markers } from './NonsenseComments.js';
import { BLOCKING_KINDS, NONSENSE_KINDS, lineOf, ownedLoc, type NonsenseFinding, type NonsenseKind } from './NonsenseTypes.js';
import { isTestPath, listSourceFiles } from './RepoFiles.js';

export type { NonsenseFinding, NonsenseKind } from './NonsenseTypes.js';

export interface NonsenseOptions {
  includeTests?: boolean;
  onlyFiles?: string[];
  /** repo-relative file -> text to analyze instead of the working-tree content (used to compare against HEAD). */
  overrides?: Map<string, string>;
}

export interface NonsenseReport {
  findings: NonsenseFinding[];
  byKind: Record<NonsenseKind, { count: number; loc: number }>;
  /** Exact marker counts (TODO/FIXME/HACK/XXX). */
  markers: Record<string, number>;
  filesAnalyzed: number;
  ms: number;
}

const CLI_PATH = /^(src\/(cli|index|server)\.[cm]?[jt]sx?|(scripts|bin)\/.*|(.*\/)?[^/]*Cli\.[cm]?[jt]sx?)$/;
const NOT_IMPLEMENTED = /not\s*(yet\s*)?(implemented|supported)|\btodo\b|unimplemented|\bstub\b/i;

function programOptions(root: string, hasJs: boolean): ts.CompilerOptions {
  let options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext };
  const cfgPath = ts.findConfigFile(root, ts.sys.fileExists, 'tsconfig.json');
  const cfg = cfgPath ? ts.readConfigFile(cfgPath, ts.sys.readFile) : undefined;
  if (cfgPath && cfg && !cfg.error) options = ts.parseJsonConfigFileContent(cfg.config, ts.sys, path.dirname(cfgPath)).options;
  return { ...options, allowUnreachableCode: false, noEmit: true, skipLibCheck: true, allowJs: hasJs, declaration: false, composite: false, incremental: false, rootDir: undefined, outDir: undefined, tsBuildInfoFile: undefined };
}

function makeProgram(root: string, rels: string[], overrides: Map<string, string> | undefined): ts.Program {
  const options = programOptions(root, rels.some((f) => !/\.[cm]?tsx?$/.test(f)));
  const host = ts.createCompilerHost(options, true);
  const over = new Map([...(overrides ?? [])].map(([f, t]) => [path.join(root, f), t]));
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, lang, ...rest) => {
    const text = over.get(path.resolve(name));
    return text === undefined ? getSourceFile(name, lang, ...rest) : ts.createSourceFile(name, text, lang, true);
  };
  return ts.createProgram(rels.map((f) => path.join(root, f)), options, host);
}

function make(sf: ts.SourceFile, file: string, node: ts.Node, kind: NonsenseKind, rule: string, detail: string, deletable: ts.Node | undefined = node): NonsenseFinding {
  const start = node.getStart(sf);
  return {
    file,
    line: lineOf(sf, start),
    endLine: lineOf(sf, node.getEnd()),
    kind,
    rule,
    detail,
    loc: deletable ? ownedLoc(sf, deletable.getStart(sf), deletable.getEnd()) : 0,
  };
}

// ---------- literal conditions ----------

const boolLit = (e: ts.Expression): boolean | undefined => (e.kind === ts.SyntaxKind.TrueKeyword ? true : e.kind === ts.SyntaxKind.FalseKeyword ? false : undefined);

function constantCondition(sf: ts.SourceFile, file: string, n: ts.Node): NonsenseFinding | undefined {
  if (ts.isIfStatement(n) || ts.isWhileStatement(n) || ts.isConditionalExpression(n)) {
    const cond = ts.isConditionalExpression(n) ? n.condition : n.expression;
    const v = boolLit(cond);
    if (v === undefined || (ts.isWhileStatement(n) && v)) return undefined; // while (true) is an idiom
    const rule = ts.isIfStatement(n) ? 'if-literal-condition' : ts.isWhileStatement(n) ? 'while-false' : 'ternary-literal-condition';
    const whole = v === false && !(ts.isIfStatement(n) && n.elseStatement) && !ts.isConditionalExpression(n);
    return make(sf, file, n, 'constant-condition', rule, `condition is always ${v}: ${n.getText(sf).split('\n')[0]!.slice(0, 60)}`, whole ? n : undefined);
  }
  if (ts.isBinaryExpression(n) && (n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || n.operatorToken.kind === ts.SyntaxKind.BarBarToken)) {
    const and = n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken;
    const hit = [n.left, n.right].map(boolLit).find((v) => v === !and);
    if (hit === undefined) return undefined;
    return make(sf, file, n, 'constant-condition', and ? 'and-false-operand' : 'or-true-operand', `${and ? '&&' : '||'} with literal ${hit} operand makes the expression constant`, undefined);
  }
  return undefined;
}

// ---------- stubs ----------

function isLiteral(e: ts.Expression): boolean {
  if (ts.isPrefixUnaryExpression(e)) return e.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(e.operand);
  if (ts.isArrayLiteralExpression(e)) return e.elements.length === 0;
  if (ts.isObjectLiteralExpression(e)) return e.properties.length === 0;
  if (ts.isIdentifier(e)) return e.text === 'undefined';
  if (ts.isStringLiteralLike(e)) return e.text.length <= 40 && !e.text.includes('\n'); // a long constant (HTML page, prompt) is data, not a placeholder
  return [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword, ts.SyntaxKind.NumericLiteral].includes(e.kind);
}

function isNotImplementedThrow(s: ts.ThrowStatement): boolean {
  const e = s.expression;
  if (!ts.isNewExpression(e) || !ts.isIdentifier(e.expression) || !/Error$/.test(e.expression.text)) return false;
  const arg = e.arguments?.[0];
  return arg !== undefined && ts.isStringLiteralLike(arg) && NOT_IMPLEMENTED.test(arg.text);
}

function stubRule(sf: ts.SourceFile, fn: ts.FunctionLikeDeclaration): string | undefined {
  const b = fn.body;
  if (!b) return undefined;
  if (!ts.isBlock(b)) return isLiteral(b) ? 'stub-return-literal' : undefined;
  if (b.statements.length === 0) return sf.text.slice(b.getStart(sf) + 1, b.end - 1).trim() === '' ? 'stub-empty-body' : undefined; // a comment explains the no-op
  const s = b.statements[0]!;
  if (b.statements.length > 1) return undefined;
  if (ts.isReturnStatement(s)) return !s.expression ? 'stub-empty-body' : isLiteral(s.expression) ? 'stub-return-literal' : undefined;
  return ts.isThrowStatement(s) && isNotImplementedThrow(s) ? 'stub-throw-not-implemented' : undefined;
}

function deletableOf(fn: ts.Node): ts.Node | undefined {
  const p = fn.parent;
  if (ts.isVariableDeclaration(p) && ts.isVariableDeclarationList(p.parent) && p.parent.declarations.length === 1 && ts.isVariableStatement(p.parent.parent)) return p.parent.parent;
  if (ts.isPropertyAssignment(p)) return p;
  return ts.isFunctionDeclaration(fn) || ts.isMethodDeclaration(fn) || ts.isGetAccessor(fn) || ts.isSetAccessor(fn) ? fn : undefined;
}

const isFnNode = (n: ts.Node): n is ts.FunctionLikeDeclaration =>
  ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isGetAccessor(n) || ts.isSetAccessor(n);

/** Function used as a value inside an expression (`x ?? (() => {})`, `a = function () {}`, `c ? f : g`, default parameter, class field): a default, not a declaration. */
function isValueExpression(p: ts.Node): boolean {
  const q = ts.isParenthesizedExpression(p) ? p.parent : p;
  return ts.isBinaryExpression(q) || ts.isConditionalExpression(q) || ts.isParameter(q) || ts.isPropertyDeclaration(q);
}

function stubFinding(sf: ts.SourceFile, file: string, n: ts.Node): NonsenseFinding | undefined {
  if (!isFnNode(n) || ts.isGetAccessor(n) || ts.isSetAccessor(n)) return undefined; // accessors returning a constant are intentional
  const rule = stubRule(sf, n);
  const p = n.parent;
  if (!rule || (ts.isMethodDeclaration(n) && ts.isClassLike(p) && p.heritageClauses)) return undefined; // overrides/implementations of a base are intentional
  const callback = (ts.isCallExpression(p) || ts.isNewExpression(p)) && (p.arguments ?? ([] as ts.Expression[])).includes(n as ts.Expression);
  if (callback) return make(sf, file, n, 'inline-noop', rule, `callback passed to ${p.expression.getText(sf).slice(0, 40)}`, undefined);
  if (isValueExpression(p)) return make(sf, file, n, 'inline-noop', rule, 'default/placeholder value in an expression', undefined);
  // members of object literals usually implement an interface (hosts, handlers, mocks): intentional, reported with the callbacks
  if (ts.isObjectLiteralExpression(p) || (ts.isPropertyAssignment(p) && ts.isObjectLiteralExpression(p.parent))) return make(sf, file, n, 'inline-noop', rule, 'object-literal member', undefined);
  const name = (ts.isFunctionExpression(n) || ts.isArrowFunction(n) ? (p as { name?: ts.Node }).name : n.name)?.getText(sf) ?? '(anonymous)';
  const target = deletableOf(n);
  return { ...make(sf, file, target ?? n, 'stub', rule, `${name}: ${rule.replace('stub-', '').replace(/-/g, ' ')}`, target) };
}

// ---------- console / debugger ----------

function consoleFinding(sf: ts.SourceFile, file: string, n: ts.Node): NonsenseFinding | undefined {
  if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression)) return undefined;
  const { expression: obj, name } = n.expression;
  if (!ts.isIdentifier(obj) || obj.text !== 'console' || (name.text !== 'log' && name.text !== 'debug')) return undefined;
  const stmt = ts.isExpressionStatement(n.parent) ? n.parent : undefined;
  return make(sf, file, n, 'console', `console.${name.text}`, n.getText(sf).split('\n')[0]!.slice(0, 70), stmt);
}

function nodeFinding(sf: ts.SourceFile, file: string, n: ts.Node, isCli: boolean): NonsenseFinding[] {
  if (n.kind === ts.SyntaxKind.DebuggerStatement) return [make(sf, file, n, 'debugger', 'debugger-statement', 'debugger statement')];
  const found = [constantCondition(sf, file, n), stubFinding(sf, file, n), isCli ? undefined : consoleFinding(sf, file, n)];
  return found.filter((f): f is NonsenseFinding => f !== undefined);
}

function analyzeFile(sf: ts.SourceFile, file: string): NonsenseFinding[] {
  const out: NonsenseFinding[] = [];
  const isCli = CLI_PATH.test(file);
  const visit = (n: ts.Node): void => {
    out.push(...nodeFinding(sf, file, n, isCli));
    ts.forEachChild(n, visit);
  };
  visit(sf);
  const comments = collectComments(sf);
  return [...out, ...commentedCode(sf, file, comments), ...markers(sf, file, comments)];
}

function unreachable(program: ts.Program, sf: ts.SourceFile, file: string): NonsenseFinding[] {
  return program
    .getSemanticDiagnostics(sf)
    .filter((d) => d.code === 7027 && d.start !== undefined)
    .map((d) => {
      const end = d.start! + (d.length ?? 0);
      const line = lineOf(sf, d.start!);
      const endLine = lineOf(sf, end);
      return { file, line, endLine, kind: 'unreachable' as const, rule: 'TS7027', detail: `unreachable code (${endLine - line + 1} line(s))`, loc: ownedLoc(sf, d.start!, end) };
    });
}

export function findNonsense(repoRoot: string, opts: NonsenseOptions = {}): NonsenseReport {
  const t0 = Date.now();
  const root = path.resolve(repoRoot);
  const only = opts.onlyFiles ? new Set(opts.onlyFiles) : undefined;
  const rels = listSourceFiles(root).filter((f) => (opts.includeTests || !isTestPath(f)) && (!only || only.has(f)));
  const program = makeProgram(root, rels, opts.overrides);
  const findings: NonsenseFinding[] = [];
  for (const rel of rels) {
    const sf = program.getSourceFile(path.join(root, rel));
    if (sf) findings.push(...analyzeFile(sf, rel), ...unreachable(program, sf, rel));
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  return { findings, byKind: tally(findings), markers: markerCounts(findings), filesAnalyzed: rels.length, ms: Date.now() - t0 };
}

function tally(findings: NonsenseFinding[]): NonsenseReport['byKind'] {
  const byKind = Object.fromEntries(NONSENSE_KINDS.map((k: NonsenseKind) => [k, { count: 0, loc: 0 }])) as NonsenseReport['byKind'];
  for (const f of findings) {
    byKind[f.kind].count++;
    byKind[f.kind].loc += f.loc;
  }
  return byKind;
}

function markerCounts(findings: NonsenseFinding[]): Record<string, number> {
  const out: Record<string, number> = { TODO: 0, FIXME: 0, HACK: 0, XXX: 0 };
  for (const f of findings) if (f.kind === 'todo') out[f.rule]!++;
  return out;
}

/** Blocking-kind findings in `files` that exceed what `head(file)` already had (clean-as-you-code). */
export function findIntroducedNonsense(root: string, files: string[], head: (file: string) => string | undefined): { introduced: NonsenseFinding[]; current: NonsenseReport } {
  const heads = new Map<string, string>();
  for (const f of files) {
    const t = head(f);
    if (t !== undefined) heads.set(f, t);
  }
  const current = findNonsense(root, { onlyFiles: files });
  const base = heads.size ? findNonsense(root, { onlyFiles: [...heads.keys()], overrides: heads }) : undefined;
  const key = (f: NonsenseFinding): string => `${f.file}\0${f.kind}`;
  const before = new Map<string, number>();
  for (const f of base?.findings ?? []) before.set(key(f), (before.get(key(f)) ?? 0) + 1);
  const now = new Map<string, NonsenseFinding[]>();
  for (const f of current.findings.filter((x) => BLOCKING_KINDS.includes(x.kind))) now.set(key(f), [...(now.get(key(f)) ?? []), f]);
  const introduced = [...now].filter(([k, list]) => list.length > (before.get(k) ?? 0)).flatMap(([, list]) => list);
  return { introduced, current };
}
