/** Renderers for StructureMap: terminal, markdown, json, mermaid. */

import { HUB_FAN_IN, OVERSIZED_FILE_LINES, OVERSIZED_SYMBOL_LINES, type StructureFormat, type StructureMap } from './StructureTypes.js';

const MAX_LIST = 25;

function summaryLines(m: StructureMap): string[] {
  const s = m.summary;
  return [
    `files: ${s.files}`, `import edges: ${s.edges}`, `external imports: ${s.externalImports}`, `unresolved relative imports: ${s.unresolvedImports}`,
    `import cycles: ${s.cycles}`, `orphan files: ${s.orphans} (${s.orphanLines} lines), imported only by tests: ${s.testOnlyOrphans}`,
    `oversized files (>${OVERSIZED_FILE_LINES} lines): ${s.oversizedFiles}`, `oversized symbols (>${OVERSIZED_SYMBOL_LINES} lines): ${s.bigSymbols}`,
    `layering violations: ${s.layeringViolations}`, `hubs (fan-in >= ${HUB_FAN_IN}): ${s.hubs}`,
  ];
}

function limited<T>(items: T[], fmt: (t: T) => string[]): string[] {
  const out = items.slice(0, MAX_LIST).flatMap(fmt);
  if (items.length > MAX_LIST) out.push(`  ... ${items.length - MAX_LIST} more (use --json for all)`);
  return out.length ? out : ['  none'];
}

function sections(m: StructureMap): [string, string[]][] {
  return [
    ['Top hubs', limited(m.hubs, (h) => [`  ${h.path}: fan-in ${h.fanIn}. ${h.text}`])],
    ['Import cycles', limited(m.cycles, (c) => [`  ${c.selfImport ? 'self-import' : `${c.files.length} files`}: ${c.path.join(' -> ')}`, `    files: ${c.files.join(', ')}`, `    ${m.cutSuggestions.find((x) => x.file === c.cut.from && x.text.includes(c.cut.to))?.text ?? ''}`])],
    ['Orphan files', limited(m.orphans, (o) => [`  ${o.path} (${o.lines} lines)${o.testOnly ? ` imported only by tests (${o.testImporters.length})` : ' TRUE ORPHAN'}`])],
    ['Oversized modules', limited(m.oversized, (o) => [`  ${o.path}: ${o.lines} lines`, ...o.topSymbols.map((s) => `    ${s.name} (${s.kind}) ${s.lines} lines at ${s.startLine}-${s.endLine}`), ...o.suggestions.map((s) => `    -> ${s.text}`)])],
    ['Layering violations', limited(m.violations, (v) => [`  ${v.file}:${v.line} imports ${v.importPath} -> ${v.to} (${v.fromLayer} -> ${v.toLayer})`])],
    ['Module graph', limited(m.moduleEdges, (e) => [`  ${e.from} -> ${e.to}: ${e.count}`])],
  ];
}

const terminal = (m: StructureMap): string =>
  [`EVA structure: ${m.repoRoot}`, '', 'Summary', ...summaryLines(m).map((l) => `  ${l}`), ...sections(m).flatMap(([t, b]) => ['', t, ...b])].join('\n') + '\n';

const markdown = (m: StructureMap): string =>
  ['# Repo structure', '', '## Summary', '', ...summaryLines(m).map((l) => `- ${l}`),
    ...sections(m).flatMap(([t, b]) => ['', `## ${t}`, '', '```text', ...b, '```']), '', '## Module graph (mermaid)', '', '```mermaid', mermaid(m).trimEnd(), '```', ''].join('\n');

const id = (s: string): string => 'm_' + s.replace(/[^A-Za-z0-9]/g, '_');

export function mermaid(m: StructureMap): string {
  const nodes = m.modules.map((x) => `  ${id(x)}["${x}"]`);
  const edges = m.moduleEdges.map((e) => `  ${id(e.from)} -->|${e.count}| ${id(e.to)}`);
  return ['graph LR', ...nodes, ...edges].join('\n') + '\n';
}

export function renderStructure(m: StructureMap, format: StructureFormat): string {
  if (format === 'json') return JSON.stringify(m, null, 2) + '\n';
  if (format === 'markdown') return markdown(m);
  if (format === 'mermaid') return mermaid(m);
  return terminal(m);
}
