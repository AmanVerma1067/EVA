/**
 * EVA Repo Context Engine (Phase 18)
 * Local-only: ranks indexed symbols for a task and emits a token-budgeted context pack
 * (full source of top symbols, signatures of their dependencies, a compact repo map).
 * Results report exact characters/lines. The token estimator is INTERNAL (it only decides where the pack is
 * cut off). Indexing/parsing lives in RepoIndexer.ts and diff mode in RepoDiffContext.ts; both are re-exported here.
 */

import * as path from 'node:path';
import {
  estimateTokens,
  fence,
  indexRepo,
  splitTerms,
  Sources,
  type ContextItem,
  type ContextResult,
  type IndexedFile,
  type IndexedSymbol,
  textSize,
  type PackOptions,
  type RepoIndex,
} from './RepoIndexer.js';

export { estimateTokens, indexRepo, splitTerms } from './RepoIndexer.js';
export type { ContextItem, ContextResult, DiffContextResult, IndexedFile, IndexedSymbol, IndexOptions, ItemKind, PackOptions, RepoIndex } from './RepoIndexer.js';
export { buildDiffContext } from './RepoDiffContext.js';

// ---------------------------------------------------------------- ranking

interface Cand {
  file: IndexedFile;
  sym: IndexedSymbol;
  score: number;
}

const isTestPath = (p: string) => /(^|\/)(tests?|__tests__)\//.test(p) || /\.(test|spec)\./.test(p);

interface RankContext {
  terms: string[];
  pathTerms: Map<string, Set<string>>;
  df: Map<string, number>;
  n: number;
}

/** A term is "present" in a symbol if it is in its name, its path or its body. */
function hasTerm(c: Cand, t: string, pathTerms: Map<string, Set<string>>): boolean {
  return c.sym.nameTerms.includes(t) || pathTerms.get(c.file.path)!.has(t) || Boolean(c.sym.tf[t]);
}

function buildRankContext(index: RepoIndex, cands: Cand[], query: string): RankContext {
  const terms = [...new Set(splitTerms(query))];
  const pathTerms = new Map<string, Set<string>>();
  for (const f of index.files) pathTerms.set(f.path, new Set(splitTerms(f.path.replace(/\.[^.]+$/, ''))));
  // document frequency over symbols
  const df = new Map(terms.map((t) => [t, cands.filter((c) => hasTerm(c, t, pathTerms)).length]));
  return { terms, pathTerms, df, n: Math.max(1, cands.length) };
}

function scoreCandidate(c: Cand, rc: RankContext): number {
  let s = 0;
  let matched = 0;
  for (const t of rc.terms) {
    const idf = Math.log(1 + rc.n / (1 + (rc.df.get(t) ?? 0)));
    const inName = c.sym.nameTerms.includes(t);
    const inPath = rc.pathTerms.get(c.file.path)!.has(t);
    const tf = c.sym.tf[t] ?? 0;
    const w = (inName ? 4 : 0) + (inPath ? 1.5 : 0) + (tf ? Math.log(1 + tf) : 0);
    if (w > 0) matched++;
    s += idf * w;
  }
  // reward covering more distinct query terms; downweight tests (source is usually what a task edits)
  if (rc.terms.length) s *= 0.5 + (0.5 * matched) / rc.terms.length;
  return isTestPath(c.file.path) ? s * 0.6 : s;
}

function rank(index: RepoIndex, query: string): Cand[] {
  const cands: Cand[] = index.files.flatMap((file) => file.symbols.map((sym) => ({ file, sym, score: 0 })));
  const rc = buildRankContext(index, cands, query);
  for (const c of cands) c.score = scoreCandidate(c, rc);
  return cands.filter((c) => c.score > 0).sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------- pack

function resolveImport(fromFile: string, spec: string, byPath: Map<string, IndexedFile>): IndexedFile | undefined {
  if (!spec.startsWith('.')) return undefined;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec)).replace(/\.(m|c)?jsx?$/, '');
  for (const ext of ['.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.js']) {
    const f = byPath.get(base + ext);
    if (f) return f;
  }
  return undefined;
}

const topLevel = (f: IndexedFile) => f.symbols.filter((s) => !s.name.includes('.'));
const round = (n: number) => Math.round(n * 100) / 100;
const candKey = (c: Cand) => `${c.file.path}#${c.sym.name}`;
const classOutline = (file: IndexedFile, sym: IndexedSymbol) => file.symbols.filter((m) => m.name.startsWith(sym.name + '.')).map((m) => `  ${m.signature}`);
const isBigClass = (sym: IndexedSymbol) => sym.kind === 'class' && sym.endLine - sym.startLine > 80;

/** Mutable pack under construction: text parts, items, and estimated tokens used so far. */
class PackBuilder {
  readonly parts: string[];
  readonly items: ContextItem[] = [];
  used: number;
  constructor(readonly budget: number, header: string) {
    this.parts = [header];
    this.used = estimateTokens(header);
  }
  push(block: string, cost = estimateTokens(block)): void {
    this.parts.push(block);
    this.used += cost;
  }
}

/** 1. Full source of top symbols (<=55% of budget); big classes are skipped here and outlined in step 3. */
function addFullSources(pack: PackBuilder, ranked: Cand[], src: Sources, top: number): Cand[] {
  const fullLimit = Math.floor(pack.budget * 0.55);
  const full: Cand[] = [];
  const fullKeys = new Set<string>();
  for (const c of ranked) {
    if (full.length >= 12 || c.score < top * 0.3) break;
    const { sym, file } = c;
    // skip a method whose class is already included in full
    if (sym.name.includes('.') && fullKeys.has(`${file.path}#${sym.name.split('.')[0]}`)) continue;
    if (isBigClass(sym)) continue; // its methods compete individually
    const block = `\n### ${file.path}:${sym.startLine}-${sym.endLine} \`${sym.name}\`\n${fence(file.path, src.slice(file.path, sym.startLine, sym.endLine))}\n`;
    const cost = estimateTokens(block);
    if (pack.used + cost > fullLimit) continue;
    pack.push(block, cost);
    full.push(c);
    fullKeys.add(candKey(c));
    pack.items.push({ path: file.path, symbol: sym.name, kind: 'full', lines: [sym.startLine, sym.endLine], score: round(c.score) });
  }
  return full;
}

type Def = { file: IndexedFile; sym: IndexedSymbol };

function definitionsByName(index: RepoIndex): Map<string, Def[]> {
  const defs = new Map<string, Def[]>();
  for (const f of index.files) for (const s of topLevel(f)) defs.set(s.name, [...(defs.get(s.name) ?? []), { file: f, sym: s }]);
  return defs;
}

/** The definition a reference points at: the imported one, else an exported non-test non-variable name defined once. */
function resolveRef(name: string, imported: Map<string, IndexedFile>, defs: Def[] | undefined): Def | undefined {
  const viaImport = defs?.find((d) => d.file === imported.get(name));
  if (viaImport) return viaImport;
  const only = defs?.length === 1 ? defs[0] : undefined;
  const usable = only && name.length > 3 && only.sym.exported && only.sym.kind !== 'variable' && !isTestPath(only.file.path);
  return usable ? only : undefined;
}

function importedNames(c: Cand, byPath: Map<string, IndexedFile>): Map<string, IndexedFile> {
  const imported = new Map<string, IndexedFile>();
  for (const imp of c.file.imports) {
    const target = resolveImport(c.file.path, imp.from, byPath);
    if (target) for (const n of imp.names) imported.set(n, target);
  }
  return imported;
}

/** Symbols defined elsewhere that the full-source symbols reference, most-referenced first. */
function referencedDefinitions(full: Cand[], index: RepoIndex, byPath: Map<string, IndexedFile>): Array<Def & { n: number }> {
  const fullKeys = new Set(full.map(candKey));
  const defsByName = definitionsByName(index);
  const refCount = new Map<string, Def & { n: number }>();
  for (const c of full) {
    const imported = importedNames(c, byPath);
    for (const name of c.sym.refs) {
      const def = resolveRef(name, imported, defsByName.get(name));
      if (!def) continue;
      const k = `${def.file.path}#${def.sym.name}`;
      if (!fullKeys.has(k)) refCount.set(k, { ...def, n: (refCount.get(k)?.n ?? 0) + 1 });
    }
  }
  return [...refCount.values()].sort((a, b) => b.n - a.n).slice(0, 30);
}

/** 2. Signatures of referenced symbols defined elsewhere (<=80% of budget). */
function addSignatures(pack: PackBuilder, full: Cand[], index: RepoIndex, byPath: Map<string, IndexedFile>): void {
  const sigLimit = Math.floor(pack.budget * 0.8);
  const sigs = referencedDefinitions(full, index, byPath);
  if (sigs.length) pack.push('\n## Signatures of referenced code (bodies omitted)\n');
  for (const { file, sym } of sigs) {
    const methodSigs = sym.kind === 'class' ? classOutline(file, sym) : [];
    const line = `${file.path}:${sym.startLine}-${sym.endLine}  ${sym.signature}${methodSigs.length ? ' {\n' + methodSigs.join('\n') + '\n}' : ''}\n`;
    const cost = estimateTokens(line);
    if (pack.used + cost > sigLimit) break;
    pack.push(line, cost);
    pack.items.push({ path: file.path, symbol: sym.name, kind: 'signature', lines: [sym.startLine, sym.endLine], score: 0 });
  }
}

/** 3. Oversized top-ranked classes as outlines (signature kind). */
function addClassOutlines(pack: PackBuilder, ranked: Cand[], top: number): void {
  const sigLimit = Math.floor(pack.budget * 0.8);
  for (const c of ranked.slice(0, 40)) {
    if (!isBigClass(c.sym) || c.score < top * 0.3) continue;
    if (pack.items.some((i) => i.path === c.file.path && i.symbol === c.sym.name)) continue;
    const line = `\n${c.file.path}:${c.sym.startLine}-${c.sym.endLine}  ${c.sym.signature} {\n${classOutline(c.file, c.sym).join('\n')}\n}\n`;
    const cost = estimateTokens(line);
    if (pack.used + cost > sigLimit) continue;
    pack.push(line, cost);
    pack.items.push({ path: c.file.path, symbol: c.sym.name, kind: 'signature', lines: [c.sym.startLine, c.sym.endLine], score: round(c.score) });
  }
}

/** 4. Compact repo map, files with relevant symbols first, trimmed to the remaining budget (orientation only). */
function addRepoMap(pack: PackBuilder, index: RepoIndex, ranked: Cand[]): void {
  const fileScore = new Map<string, number>();
  for (const c of ranked) fileScore.set(c.file.path, (fileScore.get(c.file.path) ?? 0) + c.score);
  const mapFiles = index.files.filter((f) => topLevel(f).length).sort((a, b) => (fileScore.get(b.path) ?? 0) - (fileScore.get(a.path) ?? 0) || a.path.localeCompare(b.path));
  const mapHead = '\n## Repo map (path: top-level symbols)\n';
  const mapLimit = Math.min(pack.budget, pack.used + Math.floor(pack.budget * 0.15));
  if (pack.used + estimateTokens(mapHead) >= mapLimit) return;
  pack.push(mapHead);
  for (const f of mapFiles) {
    const names = topLevel(f).map((s) => s.name);
    const line = `${f.path}: ${names.slice(0, 12).join(', ')}${names.length > 12 ? ', ...' : ''}\n`;
    const cost = estimateTokens(line);
    if (pack.used + cost > mapLimit) break;
    pack.push(line, cost);
    pack.items.push({ path: f.path, kind: 'map', lines: [1, f.lines], score: round(fileScore.get(f.path) ?? 0) });
  }
}

export function buildContextPack(query: string, opts: PackOptions): ContextResult {
  const t0 = Date.now();
  const index = indexRepo(opts.repoRoot, opts);
  const t1 = Date.now();
  const ranked = rank(index, query);
  const byPath = new Map(index.files.map((f) => [f.path, f]));
  const pack = new PackBuilder(opts.budgetTokens ?? 8000, `# EVA context pack\nQuery: ${query}\n`);
  const top = ranked[0]?.score ?? 0;

  const full = addFullSources(pack, ranked, new Sources(index.repoRoot), top);
  addSignatures(pack, full, index, byPath);
  addClassOutlines(pack, ranked, top);
  addRepoMap(pack, index, ranked);

  const text = pack.parts.join('');
  const t2 = Date.now();
  return {
    text,
    ...textSize(text),
    items: pack.items,
    timings: { indexMs: index.indexMs, rankMs: t2 - t1, totalMs: t2 - t0 },
    cache: index.cache,
  };
}
