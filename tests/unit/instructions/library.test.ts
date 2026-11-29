import { describe, expect, it } from 'vitest';
import { parseFrontmatter, validateFrontmatter } from '../../../core/instructions/Frontmatter.js';
import { loadInstructions, selectInstructions } from '../../../core/instructions/InstructionLibrary.js';
import { lintInstructions } from '../../../core/instructions/InstructionLint.js';
import { doc, fixture, tmp } from './helpers.js';

describe('frontmatter', () => {
  it('parses scalars and inline lists', () => {
    const { data, body } = parseFrontmatter('---\nname: a-b\nkeywords: [x, y z, "q"]\n---\nbody');
    expect(data).toEqual({ name: 'a-b', keywords: ['x', 'y z', 'q'] });
    expect(body).toBe('body');
  });
  it('rejects bad input', () => {
    expect(() => parseFrontmatter('no frontmatter')).toThrow(/missing frontmatter/);
    expect(() => parseFrontmatter('---\nname: a')).toThrow(/unterminated/);
    expect(() => parseFrontmatter('---\nname: a\nname: b\n---\n')).toThrow(/duplicate/);
    expect(() => parseFrontmatter('---\nkeywords: [a\n---\n')).toThrow(/unterminated list/);
    expect(() => validateFrontmatter({ name: 'Bad Name', title: 't', kind: 'x', applies: 'always', priority: '500', summary: 's' })).toThrow(/kebab-case/);
  });
});

describe('load + override', () => {
  it('repo file overrides EVA file of the same name; bad files go to errors', () => {
    const eva = fixture({ 'a.md': doc({ name: 'a', priority: 10 }), 'b.md': doc({ name: 'b' }), 'README.md': 'x' });
    const repo = fixture({ 'a.md': doc({ name: 'a', priority: 20 }), 'bad.md': 'nope' });
    const r = loadInstructions({ repoRoot: repo.root, evaDir: eva.dir });
    expect(r.instructions.map((i) => [i.name, i.source, i.priority])).toEqual([['b', 'eva', 50], ['a', 'repo', 20]].sort((x, y) => (x[2] as number) - (y[2] as number)));
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]?.file).toMatch(/bad\.md$/);
  });
  it('exact chars and lines, and same dir is loaded once', () => {
    const eva = fixture({ 'a.md': doc({ name: 'a' }) });
    const r = loadInstructions({ repoRoot: eva.root, evaDir: eva.dir });
    expect(r.instructions).toHaveLength(1);
    expect(r.instructions[0]?.chars).toBe(doc({ name: 'a' }).length);
    expect(r.instructions[0]?.lines).toBe(doc({ name: 'a' }).trimEnd().split('\n').length);
    expect(r.instructions[0]?.rules).toHaveLength(5);
    expect(r.instructions[0]?.checklist).toHaveLength(2);
  });
  it('missing dirs do not throw', () => {
    expect(loadInstructions({ repoRoot: tmp(), evaDir: '/nonexistent-eva' })).toEqual({ instructions: [], errors: [] });
  });
});

describe('selection', () => {
  const load = () => loadInstructions({ evaDir: fixture({
    'always.md': doc({ name: 'always', priority: 5 }),
    'menu.md': doc({ name: 'menu', applies: 'keywords', keywords: 'menu, pull request', priority: 5 }),
    'sk.md': doc({ name: 'sk', kind: 'skill', command: 'x', applies: 'always', priority: 1 }),
  }).dir }).instructions;
  it('always + keyword, sorted by priority then name, skills excluded', () => {
    const s = selectInstructions('Add a Menu', load());
    expect(s.map((x) => [x.instruction.name, x.reason])).toEqual([['always', 'always'], ['menu', 'keyword "menu"']]);
  });
  it('whole words only, phrases work', () => {
    expect(selectInstructions('two menus', load()).map((x) => x.instruction.name)).toEqual(['always']);
    expect(selectInstructions('open a Pull  Request', load()).map((x) => x.reason)).toContain('keyword "pull request"');
  });
});

describe('lint', () => {
  it('reports each problem exactly', () => {
    const files = {
      'good.md': doc({ name: 'good' }),
      'wrongname.md': doc({ name: 'other' }),
      'few.md': doc({ name: 'few', rules: 3 }),
      'kw.md': doc({ name: 'kw', applies: 'keywords', keywords: '' }),
      'sk.md': doc({ name: 'sk', kind: 'skill' }),
      'slop.md': doc({ name: 'slop', extra: '\nWe delve deeper.\n' }),
      'unslop.md': doc({ name: 'unslop', banned: ['delve'] }),
      'long.md': doc({ name: 'long', extra: '\n'.repeat(120) }),
    };
    const f = lintInstructions(loadInstructions({ evaDir: fixture(files).dir }).instructions).map((x) => `${x.name}:${x.rule}`).sort();
    expect(f).toEqual(['few:size', 'kw:structure', 'long:size', 'other:structure', 'sk:structure', 'slop:banned-phrase']);
  });
  it('too-long Rules chars', () => {
    const big = doc({ name: 'big' }).replace('- rule big 1', `- ${'x'.repeat(1200)}`);
    const f = lintInstructions(loadInstructions({ evaDir: fixture({ 'big.md': big }).dir }).instructions);
    expect(f.map((x) => x.message)[0]).toMatch(/Rules is \d+ chars/);
  });
});
