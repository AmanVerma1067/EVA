import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { refinePrompt } from '../../../core/instructions/PromptRefiner.js';
import { runPromptTests } from '../../../core/instructions/PromptTests.js';
import { doc, fixture, write } from './helpers.js';

const base = () => fixture({
  'unslop.md': doc({ name: 'unslop', priority: 1, banned: ['delve', 'cutting edge'] }),
  'ui.md': doc({ name: 'ui', applies: 'keywords', keywords: 'page', priority: 2 }),
  'sec.md': doc({ name: 'sec', applies: 'keywords', keywords: 'login', priority: 3 }),
});

describe('refinePrompt', () => {
  it('sections in order, verbatim task, empty dir, deterministic', () => {
    const { root, dir } = base();
    const a = refinePrompt('build a page', { repoRoot: root, evaDir: dir });
    const b = refinePrompt('build a page', { repoRoot: root, evaDir: dir });
    expect(a.text).toBe(b.text);
    expect(a.sections).toEqual(['Task', 'Working directory', 'Constraints', 'Acceptance criteria', 'Out of scope', 'Expected output']);
    expect(a.text.startsWith('# Task\nbuild a page\n')).toBe(true);
    expect(a.selected.map((s) => s.name)).toEqual(['unslop', 'ui']);
    expect(a.chars).toBe(a.text.length);
  });
  it('de-duplicates checklist items', () => {
    const { root, dir } = base();
    const t = refinePrompt('build a page', { repoRoot: root, evaDir: dir }).text;
    expect(t.match(/- \[ \] shared check/g)).toHaveLength(1);
  });
  it('appends exactly one banned-phrases bullet under unslop', () => {
    const { root, dir } = base();
    const t = refinePrompt('build a page', { repoRoot: root, evaDir: dir }).text;
    expect(t.match(/Do not use these phrases/g)).toHaveLength(1);
    expect(t).toContain('- Do not use these phrases: delve, cutting edge\n');
  });
  it('adds repository context when the repo has source files', () => {
    const { root, dir } = base();
    write(root, 'src/a.ts', 'export function hello() { return 1; }\n');
    const r = refinePrompt('hello', { repoRoot: root, evaDir: dir });
    expect(r.sections.at(-1)).toBe('Repository context');
    expect(r.text).toMatch(/It has 1 source files/);
    expect(refinePrompt('hello', { repoRoot: root, evaDir: dir, includeContext: false }).sections).not.toContain('Repository context');
  });
});

describe('runPromptTests', () => {
  const run = (cases: unknown) => {
    const { root, dir } = base();
    const file = path.join(root, 'cases.json');
    fs.writeFileSync(file, JSON.stringify(cases));
    return runPromptTests({ repoRoot: root, evaDir: dir, file });
  };
  const ok = { id: 'ok', task: 'a page', expectSelected: ['ui'], expectNotSelected: ['sec'], mustContainSections: ['Task', '# Constraints'], maxChars: 100000 };
  it('passes', () => expect(run([ok])).toMatchObject({ passed: 1, failed: 0 }));
  it('fails with reasons', () => {
    const r = run([ok, { id: 'bad', task: 'a page', expectSelected: ['sec'], expectNotSelected: ['ui'], mustContainSections: ['Nope'], maxChars: 10 }]);
    expect(r).toMatchObject({ passed: 1, failed: 1 });
    expect(r.cases[1]?.failures).toHaveLength(4);
  });
  it('reports invalid file as failure', () => expect(run({ nope: 1 }).failed).toBe(1));
});
