/**
 * Slop finder: banned phrases (from the `unslop` instruction) matched as whole phrases, case-insensitive.
 * Code files: comments only. .md/.txt: all text except fenced code blocks and `## Banned phrases` sections.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

export interface SlopFinding {
  line: number;
  phrase: string;
  snippet: string;
}
export interface FileSlop extends SlopFinding {
  file: string;
}
export interface SlopScan {
  findings: FileSlop[];
  filesScanned: number;
  total: number;
}

const CODE_EXT = new Set(['.ts', '.js', '.mjs', '.cjs', '.tsx', '.jsx', '.py', '.css', '.html']);
const PROSE_EXT = new Set(['.md', '.txt']);
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git']);

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole word/phrase, case-insensitive; whitespace inside a phrase matches any whitespace run. */
export function phraseRegex(phrase: string): RegExp {
  const body = phrase.trim().split(/\s+/).map(escapeRe).join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])`, 'iu');
}

interface Syntax {
  line?: string;
  block?: [string, string];
  quotes: string;
}
const JS: Syntax = { line: '//', block: ['/*', '*/'], quotes: '\'"`' };
const SYNTAX: Record<string, Syntax> = {
  '.py': { line: '#', quotes: '\'"' },
  '.css': { block: ['/*', '*/'], quotes: '' },
  '.html': { block: ['<!--', '-->'], quotes: '' },
};

/** Replaces every non-comment character with a space (newlines kept), so line numbers survive. */
function maskToComments(text: string, syn: Syntax): string {
  let out = '';
  let i = 0;
  const keep = (s: string): void => {
    out += s.replace(/[^\n]/g, ' ');
  };
  while (i < text.length) {
    const ch = text[i] as string;
    if (syn.quotes.includes(ch)) {
      const end = skipString(text, i);
      keep(text.slice(i, end));
      i = end;
    } else if (syn.line && text.startsWith(syn.line, i)) {
      const nl = text.indexOf('\n', i);
      const end = nl < 0 ? text.length : nl;
      out += text.slice(i, end);
      i = end;
    } else if (syn.block && text.startsWith(syn.block[0], i)) {
      const close = text.indexOf(syn.block[1], i + syn.block[0].length);
      const end = close < 0 ? text.length : close + syn.block[1].length;
      out += text.slice(i, end);
      i = end;
    } else {
      out += ch === '\n' ? '\n' : ' ';
      i++;
    }
  }
  return out;
}

/** Index just past the string literal starting at `start` (single-line unless a template literal). */
function skipString(text: string, start: number): number {
  const q = text[start] as string;
  let i = start + 1;
  while (i < text.length) {
    const c = text[i];
    if (c === '\\') i += 2;
    else if (c === q) return i + 1;
    else if (c === '\n' && q !== '`') return i;
    else i++;
  }
  return text.length;
}

/** Blanks fenced code blocks and the `## Banned phrases` section. */
function maskProse(text: string): string {
  let fenced = false;
  let banned = false;
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        return '';
      }
      if (fenced) return '';
      if (/^#{1,6}\s/.test(line)) banned = /^##\s+banned phrases\s*$/i.test(line);
      return banned ? '' : line;
    })
    .join('\n');
}

/** Finds banned phrases in `text`. codeComments: treat text as code and check comments only (ext picks the syntax). */
export function findSlop(text: string, phrases: string[], opts: { codeComments?: boolean; ext?: string } = {}): SlopFinding[] {
  const original = text.replace(/\r\n/g, '\n').split('\n');
  const masked = (opts.codeComments ? maskToComments(text.replace(/\r\n/g, '\n'), SYNTAX[opts.ext ?? ''] ?? JS) : maskProse(text.replace(/\r\n/g, '\n'))).split('\n');
  const res = phrases.filter((p) => p.trim()).map((p) => ({ p, re: phraseRegex(p) }));
  const out: SlopFinding[] = [];
  masked.forEach((line, idx) => {
    for (const { p, re } of res) if (re.test(line)) out.push({ line: idx + 1, phrase: p, snippet: (original[idx] ?? '').trim().slice(0, 120) });
  });
  return out;
}

function walk(p: string, acc: string[]): void {
  const st = fs.statSync(p, { throwIfNoEntry: false });
  if (!st) return;
  if (st.isFile()) {
    acc.push(p);
    return;
  }
  for (const e of fs.readdirSync(p, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!SKIP_DIRS.has(e.name)) walk(path.join(p, e.name), acc);
  }
}

/** Scans every .md/.txt/code file under `paths` (skips node_modules, dist, .git). */
export function scanSlop(paths: string[], phrases: string[]): SlopScan {
  const files: string[] = [];
  for (const p of paths) walk(p, files);
  const findings: FileSlop[] = [];
  let filesScanned = 0;
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    const isCode = CODE_EXT.has(ext);
    if (!isCode && !PROSE_EXT.has(ext)) continue;
    filesScanned++;
    const text = fs.readFileSync(file, 'utf-8');
    for (const f of findSlop(text, phrases, { codeComments: isCode, ext })) findings.push({ file, ...f });
  }
  return { findings, filesScanned, total: findings.length };
}
