import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findSlop, scanSlop } from '../../../core/instructions/Unslop.js';
import { tmp, write } from './helpers.js';

const P = ['delve', 'robust solution'];

describe('findSlop', () => {
  it('code: only comments are checked', () => {
    const code = ['const delve = 1;', 'const s = "robust solution // x";', '// we delve here', '/* a', ' robust solution */', 'delve(); // fine'].join('\n');
    expect(findSlop(code, P, { codeComments: true }).map((f) => [f.line, f.phrase])).toEqual([[3, 'delve'], [5, 'robust solution']]);
  });
  it('py hash comments and html comments', () => {
    expect(findSlop('x = "#delve"\n# delve\n', P, { codeComments: true, ext: '.py' }).map((f) => f.line)).toEqual([2]);
    expect(findSlop('<p>delve</p>\n<!-- delve -->', P, { codeComments: true, ext: '.html' }).map((f) => f.line)).toEqual([2]);
  });
  it('md: whole words, case-insensitive, fenced blocks skipped', () => {
    const md = 'We Delve in\ndelves are fine\n```\ndelve\n```\nrobust  solution';
    expect(findSlop(md, P).map((f) => [f.line, f.phrase])).toEqual([[1, 'delve'], [6, 'robust solution']]);
    expect(findSlop('a robust   solution', P)).toHaveLength(1);
  });
  it('md: Banned phrases section is skipped', () => {
    expect(findSlop('## Banned phrases\n- delve\n\n## Rules\n- delve', P).map((f) => f.line)).toEqual([5]);
  });
});

describe('scanSlop', () => {
  it('walks dirs, skips node_modules, counts exactly', () => {
    const d = tmp();
    write(d, 'a.ts', '// delve\n');
    write(d, 'node_modules/x.ts', '// delve\n');
    write(d, 'n.md', 'delve\ndelve\n');
    write(d, 'img.png', 'delve');
    const r = scanSlop([d], P);
    expect(r).toMatchObject({ total: 3, filesScanned: 2 });
    expect(r.findings.map((f) => `${path.basename(f.file)}:${f.line}`).sort()).toEqual(['a.ts:1', 'n.md:1', 'n.md:2']);
  });
});
