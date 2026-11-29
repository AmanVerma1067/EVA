/** CLI entry points for `eva instructions`, `eva prompt` and `eva unslop`. Each returns an exit code. */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadInstructions, type Instruction } from './InstructionLibrary.js';
import { lintInstructions } from './InstructionLint.js';
import { refinePrompt } from './PromptRefiner.js';
import { runPromptTests } from './PromptTests.js';
import { scanSlop } from './Unslop.js';

const rel = (p: string): string => path.relative(process.cwd(), p) || p;

function table(rows: string[][]): string {
  const widths = rows[0]!.map((_, c) => Math.max(...rows.map((r) => (r[c] ?? '').length)));
  return rows.map((r) => r.map((cell, c) => cell.padEnd(widths[c] ?? 0)).join('  ').trimEnd()).join('\n');
}

function listCmd(items: Instruction[]): number {
  const head = ['name', 'kind', 'applies', 'priority', 'source', 'chars', 'lines'];
  const rows = items.map((i) => [i.name, i.kind, i.applies, String(i.priority), i.source, String(i.chars), String(i.lines)]);
  console.log(table([head, ...rows]));
  console.log(`\n${items.length} instructions`);
  return 0;
}

function showCmd(items: Instruction[], name: string | undefined): number {
  const i = items.find((x) => x.name === name);
  if (!i) {
    console.error(`No instruction named "${name ?? ''}". Run "eva instructions list".`);
    return 2;
  }
  const meta = [`${i.title} (${i.name})`, `kind: ${i.kind}  applies: ${i.applies}  priority: ${i.priority}  source: ${i.source}`];
  if (i.keywords.length) meta.push(`keywords: ${i.keywords.join(', ')}`);
  if (i.command) meta.push(`command: ${i.command}`);
  meta.push(`file: ${rel(i.path)} (${i.chars} chars, ${i.lines} lines)`, '', i.body.trim());
  console.log(meta.join('\n'));
  return 0;
}

function checkCmd(repoRoot: string): number {
  const { instructions, errors } = loadInstructions({ repoRoot });
  const lint = lintInstructions(instructions);
  for (const e of errors) console.log(`${rel(e.file)}: [load] ${e.reason}`);
  for (const f of lint) console.log(`${rel(f.file)}: [${f.rule}] ${f.message}`);
  const total = errors.length + lint.length;
  console.log(`${instructions.length} instructions checked, ${total} findings`);
  return total === 0 ? 0 : 1;
}

export function runInstructionsCli(args: string[], repoRoot: string = process.cwd()): number {
  const [cmd = 'list', arg] = args;
  if (cmd === 'check') return checkCmd(repoRoot);
  const { instructions } = loadInstructions({ repoRoot });
  if (cmd === 'list') return listCmd(instructions);
  if (cmd === 'show') return showCmd(instructions, arg);
  console.error('Usage: eva instructions [list | show <name> | check]');
  return 2;
}

function promptTestCmd(repoRoot: string): number {
  const r = runPromptTests({ repoRoot });
  for (const c of r.cases) console.log(`${c.passed ? 'PASS' : 'FAIL'} ${c.id}${c.failures.map((f) => `\n     ${f}`).join('')}`);
  console.log(`${r.passed} passed, ${r.failed} failed`);
  return r.failed === 0 ? 0 : 1;
}

function parsePromptArgs(args: string[]): { task: string; noContext: boolean; out?: string } {
  const out = args.indexOf('--out') >= 0 ? args[args.indexOf('--out') + 1] : undefined;
  const words = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
  return { task: words.join(' ').trim(), noContext: args.includes('--no-context'), out };
}

export function runPromptCli(args: string[], repoRoot: string = process.cwd()): number {
  if (args[0] === 'test') return promptTestCmd(repoRoot);
  const { task, noContext, out } = parsePromptArgs(args);
  if (!task) {
    console.error('Usage: eva prompt "<task>" [--no-context] [--out file] | eva prompt test');
    return 2;
  }
  const r = refinePrompt(task, { repoRoot, includeContext: noContext ? false : undefined });
  if (out) fs.writeFileSync(out, r.text);
  else process.stdout.write(r.text);
  console.error(`Selected ${r.selected.length} instructions:`);
  for (const s of r.selected) console.error(`  ${s.name}  (${s.reason})`);
  console.error(`Sections: ${r.sections.join(', ')}`);
  console.error(`Prompt: ${r.chars} chars, ${r.lines} lines${out ? `, written to ${out}` : ''}`);
  return 0;
}

export function runUnslopCli(args: string[], repoRoot: string = process.cwd()): number {
  const phrases = loadInstructions({ repoRoot }).instructions.find((i) => i.name === 'unslop')?.bannedPhrases ?? [];
  if (phrases.length === 0) {
    console.error('No banned phrases: instructions/unslop.md is missing or has an empty "## Banned phrases" section.');
    return 2;
  }
  const targets = (args.length ? args : ['.']).map((a) => path.resolve(repoRoot, a));
  const scan = scanSlop(targets, phrases);
  for (const f of scan.findings) console.log(`${rel(f.file)}:${f.line} ${f.phrase}`);
  console.log(`${scan.total} findings in ${scan.filesScanned} files (${phrases.length} banned phrases)`);
  return scan.total === 0 ? 0 : 1;
}
