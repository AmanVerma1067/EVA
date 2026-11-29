/**
 * `eva structure`: a map of how a repo hangs together (module graph, cycles, orphans, oversized files, layering).
 * Built on the RepoIndexer index. Every number is an exact count; every suggestion names the rule that produced it.
 */

import * as fs from 'node:fs';
import ts from 'typescript';
import * as path from 'node:path';
import { indexRepo, type IndexedFile } from '../context/RepoIndexer.js';
import { countLines } from '../context/textStats.js';
import { isTestPath } from './RepoFiles.js';
import { buildAdj, findCycles, isExternal, layerOf, LAYERS, moduleOf, resolveImport } from './StructureGraph.js';
import { suggestSplits, topLevel, topSymbols, bigSymbols } from './StructureSplit.js';
import {
  HUB_FAN_IN, OVERSIZED_FILE_LINES, TOP_HUBS,
  type Edge, type LayerViolation, type ModuleEdge, type Orphan, type Oversized, type StructureMap,
} from './StructureTypes.js';

export { renderStructure } from './StructureRender.js';
export * from './StructureTypes.js';

interface Resolved { edges: Edge[]; selfImports: string[]; external: Map<string, number>; unresolved: Map<string, number>; specs: Map<string, { spec: string; to: string }[]> }

function resolveAll(files: IndexedFile[]): Resolved {
  const known = new Set(files.map((f) => f.path));
  const r: Resolved = { edges: [], selfImports: [], external: new Map(), unresolved: new Map(), specs: new Map() };
  const seen = new Set<string>();
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const f of files) {
    for (const imp of f.imports) {
      if (isExternal(imp.from)) { bump(r.external, f.path); continue; }
      const to = resolveImport(f.path, imp.from, known);
      if (!to) { bump(r.unresolved, f.path); continue; }
      if (to === f.path) { if (!r.selfImports.includes(f.path)) r.selfImports.push(f.path); continue; }
      r.specs.set(f.path, [...(r.specs.get(f.path) ?? []), { spec: imp.from, to }]);
      if (!seen.has(`${f.path}\0${to}`)) { seen.add(`${f.path}\0${to}`); r.edges.push({ from: f.path, to }); }
    }
  }
  r.edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return r;
}

function moduleEdges(edges: Edge[]): ModuleEdge[] {
  const counts = new Map<string, number>();
  for (const e of edges) {
    const a = moduleOf(e.from), b = moduleOf(e.to);
    if (a !== b) counts.set(`${a}\0${b}`, (counts.get(`${a}\0${b}`) ?? 0) + 1);
  }
  return [...counts].map(([k, count]) => ({ from: k.split('\0')[0]!, to: k.split('\0')[1]!, count })).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}

/** package.json main/bin targets mapped back to source (`dist/src/x.js` -> `src/x.ts`). */
function packageEntries(root: string): Set<string> {
  const out = new Set<string>();
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8')) as { main?: string; bin?: string | Record<string, string> };
    const bins = typeof pkg.bin === 'string' ? [pkg.bin] : Object.values(pkg.bin ?? {});
    for (const t of [pkg.main, ...bins]) {
      if (!t) continue;
      const rel = t.replace(/^\.\//, '').replace(/^dist\//, '');
      out.add(rel.replace(/\.(?:js|jsx|mjs)$/, '.ts'));
      out.add(rel);
    }
  } catch { /* no package.json */ }
  return out;
}

const ENTRY_FILES = new Set(['src/index.ts', 'src/cli.ts', 'src/server.ts']);
const isEntry = (p: string, pkg: Set<string>): boolean =>
  ENTRY_FILES.has(p) || pkg.has(p) || /^(bin|scripts|tests?)\//.test(p) || /\.config\.[^/]+$/.test(p) || p.endsWith('.d.ts') || isTestPath(p);

function findOrphans(files: IndexedFile[], importers: Map<string, string[]>, pkg: Set<string>): Orphan[] {
  return files
    .filter((f) => !isEntry(f.path, pkg) && !(importers.get(f.path) ?? []).some((i) => !isTestPath(i)))
    .map((f) => {
      const testImporters = (importers.get(f.path) ?? []).slice().sort();
      return { path: f.path, lines: f.lines, testOnly: testImporters.length > 0, testImporters };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

function findOversized(root: string, files: IndexedFile[]): Oversized[] {
  const out: Oversized[] = [];
  for (const f of files) {
    const big = bigSymbols(f.symbols);
    if (f.lines <= OVERSIZED_FILE_LINES && big.length === 0) continue;
    const text = fs.readFileSync(path.join(root, f.path), 'utf-8');
    out.push({ path: f.path, lines: f.lines, topSymbols: topSymbols(f.symbols), bigSymbols: big, suggestions: suggestSplits(f.path, text, f.symbols, f.lines) });
  }
  return out.sort((a, b) => b.lines - a.lines || a.path.localeCompare(b.path));
}

const importLine = (text: string, spec: string): number => {
  const i = text.split('\n').findIndex((l) => l.includes(`'${spec}'`) || l.includes(`"${spec}"`));
  return i < 0 ? 1 : i + 1;
};

function findViolations(root: string, specs: Resolved['specs']): LayerViolation[] {
  const out: LayerViolation[] = [];
  for (const [file, list] of [...specs].sort()) {
    const lf = layerOf(file);
    const bad = list.filter((s) => lf !== null && layerOf(s.to) !== null && lf < layerOf(s.to)!);
    if (bad.length === 0) continue;
    const text = fs.readFileSync(path.join(root, file), 'utf-8');
    for (const s of bad) out.push({ file, line: importLine(text, s.spec), importPath: s.spec, to: s.to, fromLayer: LAYERS[lf!]!, toLayer: LAYERS[layerOf(s.to)!]! });
  }
  return out.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.to.localeCompare(b.to));
}

/** Every module reference TypeScript sees: import declarations, `export ... from`, dynamic import() and require(). */
const moduleRefs = (text: string): IndexedFile['imports'] =>
  ts.preProcessFile(text, true, true).importedFiles.map((ref) => ({ from: ref.fileName, names: [] }));

/** Indexed TS/JS files with exact line counts and all module references (re-exports and dynamic imports included). */
function loadFiles(root: string): IndexedFile[] {
  return indexRepo(root).files
    .filter((f) => !f.path.endsWith('.d.ts') && /\.(?:[cm]?[jt]sx?)$/.test(f.path))
    .map((f) => {
      const text = fs.readFileSync(path.join(root, f.path), 'utf-8');
      return { ...f, lines: countLines(text), imports: moduleRefs(text) };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function buildStructureMap(root: string): StructureMap {
  const files = loadFiles(root);
  const r = resolveAll(files);
  const importers = new Map<string, string[]>();
  for (const e of r.edges) importers.set(e.to, [...(importers.get(e.to) ?? []), e.from]);
  const fanIn = new Map(files.map((f) => [f.path, (importers.get(f.path) ?? []).length]));
  const adj = buildAdj(files.map((f) => f.path), r.edges);
  const cycles = findCycles(adj, r.selfImports, fanIn);
  const orphans = findOrphans(files, importers, buildPkg(root));
  const oversized = findOversized(root, files);
  const violations = findViolations(root, r.specs);
  const hubs = files.filter((f) => fanIn.get(f.path)! >= HUB_FAN_IN).sort((a, b) => fanIn.get(b.path)! - fanIn.get(a.path)! || a.path.localeCompare(b.path)).slice(0, TOP_HUBS)
    .map((f) => ({ path: f.path, fanIn: fanIn.get(f.path)!, text: `rule (d) hub (fan-in >= ${HUB_FAN_IN}): high-impact, a change in ${f.path} affects ${fanIn.get(f.path)} files` }));
  const mEdges = moduleEdges(r.edges);
  const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  return {
    repoRoot: root,
    summary: {
      files: files.length, edges: r.edges.length, cycles: cycles.length, orphans: orphans.filter((o) => !o.testOnly).length,
      orphanLines: orphans.filter((o) => !o.testOnly).reduce((a, o) => a + o.lines, 0), testOnlyOrphans: orphans.filter((o) => o.testOnly).length,
      oversizedFiles: oversized.filter((o) => o.lines > OVERSIZED_FILE_LINES).length, bigSymbols: oversized.reduce((a, o) => a + o.bigSymbols.length, 0),
      layeringViolations: violations.length, hubs: files.filter((f) => fanIn.get(f.path)! >= HUB_FAN_IN).length,
      externalImports: sum(r.external), unresolvedImports: sum(r.unresolved),
    },
    nodes: files.map((f) => ({
      path: f.path, lines: f.lines, topLevelSymbols: topLevel(f.symbols).length, fanIn: fanIn.get(f.path)!, fanOut: adj.get(f.path)!.length,
      externalImports: r.external.get(f.path) ?? 0, unresolvedImports: r.unresolved.get(f.path) ?? 0,
    })),
    edges: r.edges,
    modules: [...new Set(files.map((f) => moduleOf(f.path)))].sort(),
    moduleEdges: mEdges,
    cycles, orphans, oversized, hubs, violations,
    cutSuggestions: cycles.map((c) => ({ rule: 'cut-cycle-edge' as const, file: c.cut.from, text: cutText(c) })),
  };
}

const buildPkg = (root: string): Set<string> => packageEntries(root);

const cutText = (c: StructureMap['cycles'][number]): string =>
  `rule (c) cut ${c.cut.from} -> ${c.cut.to} (lowest fan-in on the cycle: ${c.cut.targetFanIn}); ${c.cut.breaksAllCycles ? 'breaks every cycle in this group' : 'breaks the shown cycle only, others remain in this group'}`;
