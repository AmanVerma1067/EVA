/**
 * Prompt refiner: turns a plain task into a structured prompt (no LLM, no timestamps) using the selected instructions.
 * Same input, same text.
 */

import * as fs from 'node:fs';
import { buildContextPack, indexRepo } from '../context/RepoContextEngine.js';
import { textSize } from '../context/RepoIndexer.js';
import { HEAVY_KEYWORDS } from '../providers/ModelRouting.js';
import { loadInstructions, selectInstructions, type LoadOptions, type Selection } from './InstructionLibrary.js';

export type ProjectSize = 'tiny' | 'project';

export interface RefineOptions extends LoadOptions {
  repoRoot: string;
  /** Overrides the automatic size rule. */
  size?: ProjectSize;
  includeContext?: boolean;
  budgetTokens?: number;
}
export interface RefinedPrompt {
  text: string;
  size: ProjectSize;
  selected: { name: string; reason: string }[];
  sections: string[];
  chars: number;
  lines: number;
}

const OUT_OF_SCOPE = ['- Anything the task does not ask for.', '- No new dependencies unless required.', '- No unrelated refactors.'];
const EXPECTED_OUTPUT = ['When done, list every file you created or changed, and how to run it and its check.'];
const EXPECTED_OUTPUT_TINY = ['When done, list the files you created and how to open them.'];

/** Exact number of indexed source files, or 0 when the directory is missing or empty. */
function sourceFileCount(repoRoot: string): number {
  return fs.existsSync(repoRoot) ? indexRepo(repoRoot).files.length : 0;
}

function describeDir(repoRoot: string, sources: number): string {
  const empty = !fs.existsSync(repoRoot) || fs.readdirSync(repoRoot).length === 0;
  return `${repoRoot}\n${empty ? 'The directory is empty.' : `It has ${sources} source files.`}`;
}

/** The AI only sees Rules, so a banned-phrase list is appended as one extra bullet. */
function bannedBullet(s: Selection): string[] {
  const p = s.instruction.bannedPhrases;
  return p.length ? [`- Do not use these phrases: ${p.join(', ')}`] : [];
}

const TINY_WORDS = /\b(simple|basic|single|small|tiny|quick|minimal|one[- ]file|hello world)\b/i;
const TINY_MAX_WORDS = 25;

/** Tiny: an empty folder, a short request (<= 25 words) that says simple/basic/single/small/one file, and no heavy keyword. */
export function projectSize(task: string, sources: number): ProjectSize {
  const heavy = HEAVY_KEYWORDS.some((k) => new RegExp(`\\b${k.replace(/ /g, '\\s+')}`, 'i').test(task));
  return sources === 0 && !heavy && TINY_WORDS.test(task) && task.trim().split(/\s+/).length <= TINY_MAX_WORDS ? 'tiny' : 'project';
}

const PRECEDENCE = '- If the task\'s own words conflict with a rule below (for example "no CSS"), follow the task.';

function constraints(sel: Selection[]): string {
  return [PRECEDENCE, ...sel.map((s) => [`## ${s.instruction.title}`, ...s.instruction.rules.map((r) => `- ${r}`), ...bannedBullet(s)].join('\n'))].join('\n\n');
}

/** Checklists only from task-specific (keyword) instructions; always-on rules are already stated once under Constraints. */
function criteria(sel: Selection[], size: ProjectSize): string {
  const seen = new Set<string>();
  // Tiny jobs are checked only against the tiny-project checklist; full-project checklists would demand more than was asked.
  const from = size === 'tiny' ? sel.filter((s) => s.instruction.sizes?.includes('tiny')) : sel.filter((s) => s.reason !== 'always');
  const items = from.flatMap((s) => s.instruction.checklist).filter((c) => !seen.has(c) && !!seen.add(c));
  return items.map((c) => `- [ ] ${c}`).join('\n');
}

export function refinePrompt(task: string, opts: RefineOptions): RefinedPrompt {
  const { instructions } = loadInstructions(opts);
  const sources = sourceFileCount(opts.repoRoot);
  // An instruction marked `requires: repo` (e.g. context management) is irrelevant in an empty folder.
  // --no-context means "ignore this repo": size and repo-only rules are judged as for a new project.
  const repoFiles = opts.includeContext === false ? 0 : sources;
  const size = opts.size ?? projectSize(task, repoFiles);
  // `requires: repo` (context management) is irrelevant in an empty folder; `sizes` keeps full-project rules off tiny jobs.
  const sel = selectInstructions(task, instructions).filter(
    (s) => (s.instruction.requires !== 'repo' || repoFiles > 0) && (!s.instruction.sizes || s.instruction.sizes.includes(size)),
  );
  const parts: Array<[string, string]> = [
    ['Task', task],
    ['Working directory', describeDir(opts.repoRoot, sources)],
    ['Constraints', constraints(sel)],
    ['Acceptance criteria', criteria(sel, size)],
    ['Out of scope', OUT_OF_SCOPE.join('\n')],
    ['Expected output', (size === 'tiny' ? EXPECTED_OUTPUT_TINY : EXPECTED_OUTPUT).join('\n')],
  ];
  if (opts.includeContext ?? sources > 0) {
    parts.push(['Repository context', buildContextPack(task, { repoRoot: opts.repoRoot, budgetTokens: opts.budgetTokens }).text]);
  }
  const text = parts.map(([h, b]) => `# ${h}\n${b}`).join('\n\n') + '\n';
  return { text, size, selected: sel.map((s) => ({ name: s.instruction.name, reason: s.reason })), sections: parts.map(([h]) => h), ...textSize(text) };
}
