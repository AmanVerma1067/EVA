/** `eva structure [--json] [--markdown] [--mermaid] [--out file] [--repo path]`. Exit 0 even with issues (a map, not a gate). */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildStructureMap, renderStructure, type StructureFormat } from './StructureMap.js';

function parse(args: string[]): { format: StructureFormat; out?: string; repo: string } {
  const o: { format: StructureFormat; out?: string; repo: string } = { format: 'terminal', repo: process.cwd() };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--json') o.format = 'json';
    else if (a === '--markdown') o.format = 'markdown';
    else if (a === '--mermaid') o.format = 'mermaid';
    else if (a === '--out' || a === '--repo') {
      const v = args[++i];
      if (!v) throw new Error(`${a} needs a value`);
      if (a === '--out') o.out = v; else o.repo = path.resolve(v);
    } else throw new Error(`unknown option ${a}`);
  }
  return o;
}

export async function runStructureCli(args: string[]): Promise<number> {
  try {
    const o = parse(args);
    const text = renderStructure(buildStructureMap(o.repo), o.format);
    if (o.out) { fs.writeFileSync(o.out, text); console.log(`wrote ${o.out}`); } else process.stdout.write(text);
    return 0;
  } catch (e) {
    console.error(`eva structure: ${(e as Error).message}`);
    return 1;
  }
}
