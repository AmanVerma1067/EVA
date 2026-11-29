import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ToolRegistry } from '../../core/tools/ToolRegistry.js';
import { ToolRouter } from '../../core/tools/ToolRouter.js';
import { PolicyEngine } from '../../security/policy/PolicyEngine.js';
import { AuditLogger } from '../../security/audit/AuditLogger.js';
import { CapabilityPermissions, capabilityForTool } from '../../security/permissions/CapabilityPermissions.js';
import { TerminalExecTool } from '../../tools/terminal/TerminalExecTool.js';

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-capgate-'));
  const permissions = new CapabilityPermissions({ filePath: path.join(dir, 'permissions.json') });
  const registry = new ToolRegistry();
  registry.register(new TerminalExecTool());
  const router = new ToolRouter({
    registry,
    policyEngine: new PolicyEngine(),
    auditLogger: new AuditLogger({ logFilePath: path.join(dir, 'audit.log') }),
    permissions,
  });
  const dispatch = () =>
    router.dispatch({ toolName: 'terminal.exec', parameters: { command: 'echo hi' }, sessionId: 's', deviceId: 'd', taskId: 't' });
  return { permissions, dispatch };
}

describe('Capability gates are enforced at dispatch', () => {
  it('maps tools to capabilities, specific names before prefixes', () => {
    expect(capabilityForTool('terminal.exec')).toBe('TERMINAL_EXECUTION');
    expect(capabilityForTool('fs.write')).toBe('FILESYSTEM_WRITE');
    expect(capabilityForTool('fs.read')).toBe('FILESYSTEM_READ');
    expect(capabilityForTool('browser.read_page')).toBe('NETWORK_ACCESS');
    expect(capabilityForTool('whatsapp.send_message')).toBe('EXTERNAL_COMMUNICATION');
  });

  it('blocks a tool whose capability the user denied, before any approval prompt', async () => {
    const { permissions, dispatch } = setup();
    permissions.deny('TERMINAL_EXECUTION', 'test');
    const res = await dispatch();
    expect(res.success).toBe(false);
    expect(res.error?.code).toBe('CAPABILITY_DENIED');
  });

  it('leaves undecided capabilities to the risk-tier approval flow', async () => {
    const { dispatch } = setup();
    const res = await dispatch();
    expect(res.error?.code).toBe('HUMAN_APPROVAL_REQUIRED');
  });
});
