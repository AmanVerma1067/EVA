/** Lint for instruction files: structure, size limits, and banned phrases outside the Banned phrases section. */

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Instruction } from './InstructionLibrary.js';
import { findSlop } from './Unslop.js';

export interface LintFinding {
  file: string;
  name: string;
  rule: string;
  message: string;
}

export const MAX_FILE_LINES = 120;
export const MAX_RULES_CHARS = 1200;
export const MIN_RULES = 5;
export const MAX_RULES = 15;

type Check = (i: Instruction, phrases: string[]) => string[];

const structure: Check = (i) => {
  const out: string[] = [];
  const fileName = path.basename(i.path, '.md');
  if (i.name !== fileName) out.push(`name "${i.name}" must equal the filename "${fileName}"`);
  if (i.applies === 'keywords' && i.keywords.length === 0) out.push('applies is "keywords" but keywords is empty');
  if (i.kind === 'skill' && !i.command) out.push('skill has no command');
  return out;
};

const size: Check = (i) => {
  const out: string[] = [];
  const rulesChars = i.rules.join('\n').length;
  if (i.rules.length < MIN_RULES || i.rules.length > MAX_RULES) out.push(`Rules has ${i.rules.length} bullets (allowed ${MIN_RULES}-${MAX_RULES})`);
  if (rulesChars >= MAX_RULES_CHARS) out.push(`Rules is ${rulesChars} chars (limit under ${MAX_RULES_CHARS})`);
  if (i.lines > MAX_FILE_LINES) out.push(`file is ${i.lines} lines (limit ${MAX_FILE_LINES})`);
  return out;
};

const slop: Check = (i, phrases) => {
  const text = fs.readFileSync(i.path, 'utf-8');
  return findSlop(text, phrases).map((f) => `line ${f.line}: banned phrase "${f.phrase}"`);
};

const CHECKS: Array<[string, Check]> = [
  ['structure', structure],
  ['size', size],
  ['banned-phrase', slop],
];

export function lintInstructions(list: Instruction[]): LintFinding[] {
  const phrases = list.find((i) => i.name === 'unslop')?.bannedPhrases ?? [];
  const out: LintFinding[] = [];
  for (const i of list) {
    for (const [rule, check] of CHECKS) {
      for (const message of check(i, phrases)) out.push({ file: i.path, name: i.name, rule, message });
    }
  }
  return out;
}
