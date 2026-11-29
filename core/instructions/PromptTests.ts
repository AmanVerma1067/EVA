/** Prompt tests: cases in instructions/prompt-tests.json check which instructions a task selects and which sections appear. */

import * as os from 'node:os';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { z } from 'zod';
import { PACKAGE_ROOT } from '../distribution/packageRoot.js';
import { refinePrompt } from './PromptRefiner.js';

const CaseSchema = z.object({
  id: z.string().min(1),
  task: z.string().min(1),
  expectSelected: z.array(z.string()),
  expectNotSelected: z.array(z.string()).optional(),
  mustContainSections: z.array(z.string()),
  maxChars: z.number().int().positive().optional(),
});
let empty: string | undefined;
const emptyDir = (): string => (empty ??= fs.mkdtempSync(path.join(os.tmpdir(), 'eva-prompt-test-')));

export type PromptTestCase = z.infer<typeof CaseSchema>;

export interface PromptTestResult {
  cases: { id: string; passed: boolean; failures: string[] }[];
  passed: number;
  failed: number;
}
export interface PromptTestOptions {
  repoRoot: string;
  file?: string;
  evaDir?: string;
}

const norm = (s: string): string => s.replace(/^#+\s*/, '').trim().toLowerCase();

function checkCase(c: PromptTestCase, opts: PromptTestOptions): string[] {
  // Cases describe new projects, so they are refined against an empty folder (as `eva create` does).
  const r = refinePrompt(c.task, { repoRoot: emptyDir(), evaDir: opts.evaDir, includeContext: false });
  const names = new Set(r.selected.map((s) => s.name));
  const sections = new Set(r.sections.map(norm));
  return [
    ...c.expectSelected.filter((n) => !names.has(n)).map((n) => `expected "${n}" to be selected`),
    ...(c.expectNotSelected ?? []).filter((n) => names.has(n)).map((n) => `expected "${n}" not to be selected`),
    ...c.mustContainSections.filter((s) => !sections.has(norm(s))).map((s) => `missing section "${s}"`),
    ...(c.maxChars !== undefined && r.chars > c.maxChars ? [`prompt is ${r.chars} chars (max ${c.maxChars})`] : []),
  ];
}

function locate(opts: PromptTestOptions): string | undefined {
  const candidates = [opts.file, path.join(opts.repoRoot, 'instructions', 'prompt-tests.json'), path.join(opts.evaDir ?? path.join(PACKAGE_ROOT, 'instructions'), 'prompt-tests.json')];
  return candidates.find((f): f is string => !!f && fs.existsSync(f));
}

export function runPromptTests(opts: PromptTestOptions): PromptTestResult {
  const file = locate(opts);
  const fail = (id: string, reason: string): PromptTestResult => ({ cases: [{ id, passed: false, failures: [reason] }], passed: 0, failed: 1 });
  if (!file) return fail('prompt-tests.json', 'file not found');
  let cases: PromptTestCase[];
  try {
    cases = z.array(CaseSchema).parse(JSON.parse(fs.readFileSync(file, 'utf-8')));
  } catch (e) {
    return fail(path.basename(file), e instanceof Error ? e.message : String(e));
  }
  const results = cases.map((c) => {
    const failures = checkCase(c, opts);
    return { id: c.id, passed: failures.length === 0, failures };
  });
  const passed = results.filter((r) => r.passed).length;
  return { cases: results, passed, failed: results.length - passed };
}
