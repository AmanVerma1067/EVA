import { describe, it, expect, afterEach } from 'vitest';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { escapeAppleScriptString } from '../../../tools/macos/appleScript.js';
import { findMacAppPids, AppLaunchTool } from '../../../tools/application/AppLaunchTool.js';
import { findCodeCli, VSCodeTool } from '../../../tools/developer/VSCodeTool.js';
import { parseThermalElevated } from '../../../tools/system/MacSystemStatusTool.js';
import { fetchHtml } from '../../../tools/browser/BrowserTool.js';
import { WhatsAppTool, WhatsAppCallTool, WhatsAppVideoCallTool } from '../../../tools/messaging/WhatsAppTool.js';
import { ExecutionContext } from '../../../core/tools/ToolContract.js';

const ctx: ExecutionContext = {
  taskId: 't', sessionId: 's', deviceId: 'd', workspaceRoot: process.cwd(), abortSignal: new AbortController().signal,
};

describe('AppleScript escaping', () => {
  it('escapes backslashes, quotes and newlines', () => {
    expect(escapeAppleScriptString('a\\b"c\nd')).toBe('a\\\\b\\"c\\nd');
    expect(escapeAppleScriptString('x" & y')).toBe('x\\" & y');
  });
});

describe('process checks', () => {
  it('uses exact names, no fuzzy matching, and falls back to System Events', async () => {
    const calls: string[][] = [];
    const run = async (cmd: string, args: string[]) => {
      calls.push([cmd, ...args]);
      if (cmd === 'pgrep') throw new Error('exit 1');
      return '123, 456';
    };
    const pids = await findMacAppPids('Visual Studio Code', undefined, run);
    expect(pids).toEqual([123, 456]);
    expect(calls.some((c) => c.includes('-fi') || c.includes('-i'))).toBe(false);
    expect(calls.some((c) => c[0] === 'pgrep' && c.includes('Code'))).toBe(true);
  });

  it('returns no pids when nothing is found', async () => {
    const run = async () => { throw new Error('nope'); };
    expect(await findMacAppPids('Nonexistent', undefined, run)).toEqual([]);
  });

  it('AppLaunchTool.verify fails when process is absent and when the check throws', async () => {
    const ok = { success: true, data: { launched: true, appName: 'Notes', message: '' } } as any;
    const absent = new AppLaunchTool({ verifier: async () => false });
    expect((await absent.verify({ appName: 'Notes' }, ok, ctx)).verified).toBe(false);
    const broken = new AppLaunchTool({ verifier: async () => { throw new Error('boom'); } });
    const v = await broken.verify({ appName: 'Notes' }, ok, ctx);
    expect(v.verified).toBe(false);
    expect(v.status).toBe('FAILED');
  });

  it('VSCodeTool.verify fails when the launch failed', async () => {
    const v = await new VSCodeTool({ runner: async () => true }).verify(
      {}, { success: false, error: { code: 'X', message: 'bad', category: 'recoverable' } } as any, ctx);
    expect(v.verified).toBe(false);
  });
});

describe('findCodeCli', () => {
  it('prefers `which code`, then common paths, then null', async () => {
    expect(await findCodeCli(async () => '/x/code\n', (p) => p === '/x/code')).toBe('/x/code');
    const fail = async () => { throw new Error('no'); };
    expect(await findCodeCli(fail, (p) => p === '/usr/local/bin/code')).toBe('/usr/local/bin/code');
    expect(await findCodeCli(fail, () => false)).toBeNull();
  });
});

describe('thermal parsing', () => {
  it('treats Nominal as normal even though the word "pressure" appears', () => {
    expect(parseThermalElevated('Note: No thermal warning level has been recorded\nThermal_Pressure = Nominal\nCPU_Speed_Limit = 100')).toBe(false);
  });
  it('flags non-nominal pressure and reduced CPU limit', () => {
    expect(parseThermalElevated('Thermal_Pressure = Moderate')).toBe(true);
    expect(parseThermalElevated('CPU_Speed_Limit = 70')).toBe(true);
    expect(parseThermalElevated('thermal warning level = 2')).toBe(true);
  });
});

describe('browser redirects', () => {
  let server: http.Server;
  afterEach(() => new Promise<void>((r) => server.close(() => r())));

  it('follows redirects and sends a User-Agent; stops after 5', async () => {
    let ua = '';
    server = http.createServer((req, res) => {
      if (req.url === '/final') { ua = String(req.headers['user-agent']); res.end('<title>ok</title>'); }
      else if (req.url === '/loop') { res.statusCode = 302; res.setHeader('location', '/loop'); res.end(); }
      else { res.statusCode = 301; res.setHeader('location', '/final'); res.end(); }
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    expect(await fetchHtml(`${base}/start`)).toContain('ok');
    expect(ua).toContain('EVA-Agent');
    await expect(fetchHtml(`${base}/loop`)).rejects.toThrow(/redirect/i);
  });
});

describe('WhatsApp', () => {
  it('send, call and video call require confirmation (SENSITIVE)', () => {
    expect(new WhatsAppTool().riskLevel).toBe('SENSITIVE');
    expect(new WhatsAppCallTool().riskLevel).toBe('SENSITIVE');
    expect(new WhatsAppVideoCallTool().riskLevel).toBe('SENSITIVE');
  });
  it('verify does not confirm a message that was only drafted', async () => {
    const tool = new WhatsAppTool();
    const v = await tool.verify({ recipient: 'A', message: 'hi' }, {
      success: true, data: { sent: false, recipient: 'A', message: 'hi', deliveryStatus: 'Drafted' },
    } as any, ctx);
    expect(v.verified).toBe(false);
  });
});
