import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { IncomingMessage } from 'node:http';
import { checkLoopbackRequest, isLoopbackHost, assertLoopbackBind, LOOPBACK_HOST } from '../../security/policy/LoopbackGuard.js';
import { shellQuote } from '../../tools/claude/ClaudeCodeTool.js';
import { askOperatorApproval } from '../../src/index.js';
import { AuditLogger, verifyAuditFile } from '../../security/audit/AuditLogger.js';
import { ConfigSchema } from '../../core/config/Config.js';

const req = (headers: Record<string, string>) => ({ headers }) as unknown as IncomingMessage;

describe('loopback guard', () => {
  it('accepts loopback Host headers with optional port', () => {
    for (const h of ['localhost', 'localhost:8765', '127.0.0.1:8765', '[::1]:8765']) expect(isLoopbackHost(h)).toBe(true);
  });
  it('rejects non-loopback / missing Host (DNS rebinding, LAN)', () => {
    for (const h of ['evil.com', 'evil.com:8765', '192.168.1.5:8765', 'localhost.evil.com', '0.0.0.0:8765', undefined]) {
      expect(isLoopbackHost(h as string | undefined)).toBe(false);
    }
    expect(checkLoopbackRequest(req({ host: 'evil.com' }), false)).toMatch(/Host/);
  });
  it('rejects non-loopback Origin on strict requests only', () => {
    const r = req({ host: 'localhost:8765', origin: 'https://evil.com' });
    expect(checkLoopbackRequest(r, true)).toMatch(/Origin/);
    expect(checkLoopbackRequest(r, false)).toBeNull();
    expect(checkLoopbackRequest(req({ host: 'localhost:8765', origin: 'http://localhost:8765' }), true)).toBeNull();
    expect(checkLoopbackRequest(req({ host: 'localhost:8765' }), true)).toBeNull();
  });
  it('binds to loopback only', () => {
    expect(LOOPBACK_HOST).toBe('127.0.0.1');
    expect(() => assertLoopbackBind('0.0.0.0')).toThrow(/local-only/);
    expect(() => ConfigSchema.parse({ server: { host: '0.0.0.0' } })).toThrow();
    expect(ConfigSchema.parse({}).server.host).toBe('127.0.0.1');
  });
});

describe('shell quoting', () => {
  it('neutralizes command substitution and embedded quotes', () => {
    expect(shellQuote('hi $(rm -rf ~) `id` it\'s')).toBe(`'hi $(rm -rf ~) \`id\` it'\\''s'`);
  });
});

describe('operator approval', () => {
  const info = { toolName: 'fs.delete', riskLevel: 'CRITICAL', parameters: { path: 'x' } };
  it('denies on non-TTY without asking', async () => {
    let asked = false;
    expect(await askOperatorApproval(info, { isTTY: false, ask: async () => { asked = true; return 'y'; } })).toBe(false);
    expect(asked).toBe(false);
  });
  it('denies on n / empty, approves only on y', async () => {
    const ask = (a: string) => async () => a;
    expect(await askOperatorApproval(info, { isTTY: true, ask: ask('n') })).toBe(false);
    expect(await askOperatorApproval(info, { isTTY: true, ask: ask('') })).toBe(false);
    expect(await askOperatorApproval(info, { isTTY: true, ask: ask('y') })).toBe(true);
  });
});

describe('audit chain verification', () => {
  it('detects a tampered line and survives restarts', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eva-audit-')), 'audit.log');
    const rec = (l: AuditLogger, t: string) => l.record({ state: 'REQUESTED', toolName: t, sessionId: 's', deviceId: 'd', taskId: 't' });
    rec(new AuditLogger({ logFilePath: file }), 'a');
    rec(new AuditLogger({ logFilePath: file }), 'b'); // new instance = restart
    rec(new AuditLogger({ logFilePath: file }), 'c');
    expect(verifyAuditFile(file)).toEqual({ valid: true, entries: 3 });

    const lines = fs.readFileSync(file, 'utf-8').trim().split('\n');
    lines[1] = lines[1].replace('"toolName":"b"', '"toolName":"evil"');
    fs.writeFileSync(file, lines.join('\n') + '\n');
    expect(verifyAuditFile(file)).toEqual({ valid: false, entries: 3, brokenAtLine: 2 });
  });
});
