/**
 * Instruction library: loads `instructions/*.md` (EVA's own, then the repo's; a repo file with the same name wins),
 * validates frontmatter, and selects the guidelines that apply to a task. Never throws on a bad file.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { PACKAGE_ROOT } from '../distribution/packageRoot.js';
import { parseFrontmatter, validateFrontmatter } from './Frontmatter.js';
import { phraseRegex } from './Unslop.js';

export interface Instruction {
  name: string;
  title: string;
  kind: 'guideline' | 'skill';
  applies: 'always' | 'keywords';
  keywords: string[];
  priority: number;
  summary: string;
  command?: string;
  requires?: 'repo';
  sizes?: ('tiny' | 'project')[];
  path: string;
  source: 'eva' | 'repo';
  body: string;
  rules: string[];
  checklist: string[];
  bannedPhrases: string[];
  /** Exact characters and lines of the whole file. */
  chars: number;
  lines: number;
}
export interface InstructionError {
  file: string;
  reason: string;
}
export interface LoadResult {
  instructions: Instruction[];
  errors: InstructionError[];
}
export interface LoadOptions {
  repoRoot?: string;
  evaDir?: string;
}
export interface Selection {
  instruction: Instruction;
  reason: string;
}

/** Number of lines in a file; a trailing newline does not add one. */
import { countLines } from '../context/textStats.js';
export { countLines };

/** Lines under `## <heading>` up to the next `## `. */
export function sectionLines(body: string, heading: string): string[] {
  const out: string[] = [];
  let inside = false;
  for (const line of body.split('\n')) {
    if (/^##\s/.test(line)) inside = line.replace(/^##\s+/, '').trim().toLowerCase() === heading.toLowerCase();
    else if (inside) out.push(line);
  }
  return out;
}

const bullets = (lines: string[], re: RegExp): string[] =>
  lines.map((l) => re.exec(l)?.[1]?.trim()).filter((x): x is string => !!x);

export function parseInstruction(file: string, source: 'eva' | 'repo'): Instruction {
  const raw = fs.readFileSync(file, 'utf-8');
  const { data, body } = parseFrontmatter(raw);
  const fm = validateFrontmatter(data);
  return {
    ...fm,
    path: file,
    source,
    body,
    rules: bullets(sectionLines(body, 'Rules'), /^\s*[-*]\s+(?!\[[ xX]\]\s)(.+)$/),
    checklist: bullets(sectionLines(body, 'Checklist'), /^\s*-\s+\[ \]\s+(.+)$/),
    bannedPhrases: bullets(sectionLines(body, 'Banned phrases'), /^\s*[-*]\s+(.+)$/).map((p) => p.toLowerCase()),
    chars: raw.length,
    lines: countLines(raw),
  };
}

function loadDir(dir: string, source: 'eva' | 'repo', into: Map<string, Instruction>, errors: InstructionError[]): void {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort();
  for (const f of files) {
    const file = path.join(dir, f);
    try {
      const ins = parseInstruction(file, source);
      into.set(ins.name, ins);
    } catch (e) {
      errors.push({ file, reason: e instanceof Error ? e.message : String(e) });
    }
  }
}

export function loadInstructions(opts: LoadOptions = {}): LoadResult {
  const evaDir = path.resolve(opts.evaDir ?? path.join(PACKAGE_ROOT, 'instructions'));
  const map = new Map<string, Instruction>();
  const errors: InstructionError[] = [];
  loadDir(evaDir, 'eva', map, errors);
  const repoDir = opts.repoRoot ? path.resolve(opts.repoRoot, 'instructions') : undefined;
  if (repoDir && repoDir !== evaDir) loadDir(repoDir, 'repo', map, errors);
  const instructions = [...map.values()].sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
  return { instructions, errors };
}

function matchReason(task: string, ins: Instruction): string | undefined {
  if (ins.applies === 'always') return 'always';
  const hit = ins.keywords.find((k) => phraseRegex(k).test(task));
  return hit === undefined ? undefined : `keyword "${hit}"`;
}

/** Deterministic selection: guidelines only (skills never), sorted by priority then name. */
export function selectInstructions(task: string, list: Instruction[]): Selection[] {
  const out: Selection[] = [];
  for (const instruction of list) {
    if (instruction.kind === 'skill') continue;
    const reason = matchReason(task, instruction);
    if (reason) out.push({ instruction, reason });
  }
  return out.sort((a, b) => a.instruction.priority - b.instruction.priority || a.instruction.name.localeCompare(b.instruction.name));
}
