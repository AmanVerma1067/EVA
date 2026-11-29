import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { SelfHealingLoop } from '../../../core/refactor/SelfHealingLoop.js';

// Real files, real `node` test command: apply -> test -> roll back on failure.
describe('SelfHealingLoop end to end (temp dir, real test command)', () => {
  let dir: string;
  const CALC = 'export function total(a, b) {\n  return a + b;\n}\n';
  const HELPER = 'export const TAX = 0;\n';
  const CHECK = "import { total } from './calc.mjs';\nimport { TAX } from './helper.mjs';\nif (total(2, 3) !== 5 || TAX !== 0) { console.error('regression'); process.exit(1); }\n";

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-heal-'));
    fs.writeFileSync(path.join(dir, 'calc.mjs'), CALC);
    fs.writeFileSync(path.join(dir, 'helper.mjs'), HELPER);
    fs.writeFileSync(path.join(dir, 'check.mjs'), CHECK);
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const loop = () => new SelfHealingLoop({ workspaceRoot: dir });
  const read = (f: string) => fs.readFileSync(path.join(dir, f), 'utf-8');

  it('commits a refactor that keeps tests green', async () => {
    const r = await loop().executeRefactor({
      targetFiles: ['calc.mjs'],
      refactorGoal: 'rename params',
      skipYagni: true,
      testCommand: 'node check.mjs',
      patches: [{ filePath: 'calc.mjs', edits: [{ target: 'a + b', replacement: 'b + a' }] }],
    });
    expect(r.status).toBe('SUCCESS');
    expect(read('calc.mjs')).toContain('b + a');
    expect(fs.existsSync(path.join(dir, '.eva_refactor_backup'))).toBe(false);
  });

  it('rolls back every patched file (even ones missing from targetFiles) when tests fail', async () => {
    const r = await loop().executeRefactor({
      targetFiles: ['calc.mjs'],
      refactorGoal: 'break things',
      skipYagni: true,
      testCommand: 'node check.mjs',
      patches: [
        { filePath: 'calc.mjs', edits: [{ target: 'a + b', replacement: 'a - b' }] },
        { filePath: 'helper.mjs', edits: [{ target: 'TAX = 0', replacement: 'TAX = 1' }] },
      ],
    });
    expect(r.status).toBe('ROLLED_BACK');
    expect(r.rollbackOccurred).toBe(true);
    expect(read('calc.mjs')).toBe(CALC);
    expect(read('helper.mjs')).toBe(HELPER);
    expect(r.testSummary?.exitCode).toBe(1);
  });

  it('rolls back when a patch introduces a hardcoded secret', async () => {
    const r = await loop().executeRefactor({
      targetFiles: ['calc.mjs'],
      refactorGoal: 'add key',
      skipYagni: true,
      testCommand: 'node check.mjs',
      patches: [{ filePath: 'calc.mjs', edits: [{ target: '  return a + b;', replacement: '  const k = "AKIAZ7VRSQ2K4NDXHWPT";\n  return a + b + k.length * 0;' }] }],
    });
    expect(r.status).toBe('ROLLED_BACK');
    expect(read('calc.mjs')).toBe(CALC);
  });

  it('writes nothing when a patch target does not match', async () => {
    const r = await loop().executeRefactor({
      targetFiles: ['calc.mjs'],
      refactorGoal: 'bad edit',
      skipYagni: true,
      testCommand: 'node check.mjs',
      patches: [
        { filePath: 'helper.mjs', edits: [{ target: 'TAX = 0', replacement: 'TAX = 9' }] },
        { filePath: 'calc.mjs', edits: [{ target: 'does not exist', replacement: 'x' }] },
      ],
    });
    expect(r.status).toBe('ROLLED_BACK');
    expect(read('helper.mjs')).toBe(HELPER);
  });
});
