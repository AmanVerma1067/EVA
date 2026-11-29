import { describe, it, expect, afterAll } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildStructureMap, renderStructure } from '../../../core/pragmatic/StructureMap.js';
import { runStructureCli } from '../../../core/pragmatic/StructureCli.js';
import { countLines } from '../../../core/context/textStats.js';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const fns = (prefix: string, n: number): string => Array.from({ length: n }, (_, i) => `export function ${prefix}${i}(): number {\n  return ${i};\n}\n`).join('\n');
const section = (n: number, title: string, prefix: string): string => `// ${n}. ${title}\n${fns(prefix, 50)}`;
const hugeBody = Array.from({ length: 200 }, (_, i) => `  total += ${i};`).join('\n');
const users = Array.from({ length: 10 }, (_, i) => `core/hub/u${i}.ts`);

const FILES: Record<string, string> = {
  'package.json': JSON.stringify({ main: 'dist/src/index.js' }),
  'src/index.ts': [
    ...users.map((u, i) => `import { u${i} } from '../${u.replace('.ts', '.js')}';`),
    "import { a } from '../core/cyc/a.js';", "import { b } from '../core/cyc/b.js';", "import { base } from '../core/low/base.js';",
    "import { alpha0 } from '../core/big/big.js';", "import { huge } from '../core/huge/huge.js';", 'export const all = [a, b, base, alpha0, huge];',
  ].join('\n') + '\n',
  'core/cyc/a.ts': "import { b } from './b.js';\nexport const a = (): number => b();\n",
  'core/cyc/b.ts': "import { c } from './c.js';\nexport const b = (): number => c();\n",
  'core/cyc/c.ts': "import { a } from './a';\nexport const c = (): number => a();\n",
  'core/hub/hub.ts': "import * as fs from 'node:fs';\nexport const hub = fs.existsSync('.');\n",
  'core/orph/lonely.ts': 'export const lonely = 1;\nexport const lonely2 = 2;\nexport const lonely3 = 3;\n',
  'core/orph/testonly.ts': 'export const t1 = 1;\nexport const t2 = 2;\nexport const t3 = 3;\nexport const t4 = 4;\n',
  'tests/t.test.ts': "import { t1 } from '../core/orph/testonly.js';\nexport const x = t1;\n",
  'core/low/base.ts': "import { tool } from '../../tools/x/tool.js';\nexport const base = tool;\n",
  'tools/x/tool.ts': 'export const tool = 1;\n',
  'core/big/big.ts': [section(1, 'Alpha', 'alpha'), section(2, 'Beta', 'beta'), section(3, 'Gamma', 'gamma')].join('\n'),
  'core/huge/huge.ts': `export function huge(): number {\n  let total = 0;\n  // === Part one ===\n${hugeBody}\n  // === Part two ===\n  return total;\n}\n`,
};
users.forEach((u, i) => { FILES[u] = `import { hub } from './hub.js';\nexport const u${i} = hub;\n`; });

function fixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-structure-'));
  dirs.push(dir);
  for (const [rel, content] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  execFileSync('git', ['init', '-q'], { cwd: dir });
  return dir;
}

const root = fixture();
const map = buildStructureMap(root);
const node = (p: string) => map.nodes.find((n) => n.path === p)!;

describe('eva structure', () => {
  it('resolves .js and extensionless imports into exact edges and counts', () => {
    expect(map.summary.files).toBe(Object.keys(FILES).length - 1);
    expect(map.summary.edges).toBe(30);
    expect(map.edges).toContainEqual({ from: 'core/cyc/c.ts', to: 'core/cyc/a.ts' });
    expect(map.edges).toContainEqual({ from: 'core/hub/u3.ts', to: 'core/hub/hub.ts' });
    expect(node('core/hub/hub.ts')).toMatchObject({ fanIn: 10, fanOut: 0, externalImports: 1, topLevelSymbols: 1 });
    expect(node('core/cyc/a.ts')).toMatchObject({ fanIn: 2, fanOut: 1 });
    expect(node('src/index.ts')).toMatchObject({ fanIn: 0, fanOut: 15 });
    expect(map.summary.unresolvedImports).toBe(0);
  });

  it('builds the module graph with edge counts', () => {
    expect(map.moduleEdges).toContainEqual({ from: 'src', to: 'core/hub', count: 10 });
    expect(map.moduleEdges).toContainEqual({ from: 'core/low', to: 'tools/x', count: 1 });
    expect(map.moduleEdges.find((e) => e.from === 'core/cyc' && e.to === 'core/cyc')).toBeUndefined();
  });

  it('finds the 3-file cycle, one path and the cut edge', () => {
    expect(map.cycles).toHaveLength(1);
    const c = map.cycles[0]!;
    expect(c.files).toEqual(['core/cyc/a.ts', 'core/cyc/b.ts', 'core/cyc/c.ts']);
    expect(c.path).toEqual(['core/cyc/a.ts', 'core/cyc/b.ts', 'core/cyc/c.ts', 'core/cyc/a.ts']);
    expect(c.cut).toEqual({ from: 'core/cyc/b.ts', to: 'core/cyc/c.ts', targetFanIn: 1, breaksAllCycles: true });
    expect(map.cutSuggestions[0]!.text).toContain('rule (c)');
  });

  it('lists orphans, separates test-only ones, and sums true-orphan lines exactly', () => {
    expect(map.orphans.map((o) => [o.path, o.testOnly])).toEqual([['core/orph/lonely.ts', false], ['core/orph/testonly.ts', true]]);
    expect(map.summary.orphans).toBe(1);
    expect(map.summary.orphanLines).toBe(countLines(FILES['core/orph/lonely.ts']!));
    expect(map.summary.testOnlyOrphans).toBe(1);
    expect(map.orphans[1]!.testImporters).toEqual(['tests/t.test.ts']);
  });

  it('marks the hub as high-impact', () => {
    expect(map.hubs).toHaveLength(1);
    expect(map.hubs[0]!.text).toContain('affects 10 files');
  });

  it('suggests one module per section comment for the oversized file', () => {
    const o = map.oversized.find((x) => x.path === 'core/big/big.ts')!;
    expect(o.lines).toBe(countLines(FILES['core/big/big.ts']!));
    const s = o.suggestions.find((x) => x.rule === 'sections')!;
    expect(s.text).toContain('3 modules');
    for (const t of ['Alpha', 'Beta', 'Gamma']) expect(s.text).toContain(`"${t}"`);
    expect(s.text).toMatch(/lines 1-\d+/);
  });

  it('reports a single huge function with its inner sections', () => {
    const o = map.oversized.find((x) => x.path === 'core/huge/huge.ts')!;
    expect(o.bigSymbols[0]).toMatchObject({ name: 'huge', lines: 206 });
    const s = o.suggestions.find((x) => x.rule === 'split-function')!;
    expect(s.text).toContain('split this function');
    expect(s.text).toContain('"Part one"');
    expect(s.text).toContain('"Part two"');
  });

  it('reports core to tools layering violations with file:line', () => {
    expect(map.violations).toEqual([{ file: 'core/low/base.ts', line: 1, importPath: '../../tools/x/tool.js', to: 'tools/x/tool.ts', fromLayer: 'core/* and security/*', toLayer: 'tools/*' }]);
  });

  it('is deterministic and renders every format', () => {
    const again = buildStructureMap(root);
    for (const f of ['terminal', 'markdown', 'json', 'mermaid'] as const) expect(renderStructure(again, f)).toBe(renderStructure(map, f));
    expect(renderStructure(map, 'mermaid')).toContain('graph LR');
    expect(renderStructure(map, 'mermaid')).toContain('-->|10|');
    expect(renderStructure(map, 'terminal')).toContain('layering violations: 1');
  });

  it('CLI returns 0 with issues found, writes --out, and 1 on a bad option', async () => {
    const out = path.join(root, '..', `structure-${path.basename(root)}.json`);
    expect(await runStructureCli(['--repo', root, '--json', '--out', out])).toBe(0);
    expect(JSON.parse(fs.readFileSync(out, 'utf-8')).summary.edges).toBe(30);
    fs.rmSync(out);
    expect(await runStructureCli(['--bogus'])).toBe(1);
  });
});

describe('module references beyond import declarations', () => {
  it('re-exports and dynamic import() are edges, so their targets are not orphans', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-structure-refs-'));
    const w = (rel: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
    w('src/cli.ts', "export async function run() { const m = await import('../core/lazy.js'); return m.lazy(); }\nimport { api } from '../core/facade.js';\nexport const x = api;\n");
    w('core/facade.ts', "export { helper as api } from './impl.js';\n");
    w('core/impl.ts', 'export const helper = 1;\n');
    w('core/lazy.ts', 'export const lazy = () => 2;\n');
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const map = buildStructureMap(dir);
    const edges = map.edges.map((e) => `${e.from} -> ${e.to}`);
    expect(edges).toContain('src/cli.ts -> core/lazy.ts');
    expect(edges).toContain('core/facade.ts -> core/impl.ts');
    expect(map.orphans.map((o) => o.path)).toEqual([]);
  });
});

