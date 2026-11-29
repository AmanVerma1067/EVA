/**
 * EVA Code Review Auditor (Phase 19), AST based.
 *
 * Parses with the TypeScript compiler API and reports: function/method/arrow counts, cyclomatic complexity and length
 * per function, unused imports/locals (TS diagnostics), `any` and console.log uses, empty catches, eval, hardcoded
 * secrets and hollow tests. The score is 100 minus an itemised, per-rule capped list of deductions (`deductions`).
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import ts from 'typescript';
import { classifyUnused } from './DeadCodeFinder.js';

export type ReviewSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';

export interface ReviewViolation {
  rule: string;
  severity: ReviewSeverity;
  line?: number;
  message: string;
  snippet?: string;
  remediation: string;
}

export interface FunctionMetric {
  name: string;
  line: number;
  lines: number;
  complexity: number;
  maxNesting: number;
}

export interface ScoreDeduction {
  rule: string;
  count: number;
  points: number;
  reason: string;
}

export interface CodeMetrics {
  totalLines: number;
  codeLines: number;
  commentLines: number;
  blankLines: number;
  /** Functions + methods + constructors + accessors + arrow functions. */
  functionCount: number;
  /** Highest cyclomatic complexity of any function (1 when there are no functions). */
  complexityScore: number;
  avgComplexity: number;
  complexFunctions: number;
  longFunctions: number;
  anyCount: number;
  consoleLogCount: number;
  unusedImportCount: number;
  secretLeaksFound: number;
  functions: FunctionMetric[];
}

export interface CodeReviewResult {
  filePath?: string;
  score: number; // 0 to 100
  verdict: 'PASS' | 'WARN' | 'FAIL';
  violationsCount: number;
  violations: ReviewViolation[];
  /** Every point taken off 100, with the reason; score = 100 - sum(points). */
  deductions: ScoreDeduction[];
  metrics: CodeMetrics;
  summary: string;
}

export const MAX_COMPLEXITY = 10;
export const MAX_FUNCTION_LINES = 60;
export const MAX_NESTING = 4;

// ---------------------------------------------------------------------------
// Secrets
// ---------------------------------------------------------------------------

const SECRET_PATTERNS: Array<{ name: string; regex: RegExp; remediation: string; group?: number }> = [
  { name: 'Anthropic API Key', regex: /\bsk-ant-[a-zA-Z0-9_-]{20,}/, remediation: 'Use environment variables (process.env.ANTHROPIC_API_KEY).' },
  { name: 'OpenAI API Key', regex: /\bsk-(?:proj-)?[a-zA-Z0-9_-]{20,}/, remediation: 'Use environment variables (process.env.OPENAI_API_KEY) or a secret manager.' },
  { name: 'AWS Access Key ID', regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/, remediation: 'Use IAM roles, the AWS credentials file, or AWS_ACCESS_KEY_ID.' },
  { name: 'AWS Secret Access Key', regex: /aws_?secret_?access_?key\w*\s*[:=]\s*['"]([A-Za-z0-9/+=]{40})['"]/i, group: 1, remediation: 'Use IAM roles or the AWS credentials file.' },
  { name: 'GitHub Token', regex: /\b(?:gh[pousr]_[a-zA-Z0-9]{36,}|github_pat_[a-zA-Z0-9_]{22,})\b/, remediation: 'Store GitHub tokens in a secrets manager or CI environment variables.' },
  { name: 'Slack Token', regex: /\bxox[abprs]-[0-9a-zA-Z-]{10,}/, remediation: 'Store Slack tokens in a secrets manager.' },
  { name: 'Slack Webhook', regex: /https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[a-zA-Z0-9]+/, remediation: 'Keep webhook URLs in configuration outside source control.' },
  { name: 'Stripe Live Key', regex: /\b[sr]k_live_[0-9a-zA-Z]{16,}/, remediation: 'Use environment variables for Stripe keys.' },
  { name: 'Google API Key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/, remediation: 'Restrict and load Google API keys from the environment.' },
  { name: 'Private Key', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/, remediation: 'Never commit private keys. Load them from secure storage.' },
  {
    name: 'Hardcoded credential assignment',
    regex: /\b(?:api[_-]?key|apikey|secret(?:[_-]?key)?|access[_-]?token|auth[_-]?token|passw(?:or)?d|client[_-]?secret)["']?\s*[:=]\s*['"]([^'"\s]{12,})['"]/i,
    group: 1,
    remediation: 'Move credentials to environment variables or protected configuration.',
  },
];

const PLACEHOLDER = /example|placeholder|your[_-]|<[^>]*>|\$\{|xxxx|changeme|change[_-]me|dummy|fake|sample|redacted|\.\.\.|\*{3,}|process\.env|todo|secret[_-]?here/i;

/** Finds likely real secrets in text; obvious placeholders (EXAMPLE, your-key, xxxx, ${VAR}, repeated chars) are ignored. */
export function scanSecrets(text: string): Array<{ line: number; name: string; remediation: string; snippet: string }> {
  const hits: Array<{ line: number; name: string; remediation: string; snippet: string }> = [];
  text.split('\n').forEach((raw, i) => {
    if (raw.length > 2000) return;
    for (const p of SECRET_PATTERNS) {
      const m = p.regex.exec(raw);
      if (!m) continue;
      const value = m[p.group ?? 0] ?? m[0];
      if (PLACEHOLDER.test(value) || /^(.)\1+$/.test(value)) continue;
      hits.push({ line: i + 1, name: p.name, remediation: p.remediation, snippet: raw.trim().replace(value, value.slice(0, 4) + '…[REDACTED]').slice(0, 120) });
      break;
    }
  });
  return hits;
}

const HOLLOW_TEST_PATTERNS = [
  {
    name: 'Tautological Assertion',
    regex: /expect\s*\(\s*(?:true|false|1|0|null|undefined)\s*\)\s*\.\s*(?:toBe|toEqual)\s*\(\s*(?:true|false|1|0|null|undefined)\s*\)/,
    remediation: 'Assert the actual output of the unit under test rather than constants.',
  },
  { name: 'Tautological toBeTruthy on True', regex: /expect\s*\(\s*true\s*\)\s*\.\s*toBeTruthy\s*\(\s*\)/, remediation: 'Assert real subject outputs instead of hardcoded `true`.' },
];

// ---------------------------------------------------------------------------
// Score rules: every deduction is explicit. points apply per violation, `cap` limits one rule's total.
// ---------------------------------------------------------------------------

const RULES: Record<string, { severity: ReviewSeverity; points: number; cap: number; reason: string }> = {
  NO_HARDCODED_SECRETS: { severity: 'CRITICAL', points: 40, cap: 80, reason: 'hardcoded secret/credential' },
  NO_EVAL: { severity: 'CRITICAL', points: 40, cap: 80, reason: 'eval / new Function' },
  SYNTAX_ERROR: { severity: 'HIGH', points: 15, cap: 30, reason: 'syntax error' },
  NO_HOLLOW_TESTS: { severity: 'HIGH', points: 15, cap: 30, reason: 'hollow test assertion' },
  NO_EMPTY_CATCH: { severity: 'HIGH', points: 15, cap: 30, reason: 'empty catch swallows errors' },
  PATH_TRAVERSAL_RISK: { severity: 'HIGH', points: 15, cap: 30, reason: 'deep ../ path traversal' },
  FUNCTION_TOO_COMPLEX: { severity: 'MEDIUM', points: 8, cap: 24, reason: `function cyclomatic complexity over ${MAX_COMPLEXITY}` },
  MAX_NESTING_DEPTH: { severity: 'MEDIUM', points: 8, cap: 16, reason: `control-flow nesting deeper than ${MAX_NESTING}` },
  FILE_LENGTH_LIMIT: { severity: 'MEDIUM', points: 8, cap: 8, reason: 'file over 500 lines' },
  NO_EXPLICIT_ANY: { severity: 'MEDIUM', points: 2, cap: 16, reason: "'any' type" },
  FUNCTION_TOO_LONG: { severity: 'LOW', points: 4, cap: 12, reason: `function longer than ${MAX_FUNCTION_LINES} lines` },
  NO_UNUSED_IMPORTS: { severity: 'LOW', points: 3, cap: 15, reason: 'unused import' },
  NO_UNUSED_LOCALS: { severity: 'LOW', points: 2, cap: 10, reason: 'unused local declaration' },
  NO_CONSOLE_LOG: { severity: 'LOW', points: 1, cap: 10, reason: 'console.log left in code' },
};

// ---------------------------------------------------------------------------
// AST analysis
// ---------------------------------------------------------------------------

type FnNode = ts.FunctionLikeDeclaration;
const isFn = (n: ts.Node): n is FnNode =>
  ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n) || ts.isConstructorDeclaration(n) || ts.isGetAccessor(n) || ts.isSetAccessor(n);

function fnName(n: FnNode, sf: ts.SourceFile): string {
  if (ts.isConstructorDeclaration(n)) return 'constructor';
  if (n.name) return n.name.getText(sf);
  const p = n.parent;
  if (ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p)) return p.name.getText(sf);
  if (ts.isCallExpression(p)) return `<callback in ${p.expression.getText(sf).slice(0, 30)}>`;
  return '<anonymous>';
}

const DECISION_KINDS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.IfStatement,
  ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.WhileStatement,
  ts.SyntaxKind.DoStatement,
  ts.SyntaxKind.CatchClause,
  ts.SyntaxKind.ConditionalExpression,
  ts.SyntaxKind.CaseClause,
]);
const LOGICAL_OPERATORS = new Set<ts.SyntaxKind>([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken]);

const isDecisionPoint = (n: ts.Node): boolean => DECISION_KINDS.has(n.kind) || (ts.isBinaryExpression(n) && LOGICAL_OPERATORS.has(n.operatorToken.kind));

/** Control-flow statements that add a nesting level (an `else if` continues its parent's level). */
function opensNesting(n: ts.Node): boolean {
  if (ts.isIfStatement(n)) return !(ts.isIfStatement(n.parent) && n.parent.elseStatement === n);
  return ts.isIterationStatement(n, false) || ts.isSwitchStatement(n) || ts.isTryStatement(n);
}

/** Cyclomatic complexity (1 + decision points) and max control nesting, not descending into nested functions. */
function measure(fn: FnNode, sf: ts.SourceFile): { complexity: number; maxNesting: number; deepestLine: number } {
  let complexity = 1;
  let maxNesting = 0;
  let deepestLine = 0;
  const visit = (n: ts.Node, depth: number): void => {
    if (n !== fn && isFn(n)) return;
    if (isDecisionPoint(n)) complexity++;
    let d = depth;
    if (opensNesting(n)) {
      d++;
      if (d > maxNesting) {
        maxNesting = d;
        deepestLine = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
      }
    }
    ts.forEachChild(n, (c) => visit(c, d));
  };
  visit(fn, 0);
  return { complexity, maxNesting, deepestLine };
}

function virtualProgram(code: string, name: string): { sf: ts.SourceFile; program: ts.Program } {
  const sf = ts.createSourceFile(name, code, ts.ScriptTarget.ESNext, true);
  const host: ts.CompilerHost = {
    getSourceFile: (n) => (n === name ? sf : undefined),
    getDefaultLibFileName: () => 'lib.d.ts',
    writeFile: () => undefined,
    getCurrentDirectory: () => '/',
    getDirectories: () => [],
    fileExists: (n) => n === name,
    readFile: () => undefined,
    getCanonicalFileName: (n) => n,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
  };
  const program = ts.createProgram([name], { noLib: true, noResolve: true, noEmit: true, noUnusedLocals: true, allowJs: true, checkJs: true, jsx: ts.JsxEmit.Preserve, types: [] }, host);
  return { sf, program };
}

type AddViolation = (rule: string, line: number | undefined, message: string, remediation: string, snippet?: string, severity?: ReviewSeverity) => void;

function makeCollector(): { violations: ReviewViolation[]; add: AddViolation } {
  const violations: ReviewViolation[] = [];
  const add: AddViolation = (rule, line, message, remediation, snippet, severity) => {
    violations.push({ rule, severity: severity ?? RULES[rule]!.severity, line, message, snippet: snippet?.trim().slice(0, 120), remediation });
  };
  return { violations, add };
}

function countLineKinds(srcLines: string[]): { blank: number; comment: number } {
  let blank = 0;
  let comment = 0;
  let inBlock = false;
  for (const raw of srcLines) {
    const t = raw.trim();
    if (!t) blank++;
    else if (inBlock) {
      comment++;
      if (t.includes('*/')) inBlock = false;
    } else if (t.startsWith('//')) comment++;
    else if (t.startsWith('/*')) {
      comment++;
      if (!t.includes('*/')) inBlock = true;
    }
  }
  return { blank, comment };
}

/** Line/regex based rules: hollow tests and deep parent-directory paths. */
function scanLineRules(srcLines: string[], isTestFile: boolean, add: AddViolation): void {
  srcLines.forEach((raw, i) => {
    if (isTestFile) {
      for (const h of HOLLOW_TEST_PATTERNS) if (h.regex.test(raw)) add('NO_HOLLOW_TESTS', i + 1, `Hollow test pattern detected: ${h.name}.`, h.remediation, raw);
    }
    if (/(?:\.\.\/){3,}/.test(raw)) add('PATH_TRAVERSAL_RISK', i + 1, 'Deep relative path traversal (three or more parent-directory hops) detected.', 'Use the configured workspace root or path.resolve with boundary validation.', raw);
  });
}

/** Syntax errors and, from real TS diagnostics, unused imports/locals. Returns the unused-import count. */
function checkSyntaxAndUnused(program: ts.Program, sf: ts.SourceFile, add: AddViolation): number {
  for (const d of program.getSyntacticDiagnostics(sf).slice(0, 3)) {
    add('SYNTAX_ERROR', d.start === undefined ? undefined : sf.getLineAndCharacterOfPosition(d.start).line + 1, ts.flattenDiagnosticMessageText(d.messageText, ' '), 'Fix the syntax error.');
  }
  let unusedImports = 0;
  for (const d of program.getSemanticDiagnostics(sf)) {
    const u = classifyUnused(sf, d);
    if (u?.kind === 'import') {
      unusedImports++;
      add('NO_UNUSED_IMPORTS', u.line, `Unused import: ${u.name}.`, `Remove unused import ${u.name}.`);
    } else if (u?.kind === 'local') {
      add('NO_UNUSED_LOCALS', u.line, `Unused declaration: '${u.name}'.`, `Delete '${u.name}' (${Math.max(u.loc, 1)} line(s)).`);
    }
  }
  return unusedImports;
}

interface WalkContext {
  sf: ts.SourceFile;
  srcLines: string[];
  isTestFile: boolean;
  add: AddViolation;
}

const lineOfNode = (n: ts.Node, sf: ts.SourceFile): number => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;

function checkFunction(n: FnNode, ctx: WalkContext): FunctionMetric {
  const { sf, add, isTestFile } = ctx;
  const m = measure(n, sf);
  const start = lineOfNode(n, sf);
  const lines = sf.getLineAndCharacterOfPosition(n.getEnd()).line + 1 - start + 1;
  const name = fnName(n, sf);
  if (m.complexity > MAX_COMPLEXITY) {
    add('FUNCTION_TOO_COMPLEX', start, `'${name}' has cyclomatic complexity ${m.complexity} (limit ${MAX_COMPLEXITY}).`, 'Split into smaller functions or use early returns / lookup tables.', undefined, m.complexity > 20 ? 'HIGH' : 'MEDIUM');
  }
  if (lines > MAX_FUNCTION_LINES && !isTestFile) add('FUNCTION_TOO_LONG', start, `'${name}' is ${lines} lines long (limit ${MAX_FUNCTION_LINES}).`, 'Extract cohesive blocks into helpers.');
  if (m.maxNesting > MAX_NESTING) add('MAX_NESTING_DEPTH', m.deepestLine, `'${name}' nests control flow ${m.maxNesting} levels deep (limit ${MAX_NESTING}).`, 'Use guard clauses or extract helpers.');
  return { name, line: start, lines, complexity: m.complexity, maxNesting: m.maxNesting };
}

const isConsoleLog = (e: ts.Expression): boolean => ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'console' && e.name.text === 'log';

/** Reports a direct call to eval or console.log; returns true when the call was a console.log. */
function checkCall(n: ts.CallExpression, ctx: WalkContext): boolean {
  const { sf, add } = ctx;
  const e = n.expression;
  if (ts.isIdentifier(e) && e.text === 'eval') add('NO_EVAL', lineOfNode(n, sf), 'Direct eval is prohibited.', 'Use a deterministic parser instead.', n.getText(sf));
  if (!isConsoleLog(e)) return false;
  add('NO_CONSOLE_LOG', lineOfNode(n, sf), 'console.log left in code.', 'Use the Logger or remove it.');
  return true;
}

/** Reports eval/new Function/empty-catch and console.log; returns true when the node was a console.log. */
function checkCallLike(n: ts.Node, ctx: WalkContext): boolean {
  const { sf, add } = ctx;
  if (ts.isCallExpression(n)) return checkCall(n, ctx);
  if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'Function') {
    add('NO_EVAL', lineOfNode(n, sf), 'new Function() is prohibited.', 'Use a deterministic parser instead.', n.getText(sf));
  } else if (ts.isCatchClause(n) && n.block.statements.length === 0 && !/\/\/|\/\*/.test(n.block.getText(sf))) {
    add('NO_EMPTY_CATCH', lineOfNode(n, sf), 'Empty catch block swallows errors.', 'Log, rethrow, or comment why ignoring is safe.', n.getText(sf));
  }
  return false;
}

function isUnsuppressedAny(n: ts.Node, ctx: WalkContext): boolean {
  return n.kind === ts.SyntaxKind.AnyKeyword && !/eslint-disable/.test(ctx.srcLines[lineOfNode(n, ctx.sf) - 1] ?? '');
}

function walkAst(ctx: WalkContext): { fns: FunctionMetric[]; anyCount: number; consoleLogs: number } {
  const fns: FunctionMetric[] = [];
  let anyCount = 0;
  let consoleLogs = 0;
  const walk = (n: ts.Node): void => {
    if (isFn(n)) fns.push(checkFunction(n, ctx));
    if (isUnsuppressedAny(n, ctx)) {
      anyCount++;
      ctx.add('NO_EXPLICIT_ANY', lineOfNode(n, ctx.sf), "Unsafe 'any' type.", 'Use a concrete type, a generic, or `unknown` with narrowing.');
    }
    if (checkCallLike(n, ctx)) consoleLogs++;
    ts.forEachChild(n, walk);
  };
  walk(ctx.sf);
  return { fns, anyCount, consoleLogs };
}

function scoreViolations(violations: ReviewViolation[]): { deductions: ScoreDeduction[]; score: number } {
  const byRule = new Map<string, { count: number; points: number }>();
  for (const v of violations) {
    const r = RULES[v.rule]!;
    const per = v.severity === 'HIGH' && r.severity === 'MEDIUM' ? 15 : r.points;
    const cur = byRule.get(v.rule) ?? { count: 0, points: 0 };
    cur.count++;
    cur.points = Math.min(r.cap, cur.points + per);
    byRule.set(v.rule, cur);
  }
  const deductions: ScoreDeduction[] = [...byRule.entries()]
    .map(([rule, v]) => ({ rule, count: v.count, points: v.points, reason: `${v.count} x ${RULES[rule]!.reason} (${RULES[rule]!.points} each, cap ${RULES[rule]!.cap})` }))
    .sort((a, b) => b.points - a.points);
  return { deductions, score: Math.max(0, 100 - deductions.reduce((s, d) => s + d.points, 0)) };
}

function verdictFor(score: number, violations: ReviewViolation[]): CodeReviewResult['verdict'] {
  if (score < 75 || violations.some((v) => v.severity === 'CRITICAL')) return 'FAIL';
  if (score < 90 || violations.some((v) => v.severity === 'HIGH')) return 'WARN';
  return 'PASS';
}

function buildMetrics(srcLines: string[], lineKinds: { blank: number; comment: number }, walked: ReturnType<typeof walkAst>, unusedImports: number, secretCount: number): CodeMetrics {
  const { fns, anyCount, consoleLogs } = walked;
  const complexities = fns.map((f) => f.complexity);
  return {
    totalLines: srcLines.length,
    codeLines: srcLines.length - lineKinds.blank - lineKinds.comment,
    commentLines: lineKinds.comment,
    blankLines: lineKinds.blank,
    functionCount: fns.length,
    complexityScore: Math.max(1, ...complexities),
    avgComplexity: fns.length ? Math.round((complexities.reduce((a, b) => a + b, 0) / fns.length) * 10) / 10 : 0,
    complexFunctions: fns.filter((f) => f.complexity > MAX_COMPLEXITY).length,
    longFunctions: fns.filter((f) => f.lines > MAX_FUNCTION_LINES).length,
    anyCount,
    consoleLogCount: consoleLogs,
    unusedImportCount: unusedImports,
    secretLeaksFound: secretCount,
    functions: fns,
  };
}

function virtualFileName(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  return `/${path.basename(fileName, ext)}${['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'].includes(ext) ? ext : '.ts'}`;
}

export class CodeReviewAuditor {
  private workspaceRoot: string;

  constructor(options?: { workspaceRoot?: string }) {
    this.workspaceRoot = options?.workspaceRoot || process.cwd();
  }

  public async auditFile(filePath: string): Promise<CodeReviewResult> {
    const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(this.workspaceRoot, filePath);
    if (!fs.existsSync(resolved)) {
      const v: ReviewViolation = { rule: 'FILE_ACCESSIBILITY', severity: 'CRITICAL', message: `Target file not found: ${resolved}`, remediation: 'Verify file path and workspace boundaries.' };
      return {
        filePath,
        score: 0,
        verdict: 'FAIL',
        violationsCount: 1,
        violations: [v],
        deductions: [{ rule: v.rule, count: 1, points: 100, reason: 'file not found' }],
        metrics: this.emptyMetrics(),
        summary: `File not found: ${filePath}`,
      };
    }
    const result = this.auditCode(fs.readFileSync(resolved, 'utf-8'), path.basename(resolved));
    result.filePath = filePath;
    return result;
  }

  /** Audits raw code. `fragment` (diff hunks) skips checks that need the whole file (syntax, unused). */
  public auditCode(code: string, fileName = 'anonymous.ts', fragment = false): CodeReviewResult {
    const { violations, add } = makeCollector();
    const isTestFile = /\.(?:test|spec)\.[a-zA-Z0-9]+$/.test(fileName);
    const { sf, program } = virtualProgram(code, virtualFileName(fileName));
    const srcLines = code.split('\n');
    const lineKinds = countLineKinds(srcLines);

    // test files routinely hold fake keys as fixtures, so secrets are not scanned there
    const secrets = isTestFile ? [] : scanSecrets(code);
    for (const s of secrets) add('NO_HARDCODED_SECRETS', s.line, `Detected probable ${s.name} hardcoded in source.`, s.remediation, s.snippet);
    scanLineRules(srcLines, isTestFile, add);
    const unusedImports = fragment ? 0 : checkSyntaxAndUnused(program, sf, add);
    const walked = walkAst({ sf, srcLines, isTestFile, add });
    if (srcLines.length > 500 && !isTestFile) add('FILE_LENGTH_LIMIT', undefined, `File is ${srcLines.length} lines (limit 500).`, 'Split into focused modules.');

    const { deductions, score } = scoreViolations(violations);
    const verdict = verdictFor(score, violations);
    const metrics = buildMetrics(srcLines, lineKinds, walked, unusedImports, secrets.length);
    return { filePath: fileName, score, verdict, violationsCount: violations.length, violations, deductions, metrics, summary: this.buildSummary(fileName, score, verdict, violations, deductions, metrics) };
  }

  /** Audits only the added lines of a unified diff. */
  public auditDiff(diffText: string): CodeReviewResult {
    const added = diffText.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1));
    return this.auditCode(added.join('\n'), 'git-diff.patch', true);
  }

  private emptyMetrics(): CodeMetrics {
    return { totalLines: 0, codeLines: 0, commentLines: 0, blankLines: 0, functionCount: 0, complexityScore: 0, avgComplexity: 0, complexFunctions: 0, longFunctions: 0, anyCount: 0, consoleLogCount: 0, unusedImportCount: 0, secretLeaksFound: 0, functions: [] };
  }

  private buildSummary(fileName: string, score: number, verdict: string, violations: ReviewViolation[], deductions: ScoreDeduction[], m: CodeMetrics): string {
    const badge = verdict === 'PASS' ? 'PASS' : verdict === 'WARN' ? 'WARN' : 'FAIL';
    let text = `${badge} Code Review: ${fileName} (Score: ${score}/100)\n`;
    text += `Lines: ${m.totalLines} (${m.codeLines} code, ${m.commentLines} comments) | Functions: ${m.functionCount} | Max complexity: ${m.complexityScore} | Avg: ${m.avgComplexity}\n`;
    text += `any: ${m.anyCount} | console.log: ${m.consoleLogCount} | unused imports: ${m.unusedImportCount} | secrets: ${m.secretLeaksFound}\n`;
    if (violations.length === 0) return text + 'No findings. Score 100 = 100 - 0.';
    text += `Score = 100 - ${deductions.reduce((s, d) => s + d.points, 0)}:\n`;
    for (const d of deductions) text += `  -${d.points}  ${d.rule}: ${d.reason}\n`;
    text += `Top findings (${violations.length} total):\n`;
    for (const v of violations.slice(0, 5)) text += `  ${v.severity} ${v.line ? `L${v.line} ` : ''}${v.message}\n    fix: ${v.remediation}\n`;
    if (violations.length > 5) text += `  ... and ${violations.length - 5} more.\n`;
    return text.trim();
  }
}
