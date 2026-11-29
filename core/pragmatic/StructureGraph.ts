/** Pure graph helpers for StructureMap: import resolution, Tarjan SCC, cycle path, module grouping, layers. */

import type { Cycle, Edge } from './StructureTypes.js';

const EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mts'];
const JS_EXT = /\.(?:js|jsx|mjs)$/;

export const isExternal = (spec: string): boolean => !spec.startsWith('.');

function normalize(p: string): string {
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '..') out.pop();
    else if (seg !== '.' && seg !== '') out.push(seg);
  }
  return out.join('/');
}

/** Resolve a relative specifier from `fromPath` to an indexed file (`.js`→`.ts/.tsx/.js`, extensionless, `/index`). */
export function resolveImport(fromPath: string, spec: string, known: Set<string>): string | null {
  const dir = fromPath.split('/').slice(0, -1).join('/');
  const joined = normalize(dir ? `${dir}/${spec}` : spec);
  const base = joined.replace(JS_EXT, '');
  const candidates = [joined, ...EXTS.map((e) => base + e), ...EXTS.map((e) => `${base}/index${e}`)];
  return candidates.find((c) => known.has(c)) ?? null;
}

export type Adj = Map<string, string[]>;

export function buildAdj(nodes: string[], edges: Edge[]): Adj {
  const adj: Adj = new Map(nodes.map((n) => [n, []]));
  for (const e of edges) adj.get(e.from)!.push(e.to);
  for (const v of adj.values()) v.sort();
  return adj;
}

/** Tarjan SCC (iterative); components sorted, each sorted. */
export function tarjan(adj: Adj): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const out: string[][] = [];
  let counter = 0;
  const visit = (root: string): void => {
    const work: [string, number][] = [[root, 0]];
    while (work.length) {
      const [v, i] = work[work.length - 1]!;
      if (i === 0) {
        index.set(v, counter); low.set(v, counter); counter++;
        stack.push(v); onStack.add(v);
      }
      const next = adj.get(v)![i];
      if (next === undefined) { work.pop(); finish(v, work); continue; }
      work[work.length - 1]![1]++;
      if (!index.has(next)) work.push([next, 0]);
      else if (onStack.has(next)) low.set(v, Math.min(low.get(v)!, index.get(next)!));
    }
  };
  const finish = (v: string, work: [string, number][]): void => {
    const parent = work[work.length - 1]?.[0];
    if (parent !== undefined) low.set(parent, Math.min(low.get(parent)!, low.get(v)!));
    if (low.get(v) !== index.get(v)) return;
    const comp: string[] = [];
    let w: string;
    do { w = stack.pop()!; onStack.delete(w); comp.push(w); } while (w !== v);
    out.push(comp.sort());
  };
  for (const n of [...adj.keys()].sort()) if (!index.has(n)) visit(n);
  return out.sort((a, b) => a[0]!.localeCompare(b[0]!));
}

/** Shortest cycle through `start` inside `members` (BFS, sorted neighbours); `[start, ..., start]`. */
export function cyclePath(adj: Adj, members: Set<string>, start: string): string[] {
  const prev = new Map<string, string>();
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const v = queue[q]!;
    for (const w of adj.get(v)!) {
      if (!members.has(w)) continue;
      if (w === start) return [...walkBack(prev, v, start), start];
      if (!prev.has(w)) { prev.set(w, v); queue.push(w); }
    }
  }
  return [start, start];
}

function walkBack(prev: Map<string, string>, v: string, start: string): string[] {
  const p = [v];
  while (p[0] !== start) p.unshift(prev.get(p[0]!)!);
  return p;
}

const acyclic = (adj: Adj, members: string[], skip: Edge): boolean => {
  const sub: Adj = new Map(members.map((m) => [m, adj.get(m)!.filter((t) => members.includes(t) && !(m === skip.from && t === skip.to))]));
  return tarjan(sub).every((c) => c.length === 1 && !sub.get(c[0]!)!.includes(c[0]!));
};

/** Every SCC with >1 file plus self-imports, each with one concrete path and the rule-(c) cut edge. */
export function findCycles(adj: Adj, selfImports: string[], fanIn: Map<string, number>): Cycle[] {
  const cycles: Cycle[] = [];
  for (const files of tarjan(adj)) {
    if (files.length < 2) continue;
    const p = cyclePath(adj, new Set(files), files[0]!);
    cycles.push({ files, path: p, selfImport: false, cut: pickCut(adj, files, p, fanIn) });
  }
  for (const f of [...selfImports].sort()) {
    cycles.push({ files: [f], path: [f, f], selfImport: true, cut: { from: f, to: f, targetFanIn: fanIn.get(f) ?? 0, breaksAllCycles: true } });
  }
  return cycles;
}

function pickCut(adj: Adj, files: string[], p: string[], fanIn: Map<string, number>): Cycle['cut'] {
  const cands = p.slice(0, -1).map((from, i) => ({ from, to: p[i + 1]!, targetFanIn: fanIn.get(p[i + 1]!) ?? 0 }));
  cands.sort((a, b) => a.targetFanIn - b.targetFanIn || a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  const best = cands[0]!;
  return { ...best, breaksAllCycles: acyclic(adj, files, best) };
}

// ---------------------------------------------------------------- modules and layers

const TWO_SEGMENT = new Set(['core', 'tools', 'security']);

/** Module = 2 directory segments under core/tools/security, else the first directory (`.` for root files). */
export function moduleOf(file: string): string {
  const dirs = file.split('/').slice(0, -1);
  if (dirs.length === 0) return '.';
  return TWO_SEGMENT.has(dirs[0]!) ? dirs.slice(0, 2).join('/') : dirs[0]!;
}

export const LAYERS = ['core/errors|logger|config', 'core/* and security/*', 'tools/*', 'voice/*', 'src/*'] as const;
const BASE_CORE = new Set(['errors', 'logger', 'config']);

/** Layer index (0 = lowest) or null when the file is outside the layered tree. */
export function layerOf(file: string): number | null {
  const [top, second] = file.split('/');
  if (top === 'core') return BASE_CORE.has((second ?? '').replace(/\.[^.]+$/, '')) ? 0 : 1;
  if (top === 'security') return 1;
  const i = ['tools', 'voice', 'src'].indexOf(top ?? '');
  return i < 0 ? null : i + 2;
}
