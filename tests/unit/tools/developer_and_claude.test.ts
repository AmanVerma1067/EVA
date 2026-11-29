import { describe, it, expect } from 'vitest';
import { WhatsAppCallTool, WhatsAppVideoCallTool } from '../../../tools/messaging/WhatsAppTool.js';
import { VSCodeTool } from '../../../tools/developer/VSCodeTool.js';
import { ClaudeReviewTool, ClaudeTaskTool, formatStreamLine } from '../../../tools/claude/ClaudeCodeTool.js';
import { AgentBrain } from '../../../core/planner/AgentBrain.js';
import { ToolRouter } from '../../../core/tools/ToolRouter.js';
import { ToolRegistry } from '../../../core/tools/ToolRegistry.js';
import { PolicyEngine } from '../../../security/policy/PolicyEngine.js';
import { AuditLogger } from '../../../security/audit/AuditLogger.js';
import { ExecutionContext } from '../../../core/tools/ToolContract.js';

const streamRun = (text: string, o: { model?: string; isError?: boolean } = {}) =>
  [
    { type: 'system', subtype: 'init', model: o.model ?? 'claude-sonnet-5-5' },
    { type: 'result', is_error: o.isError ?? false, result: text, usage: { input_tokens: 100, output_tokens: 50 }, total_cost_usd: 0.01, duration_ms: 5 },
  ].map((e) => JSON.stringify(e)).join('\n');

describe('Developer & Calling Tools + Complex AgentBrain Planning', () => {
  const dummyCtx: ExecutionContext = {
    taskId: 'task-dev',
    sessionId: 'sess-dev',
    deviceId: 'dev-dev',
    workspaceRoot: process.cwd(),
    abortSignal: new AbortController().signal,
  };

  describe('WhatsApp Voice & Video Calls', () => {
    it('should execute WhatsApp voice call with runner', async () => {
      let called = '';
      const tool = new WhatsAppCallTool({
        runner: async (recipient) => {
          called = recipient;
          return true;
        },
      });
      const res = await tool.execute({ recipient: 'Shivam' }, dummyCtx);
      expect(res.success).toBe(true);
      expect(called).toBe('Shivam');
      expect(res.data?.callType).toBe('voice');
    });

    it('should execute WhatsApp video call with runner', async () => {
      let videoCalled = '';
      const tool = new WhatsAppVideoCallTool({
        runner: async (recipient) => {
          videoCalled = recipient;
          return true;
        },
      });
      const res = await tool.execute({ recipient: 'Shivam' }, dummyCtx);
      expect(res.success).toBe(true);
      expect(videoCalled).toBe('Shivam');
      expect(res.data?.callType).toBe('video');
    });
  });

  describe('VSCodeTool', () => {
    it('should trigger open project', async () => {
      let openedPath = '';
      const tool = new VSCodeTool({
        runner: async (target) => {
          openedPath = target;
          return true;
        },
      });
      const res = await tool.execute({}, dummyCtx);
      expect(res.success).toBe(true);
      expect(openedPath).toBe(process.cwd());
    });
  });

  describe('Claude Code Integration Tools', () => {
    it('should execute project review with mock runner', async () => {
      const tool = new ClaudeReviewTool({
        runner: async () => 'Architecture: Solid TypeScript with strict typing. Security: PolicyEngine active.',
      });
      const res = await tool.execute({}, dummyCtx);
      expect(res.success).toBe(true);
      expect(res.data?.reviewSummary).toContain('Architecture: Solid');
      expect(res.data).toMatchObject({ tier: 'medium', requestedModel: 'claude-sonnet-5-5', servedModel: 'claude-sonnet-5-5' });
    });

    it('routes a heavy review focus to opus and falls back when the model is unavailable', async () => {
      const asked: string[] = [];
      const tool = new ClaudeReviewTool({
        runner: async (_d, _p, model) => {
          asked.push(model);
          return model === 'claude-opus-5-5' ? streamRun('There is an issue with the selected model (claude-opus-5-5). It may not exist or you may not have access.', { isError: true }) : streamRun('Review ok', { model });
        },
      });
      const res = await tool.execute({ focus: 'security audit and concurrency' }, dummyCtx);
      expect(asked).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5']);
      expect(res.data).toMatchObject({ tier: 'heavy', requestedModel: 'claude-opus-5-5', servedModel: 'claude-sonnet-5-5' });
      expect(res.data?.reasons?.length).toBeGreaterThan(0);
    });

    it('reads answer, served model and usage from stream-json, and does not misread a short answer about a model', async () => {
      const tool = new ClaudeTaskTool({ runner: async (_d, _p, m) => streamRun('The selected model may not exist.', { model: `${m}-x` }) });
      const res = await tool.execute({ taskPrompt: 'explain routing' }, dummyCtx);
      expect(res.data).toMatchObject({ resultText: 'The selected model may not exist.', servedModel: 'claude-haiku-5-5-x', usage: { tokensTotal: 150, costUsd: 0.01, timeMs: 5 } });
    });

    it('fails with a login hint on an auth error, without trying fallbacks', async () => {
      const asked: string[] = [];
      const tool = new ClaudeReviewTool({ runner: async (_d, _p, m) => (asked.push(m), streamRun('Invalid API key - please run /login', { isError: true })) });
      const res = await tool.execute({ focus: 'security audit and concurrency' }, dummyCtx);
      expect(res.success).toBe(false);
      expect(res.error?.message).toContain('/login');
      expect(asked).toHaveLength(1);
    });

    it('formats stream progress: text and one line per tool_use', () => {
      const line = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Looking' }, { type: 'tool_use', name: 'Read', input: { file_path: 'src/x.ts' } }] } });
      expect(formatStreamLine(line)).toBe('Looking\n→ Read src/x.ts\n');
    });

    it('should complete task with Claude Code runner', async () => {
      const tool = new ClaudeTaskTool({
        runner: async (_dir, prompt) => `Executed task: ${prompt}. All unit tests passed.`,
      });
      const res = await tool.execute({ taskPrompt: 'Add health check endpoint' }, dummyCtx);
      expect(res.success).toBe(true);
      expect(res.data?.resultText).toContain('Add health check endpoint');
      expect(res.data).toMatchObject({ tier: 'medium', requestedModel: 'claude-sonnet-5-5' });
    });

    it('routes a small task to haiku', async () => {
      const tool = new ClaudeTaskTool({ runner: async (_d, _p, model) => `ran on ${model}` });
      const res = await tool.execute({ taskPrompt: 'fix typo in README' }, dummyCtx);
      expect(res.data).toMatchObject({ tier: 'small', servedModel: 'claude-haiku-5-5', resultText: 'ran on claude-haiku-5-5' });
    });
  });

  describe('Complex Natural Language Goal Planning in AgentBrain', () => {
    const registry = new ToolRegistry();
    const router = new ToolRouter({ registry, policyEngine: new PolicyEngine(), auditLogger: new AuditLogger() });
    const brain = new AgentBrain({ router });

    it('should parse WhatsApp voice call intent', () => {
      const plan = brain.parseGoalToPlan('call shivam on whatsapp');
      expect(plan.length).toBe(1);
      expect(plan[0].toolName).toBe('whatsapp.call');
      expect(plan[0].parameters.recipient).toBe('Shivam');
    });

    it('should parse WhatsApp video call intent', () => {
      const plan = brain.parseGoalToPlan('video call shivam on whatsapp');
      expect(plan.length).toBe(1);
      expect(plan[0].toolName).toBe('whatsapp.video_call');
      expect(plan[0].parameters.recipient).toBe('Shivam');
    });

    it('should plan multi-step compound developer workflow: opening vs code, reviewing project with claude, and completing a task with claude', () => {
      const userGoal = 'opening vs code reviewing a project with the help of claude, and then completing a task with claude';
      const plan = brain.parseGoalToPlan(userGoal);

      expect(plan.length).toBe(3);
      expect(plan[0].toolName).toBe('vscode.open');
      expect(plan[1].toolName).toBe('claude.review_project');
      expect(plan[2].toolName).toBe('claude.complete_task');
    });
  });
});

