/**
 * Measured dead-code finder for any TS/JS repo.
 * Uses a real ts.Program (noUnusedLocals/noUnusedParameters) for unused imports/locals/parameters, plus an
 * import graph to find exported symbols nothing else in the repo imports. Local only: no network.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import ts from 'typescript';
import { isTestPath, listSourceFiles } from './RepoFiles.js';

export type DeadCodeKind = 'import' | 'local' | 'parameter' | 'export';

export interface DeadCodeFinding {
  file: string;
  line: number;
  endLine: number;
  kind: DeadCodeKind;
  name: string;
  /** Lines that disappear if the finding is deleted (0 when it only edits part of a line, e.g. one parameter). */
  loc: number;
}

export interface DeadCodeReport {
  findings: DeadCodeFinding[];
  /** Unique lines deletable across all findings (overlapping spans are not double counted). */
  deletableLoc: number;
  byKind: Record<DeadCodeKind, { count: number; loc: number }>;
  filesAnalyzed: number;
  ms: number;
}

/** TS diagnostic codes for "declared but never used" (6138 property and 6205 type-param are skipped: API-changing). */
export const UNUSED_CODES = new Set([6133, 6192, 6196, 6198, 6199]);

type Span = Pick<DeadCodeFinding, 'line' | 'endLine' | 'kind' | 'name' | 'loc'>;

function nodeAt(sf: ts.SourceFile, pos: number): ts.Node {
  let n: ts.Node = sf;
  outer: for (;;) {
    for (const c of n.getChildren(sf)) {
      if (c.getStart(sf) <= pos && pos < c.getEnd()) {
        n = c;
        continue outer;
      }
    }
    return n;
  }
}

const lineOf = (sf: ts.SourceFile, pos: number): number => sf.getLineAndCharacterOfPosition(pos).line + 1;

function spanOf(sf: ts.SourceFile, n: ts.Node, kind: DeadCodeKind, name: string, deletable: boolean, siblings: readonly ts.Node[] = []): Span {
  const line = lineOf(sf, n.getStart(sf));
  const endLine = lineOf(sf, n.getEnd());
  // a node sharing a line with a sibling can't free that line
  const shares = siblings.some((s) => s !== n && lineOf(sf, s.getStart(sf)) <= endLine && lineOf(sf, s.getEnd()) >= line);
  return { line, endLine, kind, name, loc: deletable && !shares ? endLine - line + 1 : 0 };
}

/** Turns an "unused" TS diagnostic into a deletable span (whole statement/declaration when that is what goes away). */
export function classifyUnused(sf: ts.SourceFile, diag: ts.Diagnostic): Span | null {
  if (diag.start === undefined || !UNUSED_CODES.has(diag.code)) return null;
  const node = nodeAt(sf, diag.start);
  const name = node.getText(sf);
  const wholeDecl = diag.code === 6192 || diag.code === 6199 || diag.code === 6198;

  for (let n: ts.Node | undefined = node; n && n !== sf; n = n.parent) {
    if (ts.isImportDeclaration(n)) {
      const c = n.importClause;
      const parts: ts.Node[] = [];
      if (c?.name) parts.push(c.name);
      if (c?.namedBindings) {
        if (ts.isNamespaceImport(c.namedBindings)) parts.push(c.namedBindings);
        else parts.push(...c.namedBindings.elements);
      }
      if (wholeDecl || parts.length <= 1) return spanOf(sf, n, 'import', wholeDecl ? `(all from ${n.moduleSpecifier.getText(sf)})` : name, true);
      const spec = parts.find((p) => p.getStart(sf) <= diag.start! && diag.start! < p.getEnd()) ?? node;
      return spanOf(sf, spec, 'import', name, true, parts);
    }
    if (ts.isParameter(n)) return spanOf(sf, n, 'parameter', name, false);
    if (ts.isBindingElement(n) && !wholeDecl) {
      return spanOf(sf, n, 'local', name, true, (n.parent as ts.BindingPattern).elements);
    }
    if (ts.isVariableDeclaration(n)) {
      const list = n.parent;
      const stmt = list.parent;
      if (ts.isVariableDeclarationList(list) && ts.isVariableStatement(stmt)) {
        if (diag.code === 6199 || list.declarations.length === 1) return spanOf(sf, stmt, 'local', name, true);
        return spanOf(sf, n, 'local', name, true, list.declarations);
      }
      return spanOf(sf, n, 'local', name, false);
    }
    if (
      (ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isEnumDeclaration(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) &&
      n.name === node
    ) {
      return spanOf(sf, n, 'local', name, true);
    }
  }
  return spanOf(sf, node, 'local', name, false);
}

function loadOptions(root: string, hasJs: boolean): ts.CompilerOptions {
  let options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext };
  const cfgPath = ts.findConfigFile(root, ts.sys.fileExists, 'tsconfig.json');
  if (cfgPath) {
    const cfg = ts.readConfigFile(cfgPath, ts.sys.readFile);
    if (!cfg.error) options = ts.parseJsonConfigFileContent(cfg.config, ts.sys, path.dirname(cfgPath)).options;
  }
  return {
    ...options,
    noUnusedLocals: true,
    noUnusedParameters: true,
    noEmit: true,
    skipLibCheck: true,
    allowJs: hasJs,
    checkJs: hasJs,
    declaration: false,
    composite: false,
    incremental: false,
    sourceMap: false,
    rootDir: undefined,
    outDir: undefined,
    tsBuildInfoFile: undefined,
  };
}

function entryPoints(root: string): Set<string> {
  const out = new Set(['src/index.ts', 'src/cli.ts', 'index.ts', 'src/main.ts']);
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8')) as { main?: string; bin?: string | Record<string, string> };
    const bins = typeof pkg.bin === 'string' ? [pkg.bin] : Object.values(pkg.bin ?? {});
    for (const p of [pkg.main, ...bins]) {
      if (!p) continue;
      const rel = p.replace(/^\.\//, '').replace(/^dist\//, '').replace(/\.[cm]?js$/, '');
      for (const ext of ['.ts', '.tsx', '.mts', '.js']) out.add(rel + ext);
    }
  } catch {
    /* no package.json: defaults only */
  }
  return out;
}

const isEntry = (rel: string, entries: Set<string>): boolean =>
  entries.has(rel) || rel.startsWith('scripts/') || rel.startsWith('bin/') || /(^|\/)[^/]+\.config\.[cm]?[jt]s$/.test(rel);

/** target abs file -> imported names ('*' = namespace/dynamic/star re-export: treat everything as used). */
function buildImportGraph(program: ts.Program, options: ts.CompilerOptions): Map<string, Set<string>> {
  const used = new Map<string, Set<string>>();
  const add = (sf: ts.SourceFile, spec: string, ...names: string[]): void => {
    const r = ts.resolveModuleName(spec, sf.fileName, options, ts.sys).resolvedModule?.resolvedFileName;
    if (!r) return;
    const set = used.get(r) ?? new Set<string>();
    names.forEach((n) => set.add(n));
    used.set(r, set);
  };
  const str = (n: ts.Node | undefined): string | undefined => (n && ts.isStringLiteralLike(n) ? n.text : undefined);

  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile) continue;
    const visit = (n: ts.Node): void => {
      if (ts.isImportDeclaration(n)) {
        const spec = str(n.moduleSpecifier);
        const c = n.importClause;
        if (spec && c) {
          if (c.name) add(sf, spec, 'default');
          if (c.namedBindings) {
            if (ts.isNamespaceImport(c.namedBindings)) add(sf, spec, '*');
            else c.namedBindings.elements.forEach((e) => add(sf, spec, (e.propertyName ?? e.name).text));
          }
        }
      } else if (ts.isExportDeclaration(n)) {
        const spec = str(n.moduleSpecifier);
        if (spec) {
          if (!n.exportClause || ts.isNamespaceExport(n.exportClause)) add(sf, spec, '*');
          else n.exportClause.elements.forEach((e) => add(sf, spec, (e.propertyName ?? e.name).text));
        }
      } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference)) {
        const spec = str(n.moduleReference.expression);
        if (spec) add(sf, spec, '*');
      } else if (ts.isCallExpression(n) && n.arguments.length > 0) {
        const callee = n.expression;
        if (callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require')) {
          const spec = str(n.arguments[0]);
          if (spec) add(sf, spec, '*');
        }
      } else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument)) {
        const spec = str(n.argument.literal);
        if (spec) add(sf, spec, '*');
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return used;
}

function exportedDecls(sf: ts.SourceFile): Array<{ name: string; node: ts.Node; decl?: ts.Node }> {
  const out: Array<{ name: string; node: ts.Node; decl?: ts.Node }> = [];
  const exported = (s: ts.Statement): boolean =>
    ts.canHaveModifiers(s) &&
    !!ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
    !ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
  for (const s of sf.statements) {
    if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isEnumDeclaration(s)) && s.name && exported(s)) {
      out.push({ name: s.name.text, node: s, decl: s });
    } else if (ts.isVariableStatement(s) && exported(s)) {
      for (const d of s.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) out.push({ name: d.name.text, node: d, decl: s.declarationList.declarations.length === 1 ? s : undefined });
      }
    } else if (ts.isExportDeclaration(s) && !s.moduleSpecifier && s.exportClause && ts.isNamedExports(s.exportClause)) {
      s.exportClause.elements.forEach((e) => out.push({ name: e.name.text, node: e }));
    }
  }
  return out;
}

export interface DeadCodeOptions {
  /** Report findings in test files too (default false; tests still count as importers). */
  includeTests?: boolean;
  /** Restrict findings to these repo-relative files. */
  onlyFiles?: string[];
}

export function findDeadCode(repoRoot: string, opts: DeadCodeOptions = {}): DeadCodeReport {
  const t0 = Date.now();
  const root = path.resolve(repoRoot);
  const rels = listSourceFiles(root);
  const options = loadOptions(root, rels.some((f) => /\.[jm]?jsx?$/.test(f) && !f.endsWith('.ts')));
  const program = ts.createProgram(rels.map((f) => path.join(root, f)), options);
  const entries = entryPoints(root);
  const only = opts.onlyFiles ? new Set(opts.onlyFiles) : undefined;
  const findings: DeadCodeFinding[] = [];

  const reportable = rels.filter((f) => (opts.includeTests || !isTestPath(f)) && (!only || only.has(f)));
  for (const rel of reportable) {
    const sf = program.getSourceFile(path.join(root, rel));
    if (!sf) continue;
    for (const d of program.getSemanticDiagnostics(sf)) {
      const s = classifyUnused(sf, d);
      if (s) findings.push({ file: rel, ...s });
    }
  }

  const graph = buildImportGraph(program, options);
  for (const rel of reportable) {
    if (isEntry(rel, entries)) continue;
    const abs = path.join(root, rel);
    const sf = program.getSourceFile(abs);
    if (!sf) continue;
    const imported = graph.get(abs);
    if (imported?.has('*')) continue;
    const identCount = new Map<string, number>();
    const count = (n: ts.Node): void => {
      if (ts.isIdentifier(n)) identCount.set(n.text, (identCount.get(n.text) ?? 0) + 1);
      ts.forEachChild(n, count);
    };
    count(sf);
    for (const { name, node, decl } of exportedDecls(sf)) {
      if (imported?.has(name)) continue;
      // declaration name itself is 1 identifier; any more means it is used inside the file, so only `export` is removable
      const usedLocally = (identCount.get(name) ?? 0) > 1;
      const target = decl ?? node;
      const line = lineOf(sf, target.getStart(sf));
      const endLine = lineOf(sf, target.getEnd());
      findings.push({ file: rel, line, endLine, kind: 'export', name, loc: decl && !usedLocally ? endLine - line + 1 : 0 });
    }
  }

  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  const seen = new Set<string>();
  const byKind: DeadCodeReport['byKind'] = { import: { count: 0, loc: 0 }, local: { count: 0, loc: 0 }, parameter: { count: 0, loc: 0 }, export: { count: 0, loc: 0 } };
  for (const f of findings) {
    byKind[f.kind].count++;
    if (f.loc === 0) continue;
    for (let l = f.line; l <= f.endLine; l++) {
      if (!seen.has(`${f.file}:${l}`)) {
        seen.add(`${f.file}:${l}`);
        byKind[f.kind].loc++;
      }
    }
  }
  return { findings, deletableLoc: seen.size, byKind, filesAnalyzed: reportable.length, ms: Date.now() - t0 };
}
