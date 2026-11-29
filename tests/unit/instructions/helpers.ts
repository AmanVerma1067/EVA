import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'eva-ins-'));

export function doc(o: { name: string; kind?: string; applies?: string; keywords?: string; priority?: number; command?: string; rules?: number; extra?: string; banned?: string[] }): string {
  const rules = Array.from({ length: o.rules ?? 5 }, (_, i) => `- rule ${o.name} ${i + 1}`).join('\n');
  const fm = [`name: ${o.name}`, `title: ${o.name} title`, `kind: ${o.kind ?? 'guideline'}`, `applies: ${o.applies ?? 'always'}`];
  if (o.keywords !== undefined) fm.push(`keywords: [${o.keywords}]`);
  fm.push(`priority: ${o.priority ?? 50}`, `summary: summary of ${o.name}`);
  if (o.command) fm.push(`command: ${o.command}`);
  const banned = o.banned ? `\n## Banned phrases\n${o.banned.map((b) => `- ${b}`).join('\n')}\n` : '';
  return `---\n${fm.join('\n')}\n---\n# ${o.name}\n\n## Rules\n${rules}\n\n## Checklist\n- [ ] shared check\n- [ ] check ${o.name}\n${o.extra ?? ''}${banned}`;
}

export function write(dir: string, file: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), content);
}

/** An instructions dir under a fresh temp root; returns both. */
export function fixture(files: Record<string, string>): { root: string; dir: string } {
  const root = tmp();
  const dir = path.join(root, 'instructions');
  for (const [f, c] of Object.entries(files)) write(dir, f, c);
  return { root, dir };
}
