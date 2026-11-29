/** `eva nonsense [--include-tests] [--json] [--kind <k>] [paths...]`: a report, always exit 0 (the gate decides blocking). */
import * as fs from 'node:fs';
import * as path from 'node:path';

import { findNonsense, type NonsenseFinding, type NonsenseKind } from './NonsenseFinder.js';
import { NONSENSE_KINDS } from './NonsenseTypes.js';
import { listSourceFiles } from './RepoFiles.js';

const TOP = 25;

interface Parsed {
  includeTests: boolean;
  json: boolean;
  kind?: NonsenseKind;
  paths: string[];
}

function parseArgs(args: string[]): Parsed {
  const p: Parsed = { includeTests: false, json: false, paths: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--include-tests') p.includeTests = true;
    else if (a === '--json') p.json = true;
    else if (a === '--kind') p.kind = args[++i] as NonsenseKind;
    else p.paths.push(a.replace(/^\.\//, '').replace(/\/$/, ''));
  }
  return p;
}

const fmt = (f: NonsenseFinding): string => `  ${f.file}:${f.line}${f.endLine > f.line ? `-${f.endLine}` : ''}  ${f.kind} [${f.rule}]  ${f.detail}${f.loc ? `  (${f.loc} loc)` : ''}`;

export function runNonsenseCli(args: string[], root = process.cwd()): number {
  const p = parseArgs(args);
  if (p.kind && !NONSENSE_KINDS.includes(p.kind)) {
    console.log(`unknown --kind "${p.kind}"; one of: ${NONSENSE_KINDS.join(', ')}`);
    return 0;
  }
  // A single folder argument outside the current repo is analyzed as its own root ("eva nonsense ../other-project").
  const single = p.paths.length === 1 ? path.resolve(root, p.paths[0]!) : undefined;
  if (single && fs.existsSync(single) && fs.statSync(single).isDirectory() && path.relative(root, single).startsWith('..')) {
    root = single;
    p.paths = [];
  }
  const onlyFiles = p.paths.length ? listSourceFiles(root).filter((f) => p.paths.some((x) => f === x || f.startsWith(`${x}/`))) : undefined;
  const r = findNonsense(root, { includeTests: p.includeTests, onlyFiles });
  const shown = p.kind ? r.findings.filter((f) => f.kind === p.kind) : r.findings;
  if (p.json) {
    console.log(JSON.stringify({ ...r, findings: shown }, null, 2));
    return 0;
  }
  console.log(`eva nonsense: ${r.filesAnalyzed} file(s) in ${r.ms}ms${p.includeTests ? ' (tests included)' : ''}`);
  for (const k of NONSENSE_KINDS) console.log(`  ${k.padEnd(20)} ${String(r.byKind[k].count).padStart(5)}  ${String(r.byKind[k].loc).padStart(6)} deletable loc`);
  console.log(`  markers: ${Object.entries(r.markers).map(([m, n]) => `${m} ${n}`).join(', ')}`);
  const top = [...shown].sort((a, b) => b.loc - a.loc || a.file.localeCompare(b.file)).slice(0, TOP);
  console.log(`\nTop ${top.length} of ${shown.length} finding(s)${p.kind ? ` (kind ${p.kind})` : ''}:`);
  top.forEach((f) => console.log(fmt(f)));
  return 0;
}
