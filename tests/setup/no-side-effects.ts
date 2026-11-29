/**
 * Loaded before every test file (vitest.config.ts → setupFiles).
 *
 * 1. Tests never touch the developer's real EVA state (audit log, token radar, permissions, memory).
 * 2. Tests never launch apps or messaging (WhatsApp, browsers, VS Code), never drive the UI with AppleScript,
 *    and never call the real Claude Code CLI. A test that needs one of these must inject a runner.
 *    Blocked attempts fail with code EVA_TEST_GUARD and are logged to stderr.
 */
import { vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

process.env.EVA_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-test-home-'));
process.env.EVA_PROJECTS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-test-projects-'));

async function guardChildProcess(real: typeof import('node:child_process')) {
  const util = await import('node:util');
  const { EventEmitter } = await import('node:events');
  const pathMod = await import('node:path');
  const BLOCKED = new Set(['open', 'osascript', 'code', 'claude']);

  const refusal = (what: string) => {
    process.stderr.write(`[eva-test-guard] blocked "${what}" in a test: inject a runner instead\n`);
    return Object.assign(new Error(`EVA test guard: refused to run "${what}" during tests`), { code: 'EVA_TEST_GUARD' });
  };
  const blockedFile = (file: unknown, args: unknown): string | undefined => {
    if (typeof file !== 'string' || !BLOCKED.has(pathMod.basename(file))) return undefined;
    return [file, ...(Array.isArray(args) ? args : [])].join(' ').slice(0, 160);
  };
  const blockedCommand = (command: unknown): string | undefined => {
    if (typeof command !== 'string') return undefined;
    const first = command.trim().split(/\s+/)[0] ?? '';
    return BLOCKED.has(pathMod.basename(first)) ? command.slice(0, 160) : undefined;
  };
  const fakeChild = (err: Error) => {
    const child = Object.assign(new EventEmitter(), {
      stdin: { write: () => true, end: () => undefined },
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill: () => true,
      pid: undefined,
    });
    process.nextTick(() => {
      if (child.listenerCount('error') > 0) child.emit('error', err);
      child.emit('exit', 1, null);
      child.emit('close', 1, null);
    });
    return child;
  };
  const lastFn = (args: unknown[]) => args.find((a): a is (...x: unknown[]) => void => typeof a === 'function');

  const execFile = Object.assign(
    (file: string, ...rest: unknown[]) => {
      const what = blockedFile(file, rest[0]);
      if (!what) return (real.execFile as (...a: unknown[]) => unknown)(file, ...rest);
      const err = refusal(what);
      const cb = lastFn(rest);
      if (cb) process.nextTick(() => cb(err, '', ''));
      return fakeChild(err);
    },
    {
      [util.promisify.custom]: (file: string, args?: unknown, opts?: unknown) => {
        const what = blockedFile(file, args);
        return what ? Promise.reject(refusal(what)) : (util.promisify(real.execFile) as (...a: unknown[]) => Promise<unknown>)(file, args, opts);
      },
    },
  );

  const exec = Object.assign(
    (command: string, ...rest: unknown[]) => {
      const what = blockedCommand(command);
      if (!what) return (real.exec as (...a: unknown[]) => unknown)(command, ...rest);
      const err = refusal(what);
      const cb = lastFn(rest);
      if (cb) process.nextTick(() => cb(err, '', ''));
      return fakeChild(err);
    },
    {
      [util.promisify.custom]: (command: string, opts?: unknown) => {
        const what = blockedCommand(command);
        return what ? Promise.reject(refusal(what)) : (util.promisify(real.exec) as (...a: unknown[]) => Promise<unknown>)(command, opts);
      },
    },
  );

  const spawn = (cmd: string, ...rest: unknown[]) => {
    const what = blockedFile(cmd, rest[0]);
    return what ? fakeChild(refusal(what)) : (real.spawn as (...a: unknown[]) => unknown)(cmd, ...rest);
  };
  const execFileSync = (file: string, ...rest: unknown[]) => {
    const what = blockedFile(file, rest[0]);
    if (what) throw refusal(what);
    return (real.execFileSync as (...a: unknown[]) => unknown)(file, ...rest);
  };
  const execSync = (command: string, ...rest: unknown[]) => {
    const what = blockedCommand(command);
    if (what) throw refusal(what);
    return (real.execSync as (...a: unknown[]) => unknown)(command, ...rest);
  };
  const spawnSync = (cmd: string, ...rest: unknown[]) => {
    const what = blockedFile(cmd, rest[0]);
    if (!what) return (real.spawnSync as (...a: unknown[]) => unknown)(cmd, ...rest);
    return { pid: 0, status: 1, signal: null, output: [], stdout: '', stderr: '', error: refusal(what) };
  };

  return { ...real, default: { ...real, execFile, exec, spawn, execFileSync, execSync, spawnSync }, execFile, exec, spawn, execFileSync, execSync, spawnSync };
}

vi.mock('node:child_process', async (importOriginal) => guardChildProcess(await importOriginal()));
vi.mock('child_process', async (importOriginal) => guardChildProcess(await importOriginal()));
