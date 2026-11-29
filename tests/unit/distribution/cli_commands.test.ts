import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { runCli } from '../../../src/cli.js';

describe('EVA CLI Subcommand Family', () => {
  let tempHome: string;
  const originalEnvHome = process.env.EVA_HOME;
  let logOutput: string[] = [];
  let errorOutput: string[] = [];

  beforeEach(() => {
    tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-cli-test-'));
    process.env.EVA_HOME = tempHome;
    logOutput = [];
    errorOutput = [];
    vi.spyOn(console, 'log').mockImplementation((...msgs) => {
      logOutput.push(msgs.join(' '));
    });
    vi.spyOn(console, 'error').mockImplementation((...msgs) => {
      errorOutput.push(msgs.join(' '));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalEnvHome) {
      process.env.EVA_HOME = originalEnvHome;
    } else {
      delete process.env.EVA_HOME;
    }
    try {
      fs.rmSync(tempHome, { recursive: true, force: true });
    } catch {}
  });

  it('runs setup successfully', async () => {
    const code = await runCli(['setup']);
    expect(code).toBe(0);
    const combined = logOutput.join('\n');
    expect(combined).toContain('EVA private workspace initialized');
    expect(fs.existsSync(path.join(tempHome, 'config', 'settings.json'))).toBe(true);
  });

  it('runs doctor and outputs report', async () => {
    // Setup first
    await runCli(['setup']);
    logOutput = [];

    const code = await runCli(['doctor']);
    expect([0, 1]).toContain(code);
    const combined = logOutput.join('\n');
    expect(combined).toContain('EVA Diagnostics Report');
    expect(combined).toContain('Platform');
    expect(combined).toContain('EVA home');
  });

  it('runs status and reports storage and AI connection', async () => {
    await runCli(['setup']);
    logOutput = [];

    const code = await runCli(['status']);
    expect(code).toBe(0);
    const combined = logOutput.join('\n');
    expect(combined).toContain('EVA System Status:');
    expect(combined).toContain('Workspace Home:');
    expect(combined).toContain('AI Connection:');
  });

  it('manages permissions via CLI: list, grant, deny, revoke', async () => {
    await runCli(['setup']);
    logOutput = [];

    // List
    let code = await runCli(['permissions', 'list']);
    expect(code).toBe(0);
    expect(logOutput.join('\n')).toContain('SYSTEM_INFO');

    // Grant
    logOutput = [];
    code = await runCli(['permissions', 'grant', 'APPLICATION_CONTROL']);
    expect(code).toBe(0);
    expect(logOutput.join('\n')).toContain("Updated capability 'APPLICATION_CONTROL' state to GRANTED");

    // Deny
    logOutput = [];
    code = await runCli(['permissions', 'deny', 'APPLICATION_CONTROL']);
    expect(code).toBe(0);
    expect(logOutput.join('\n')).toContain("Updated capability 'APPLICATION_CONTROL' state to DENIED");

    // Revoke
    logOutput = [];
    code = await runCli(['permissions', 'revoke', 'APPLICATION_CONTROL']);
    expect(code).toBe(0);
    expect(logOutput.join('\n')).toContain("Updated capability 'APPLICATION_CONTROL' state to REVOKED");
  });

  it('lists models and tests dynamic routing via CLI', async () => {
    // Models list
    let code = await runCli(['models', 'list']);
    expect(code).toBe(0);
    expect(logOutput.join('\n')).toContain('Registered AI Models:');

    // Models test
    logOutput = [];
    code = await runCli(['models', 'test']);
    expect(code).toBe(0);
    expect(logOutput.join('\n')).toContain('Testing Dynamic AI Router');
    expect(logOutput.join('\n')).toContain('claude-haiku-5-5');
  });

  it('displays and updates config via CLI', async () => {
    await runCli(['setup']);
    logOutput = [];

    // Show
    let code = await runCli(['config', 'show']);
    expect(code).toBe(0);
    expect(logOutput.join('\n')).toContain('releaseChannel');

    // Set
    logOutput = [];
    code = await runCli(['config', 'set', 'customKey', 'testValue']);
    expect(code).toBe(0);

    // Get
    logOutput = [];
    code = await runCli(['config', 'get', 'customKey']);
    expect(code).toBe(0);
    expect(logOutput.join('\n')).toContain('testValue');
  });

  it('checks updates via CLI', async () => {
    const code = await runCli(['update', '--check']);
    expect(code).toBe(0);
    expect(logOutput.join('\n')).toContain('Checking for EVA updates');
  });

  it('displays help when requested or without command', async () => {
    const code = await runCli(['--help']);
    expect(code).toBe(0);
    expect(logOutput.join('\n')).toContain('EVA — Private Developer AI Operating Layer');
  });

  describe('context, tokens, quality and audit commands', () => {
    let repo: string;
    let stdout: string[];

    beforeEach(() => {
      repo = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-cli-repo-'));
      fs.mkdirSync(path.join(repo, 'src'));
      fs.writeFileSync(
        path.join(repo, 'src', 'auth.ts'),
        'export function verifyToken(token: string): boolean {\n  return token.length > 3;\n}\n'
      );
      fs.writeFileSync(path.join(repo, 'src', 'other.ts'), 'export const unrelated = 1;\n');
      fs.writeFileSync(
        path.join(repo, 'tsconfig.json'),
        JSON.stringify({ compilerOptions: { strict: true, noEmit: true, module: 'NodeNext', moduleResolution: 'NodeNext', target: 'ES2022' }, include: ['src'] })
      );
      fs.symlinkSync(path.join(process.cwd(), 'node_modules'), path.join(repo, 'node_modules'));
      vi.spyOn(process, 'cwd').mockReturnValue(repo);
      stdout = [];
      vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
        stdout.push(String(chunk));
        return true;
      });
    });

    afterEach(() => {
      fs.rmSync(repo, { recursive: true, force: true });
    });

    it('context prints a pack to stdout and a summary to stderr', async () => {
      const code = await runCli(['context', 'fix verifyToken token check']);
      expect(code).toBe(0);
      expect(stdout.join('')).toContain('verifyToken');
      expect(errorOutput.join('\n')).toContain('EVA context');
    });

    it('tokens analyze prints exact counts and no estimates', async () => {
      const code = await runCli(['tokens', 'analyze', 'verifyToken token check']);
      expect(code).toBe(0);
      const out = logOutput.join('\n');
      expect(out).toContain('exact counts');
      expect(out).toMatch(/EVA pack:\s+[\d,]+ chars\s+[\d,]+ lines/);
      expect(out).toMatch(/Repo source:\s+[\d,]+ chars/);
      expect(out).toContain('eva tokens measure');
      expect(out).not.toMatch(/estimated|naive|savings/i);
    });

    it('context summary shows exact characters and lines', async () => {
      await runCli(['context', 'fix verifyToken token check']);
      const err = errorOutput.join('\n');
      expect(err).toMatch(/EVA context: [\d,]+ chars, [\d,]+ lines/);
      expect(err).not.toContain('estimated');
    });

    it('tokens measure without a task prints usage', async () => {
      expect(await runCli(['tokens', 'measure'])).toBe(2);
      expect(errorOutput.join('\n')).toContain('Usage: eva tokens measure');
    });

    it('gate exits 1 on a type error', async () => {
      fs.writeFileSync(path.join(repo, 'src', 'bad.ts'), 'export const x: number = "nope";\n');
      const code = await runCli(['gate']);
      expect(code).toBe(1);
      expect(logOutput.join('\n')).toContain('✗');
    }, 60_000);

    it('logs verify reports VALID on a fresh log and BROKEN on a tampered one', async () => {
      expect(await runCli(['logs', 'verify'])).toBe(0);
      expect(logOutput.join('\n')).toContain('VALID');

      const auditPath = path.join(tempHome, 'audit', 'audit.log');
      fs.mkdirSync(path.dirname(auditPath), { recursive: true });
      fs.writeFileSync(auditPath, '{"not":"a valid record"}\n');
      expect(await runCli(['logs', 'verify'])).toBe(1);
      expect(errorOutput.join('\n')).toContain('BROKEN at line 1');
    });
  });
});
