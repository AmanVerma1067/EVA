/**
 * EVA repo indexer (Phase 18): lists a repo's source files, parses their symbols (TS/JS via the AST parser, other
 * languages via light regexes), caches the index on disk, and holds the types shared by the context engine modules.
 * estimateTokens is INTERNAL (pack cut-off); results report exact chars/lines.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ASTSymbolParser } from './ASTSymbolParser.js';
import { EvaHomeManager } from '../distribution/EvaHomeManager.js';

/** INTERNAL: heuristic used only to decide where a pack is cut off. Never print or return it as a result. */
export const estimateTokens = (text: string): number => ASTSymbolParser.estimateTokens(text);

// ---------------------------------------------------------------- types

export type ItemKind = 'full' | 'signature' | 'map' | 'diff' | 'failure';

export interface ContextItem {
  path: string;
  symbol?: string;
  kind: ItemKind;
  lines: [number, number];
  score: number;
}

/** Exact size of a text. */
import { countLines } from './textStats.js';
export { countLines };
export const textSize = (text: string): { chars: number; lines: number } => ({ chars: text.length, lines: countLines(text) });

export interface ContextResult {
  text: string;
  /** Exact characters and lines of `text`. */
  chars: number;
  lines: number;
  items: ContextItem[];
  timings: { indexMs: number; rankMs: number; totalMs: number };
  cache: { hits: number; misses: number };
}

export interface DiffContextResult extends ContextResult {
  /** Exact chars/lines of the full content of every changed file (read from disk). */
  changedFilesChars: number;
  changedFilesLines: number;
  changedFiles: string[];
}

export interface IndexedSymbol {
  name: string; // methods are "Class.method"
  kind: string;
  exported: boolean;
  startLine: number; // 1-based, inclusive
  endLine: number;
  signature: string;
  refs: string[]; // identifiers referenced in the body
  nameTerms: string[];
  tf: Record<string, number>; // top body terms
}

export interface IndexedFile {
  path: string; // repo-relative, posix
  mtimeMs: number;
  size: number;
  lines: number;
  tokens: number;
  symbols: IndexedSymbol[];
  imports: { from: string; names: string[] }[];
}

export interface RepoIndex {
  repoRoot: string;
  files: IndexedFile[];
  cache: { hits: number; misses: number };
  indexMs: number;
}

export interface IndexOptions {
  cacheDir?: string;
}

export interface PackOptions extends IndexOptions {
  repoRoot: string;
  budgetTokens?: number;
}

// ---------------------------------------------------------------- terms

export const STOP = new Set(
  ('a an the to of for so that in on at by with and or not is are be it its this these those how why what when where which does do did can could should would will ' +
    'fix add new improve make use using user before after into from as if else then than but also all any some more most ' +
    'const let var return function class interface type import export default async await void string number boolean true false null undefined ' +
    'self def public private static readonly extends implements').split(' ')
);

export function splitTerms(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((t) => (t.length > 3 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t)) // crude plural stemming
    .filter((t) => t.length >= 2 && !STOP.has(t));
}

// ---------------------------------------------------------------- file listing

const CODE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.java', '.rb']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', 'coverage', '.next', '.venv', '__pycache__']);
const MAX_FILE_BYTES = 300 * 1024;

function listFiles(repoRoot: string): string[] {
  let files: string[];
  try {
    const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
      cwd: repoRoot,
      encoding: 'utf-8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    files = out.split('\0').filter(Boolean);
  } catch {
    files = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) {
          if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name));
        } else if (e.isFile()) {
          files.push(path.relative(repoRoot, path.join(dir, e.name)).split(path.sep).join('/'));
        }
      }
    };
    walk(repoRoot);
  }
  return files.filter((f) => CODE_EXT.has(path.extname(f)) && !f.split('/').some((p) => SKIP_DIRS.has(p)));
}

// ---------------------------------------------------------------- parsing

const REGEX_LANGS: Record<string, RegExp> = {
  '.py': /^(\s*)(?:async\s+)?(def|class)\s+([A-Za-z_]\w*)/,
  '.rb': /^(\s*)(def|class|module)\s+(?:self\.)?([A-Za-z_]\w*[?!]?)/,
  '.go': /^()(func|type)\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
  '.java': /^(\s*)(?:public|private|protected|static|final|abstract|\s)*(class|interface|enum)\s+([A-Za-z_]\w*)|^(\s+)(?:public|private|protected|static|final|abstract|synchronized|\s)+[\w<>\[\],.? ]+\s+([A-Za-z_]\w*)\s*\([^;]*$/,
};

function bodyTf(body: string): Record<string, number> {
  const counts = new Map<string, number>();
  for (const t of splitTerms(body)) counts.set(t, (counts.get(t) ?? 0) + 1);
  return Object.fromEntries([...counts].sort((a, b) => b[1] - a[1]).slice(0, 40));
}

const NOT_SYMBOLS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'new']);

interface RegexHit {
  name: string;
  kind: string;
  start: number;
  indent: number;
}

const regexSymbolKind = (m: RegExpExecArray): string => (m[2] === 'def' || m[2] === 'func' || m[5] ? 'function' : (m[2] ?? 'function'));

function matchRegexSymbol(re: RegExp, line: string, index: number): RegexHit | undefined {
  const m = re.exec(line);
  const name = m?.[3] ?? m?.[5];
  if (!m || !name || NOT_SYMBOLS.has(name)) return undefined;
  return { name, kind: regexSymbolKind(m), start: index, indent: (m[1] ?? m[4] ?? '').length };
}

/** Indentation-based end of a symbol: the line before the next symbol at the same or lower indent. */
function regexSymbolEnd(found: RegexHit[], idx: number, lines: string[]): number {
  const f = found[idx];
  let end = lines.length - 1;
  const next = found.slice(idx + 1).find((o) => o.indent <= f.indent);
  if (next) end = next.start - 1;
  while (end > f.start && !lines[end].trim()) end--;
  return end;
}

function parseRegexLang(ext: string, lines: string[]): IndexedSymbol[] {
  const re = REGEX_LANGS[ext];
  const found = lines.flatMap((line, i) => matchRegexSymbol(re, line, i) ?? []);
  return found.map((f, idx) => {
    const end = regexSymbolEnd(found, idx, lines);
    const body = lines.slice(f.start, end + 1).join('\n');
    return {
      name: f.name,
      kind: f.kind,
      exported: f.indent === 0,
      startLine: f.start + 1,
      endLine: end + 1,
      signature: lines[f.start].trim(),
      refs: [...new Set(body.match(/[A-Za-z_]\w+/g) ?? [])],
      nameTerms: splitTerms(f.name),
      tf: bodyTf(body),
    };
  });
}

const astParser = new ASTSymbolParser();

function parseFile(rel: string, text: string): { symbols: IndexedSymbol[]; imports: IndexedFile['imports'] } {
  const ext = path.extname(rel);
  const lines = text.split('\n');
  if (ext in REGEX_LANGS) return { symbols: parseRegexLang(ext, lines), imports: [] };
  const parsed = astParser.parseSource(text, ext === '.cjs' ? rel.replace(/\.cjs$/, '.js') : rel);
  // ASTSymbolParser also reports locals nested inside functions; keep only top-level symbols and class members.
  const all = parsed.symbols;
  const nestedInFn = (s: (typeof all)[number]) =>
    all.some((o) => o !== s && o.kind !== 'class' && o.kind !== 'interface' && o.startPos <= s.startPos && o.endPos >= s.endPos && (o.endPos - o.startPos > s.endPos - s.startPos));
  const symbols = all
    .filter((s) => !nestedInFn(s))
    .map((s): IndexedSymbol => {
      const body = lines.slice(s.startLine - 1, s.endLine).join('\n');
      const isSmallDecl = s.kind === 'interface' || s.kind === 'type' || s.kind === 'enum' || s.kind === 'variable';
      return {
        name: s.name,
        kind: s.kind,
        exported: s.exported,
        startLine: s.startLine,
        endLine: s.endLine,
        // interfaces/types/variables: first line of the declaration is the most informative cheap signature
        signature: isSmallDecl || s.kind === 'class' ? lines[s.startLine - 1].trim().replace(/\s*\{$/, '') : `${s.exported ? 'export ' : ''}${s.signature ?? s.name}`,
        refs: s.references ?? [],
        nameTerms: splitTerms(s.name),
        tf: bodyTf(body),
      };
    });
  return { symbols, imports: parsed.imports.map((i) => ({ from: i.moduleSpecifier, names: i.symbols })) };
}

// ---------------------------------------------------------------- index + cache

const CACHE_VERSION = 2; // 2: lines counted with countLines (wc -l semantics)

function cachePathFor(repoRoot: string, cacheDir?: string): string {
  const dir = cacheDir ?? new EvaHomeManager().getDirectoryPath('cache');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return path.join(dir, `repo-index-${crypto.createHash('sha1').update(repoRoot).digest('hex').slice(0, 12)}.json`);
}

function loadCache(cacheFile: string): Record<string, IndexedFile> {
  try {
    const raw = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));
    return raw.version === CACHE_VERSION ? raw.files : {};
  } catch {
    return {}; // no cache yet
  }
}

function saveCache(cacheFile: string, files: IndexedFile[]): void {
  try {
    fs.writeFileSync(cacheFile, JSON.stringify({ version: CACHE_VERSION, files: Object.fromEntries(files.map((f) => [f.path, f])) }), { mode: 0o600 });
  } catch {
    /* cache is best-effort */
  }
}

function statIndexable(abs: string): fs.Stats | undefined {
  try {
    const st = fs.statSync(abs);
    return st.isFile() && st.size <= MAX_FILE_BYTES ? st : undefined;
  } catch {
    return undefined; // listed by git but deleted in the working tree
  }
}

function indexOneFile(root: string, rel: string, st: fs.Stats): IndexedFile {
  const text = fs.readFileSync(path.join(root, rel), 'utf-8');
  let parsed: ReturnType<typeof parseFile> = { symbols: [], imports: [] };
  try {
    parsed = parseFile(rel, text);
  } catch {
    /* unparseable file: still counted for baselines */
  }
  return { path: rel, mtimeMs: st.mtimeMs, size: st.size, lines: countLines(text), tokens: estimateTokens(text), ...parsed };
}

export function indexRepo(repoRoot: string, opts: IndexOptions = {}): RepoIndex {
  const t0 = Date.now();
  const root = path.resolve(repoRoot);
  const cacheFile = cachePathFor(root, opts.cacheDir);
  const old = loadCache(cacheFile);
  const cache = { hits: 0, misses: 0 };
  const files: IndexedFile[] = [];
  for (const rel of listFiles(root)) {
    const st = statIndexable(path.join(root, rel));
    if (!st) continue;
    const prev = old[rel];
    if (prev && prev.mtimeMs === st.mtimeMs && prev.size === st.size) {
      cache.hits++;
      files.push(prev);
    } else {
      cache.misses++;
      files.push(indexOneFile(root, rel, st));
    }
  }
  if (cache.misses > 0 || Object.keys(old).length !== files.length) saveCache(cacheFile, files);
  return { repoRoot: root, files, cache, indexMs: Date.now() - t0 };
}

// ---------------------------------------------------------------- source access

export class Sources {
  private cache = new Map<string, string[]>();
  constructor(private root: string) {}
  lines(rel: string): string[] {
    let l = this.cache.get(rel);
    if (!l) {
      l = fs.readFileSync(path.join(this.root, rel), 'utf-8').split('\n');
      this.cache.set(rel, l);
    }
    return l;
  }
  slice(rel: string, start: number, end: number): string {
    return this.lines(rel).slice(start - 1, end).join('\n');
  }
}

const langOf = (p: string) => ({ '.py': 'python', '.go': 'go', '.java': 'java', '.rb': 'ruby' } as Record<string, string>)[path.extname(p)] ?? 'ts';
export const fence = (p: string, code: string) => '```' + langOf(p) + '\n' + code + '\n```';
