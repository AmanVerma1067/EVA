import { describe, it, expect, vi } from 'vitest';
import { LLMPlanner, buildPlannerPrompt, resolvePlannerMode } from '../../../core/planner/LLMPlanner.js';
import { AgentBrain } from '../../../core/planner/AgentBrain.js';
import { ToolRouter } from '../../../core/tools/ToolRouter.js';
import { ToolRegistry } from '../../../core/tools/ToolRegistry.js';
import { PolicyEngine } from '../../../security/policy/PolicyEngine.js';
import { AuditLogger } from '../../../security/audit/AuditLogger.js';
import { AppLaunchTool } from '../../../tools/application/AppLaunchTool.js';
import { BrowserOpenTool } from '../../../tools/browser/BrowserTool.js';
import { MacSystemStatusTool } from '../../../tools/system/MacSystemStatusTool.js';
import { VoiceSystem } from '../../../voice/VoiceSystem.js';

const registry = new ToolRegistry();
registry.register(new AppLaunchTool());
registry.register(new BrowserOpenTool());
registry.register(new MacSystemStatusTool());

const json = (o: unknown) => async () => ({ text: JSON.stringify(o), inputTokens: 10, outputTokens: 5, costUsd: 0.01 });

describe('LLMPlanner', () => {
  it('lists tools with risk and parameter types in the prompt', () => {
    const prompt = buildPlannerPrompt('do x', registry);
    expect(prompt).toContain('browser.open [risk');
    expect(prompt).toContain('url: string');
    expect(prompt).toContain('browser: string?');
    expect(prompt).toContain('Goal: do x');
  });

  it('parses a JSON plan (even inside code fences) and keeps usage', async () => {
    const plan = { steps: [{ toolName: 'browser.open', parameters: { url: 'https://github.com' }, thought: 'open it' }] };
    const runner = async () => ({ text: '```json\n' + JSON.stringify(plan) + '\n```', inputTokens: 3, costUsd: 0.02 });
    const res = await new LLMPlanner({ registry, runners: { claude: runner } }).plan('open github');
    expect(res.backend).toBe('claude');
    expect(res.steps).toEqual([{ toolName: 'browser.open', parameters: { url: 'https://github.com' }, thought: 'open it' }]);
    expect(res.usage?.costUsd).toBe(0.02);
  });

  it('drops unknown tools and invalid parameters and reports them', async () => {
    const runner = json({
      steps: [
        { toolName: 'rm.everything', parameters: {}, thought: 'x' },
        { toolName: 'browser.open', parameters: { url: 'not a url' }, thought: 'x' },
        { toolName: 'system.mac_status', parameters: {}, thought: 'ok' },
      ],
    });
    const res = await new LLMPlanner({ registry, runners: { claude: runner } }).plan('g');
    expect(res.steps.map((s) => s.toolName)).toEqual(['system.mac_status']);
    expect(res.rejected.map((r) => r.reason)).toEqual(['unknown tool', expect.stringContaining('invalid parameters')]);
  });

  it('falls back from claude to ollama in auto mode', async () => {
    const claude = vi.fn(async () => { throw new Error('not logged in'); });
    const ollama = json({ steps: [{ toolName: 'system.mac_status', parameters: {}, thought: 't' }] });
    const res = await new LLMPlanner({ registry, runners: { claude, ollama } }).plan('g');
    expect(claude).toHaveBeenCalled();
    expect(res.backend).toBe('ollama');
  });

  it('orchestrator: passes --model opus, falls back on unavailable-model error, records served model', async () => {
    const asked: Array<string | undefined> = [];
    const runner = async (_p: string, model?: string) => {
      asked.push(model);
      if (model === 'claude-opus-5-5') throw new Error("There's an issue with the selected model (claude-opus-5-5). It may not exist or you may not have access to it.");
      return { text: JSON.stringify({ steps: [] }), servedModel: model };
    };
    const res = await new LLMPlanner({ registry, runners: { claude: runner } }).plan('g');
    expect(asked).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5']);
    expect(res).toMatchObject({ backend: 'claude', requestedModel: 'claude-opus-5-5', servedModel: 'claude-sonnet-5-5' });
  });

  it('auth errors do not walk the model chain', async () => {
    const claude = vi.fn(async () => { throw new Error('OAuth token has expired, please login'); });
    const res = await new LLMPlanner({ registry, runners: { claude } }).plan('g');
    expect(claude).toHaveBeenCalledTimes(1);
    expect(res.error).toContain('expired');
  });

  it('is off under VITEST unless a runner is injected', async () => {
    expect(resolvePlannerMode()).toBe('off');
    expect(resolvePlannerMode(undefined, true)).toBe('auto');
    const res = await new LLMPlanner({ registry }).plan('anything');
    expect(res.steps).toEqual([]);
    expect(res.error).toMatch(/off/);
  });
});

describe('AgentBrain planning: rules first, LLM fallback', () => {
  const router = new ToolRouter({ registry, policyEngine: new PolicyEngine(), auditLogger: new AuditLogger() });
  const voice = new VoiceSystem({ enabled: false });

  it('decomposes "open github.com in chrome and check my battery" by rules alone', () => {
    const brain = new AgentBrain({ router, voice });
    const plan = brain.parseGoalToPlan('open github.com in chrome and check my battery');
    expect(plan.map((s) => s.toolName)).toEqual(['app.launch', 'browser.open', 'system.mac_status']);
    expect(plan[0].parameters.appName).toBe('Google Chrome');
    expect(plan[1].parameters.url).toBe('https://github.com');
    expect(plan.every((s) => s.source === 'rules')).toBe(true);
  });

  it('planGoal (used by ask and plan) agrees with the rules plan and never calls the LLM for it', async () => {
    const claude = vi.fn(json({ steps: [] }));
    const brain = new AgentBrain({ router, voice, llmPlanner: new LLMPlanner({ registry, runners: { claude } }) });
    const plan = await brain.planGoal('open github.com in chrome and check my battery');
    expect(plan.map((s) => s.toolName)).toEqual(['app.launch', 'browser.open', 'system.mac_status']);
    expect(claude).not.toHaveBeenCalled();
  });

  it('asks the LLM only for the clause the rules cannot parse', async () => {
    const claude = vi.fn(json({ steps: [{ toolName: 'browser.open', parameters: { url: 'https://news.ycombinator.com' }, thought: 'hn' }] }));
    const brain = new AgentBrain({ router, voice, llmPlanner: new LLMPlanner({ registry, runners: { claude } }) });
    const plan = await brain.planGoal('check my battery and then show me the hacker news front page');
    expect(plan.map((s) => [s.toolName, s.source])).toEqual([
      ['system.mac_status', 'rules'],
      ['browser.open', 'llm:claude'],
    ]);
    expect(claude).toHaveBeenCalledTimes(1);
    expect((claude.mock.calls[0] as unknown as [string])).toBeDefined();
  });

  it('uses the LLM for a whole goal no rule understands, but not under VITEST by default', async () => {
    const goal = 'summarise the weather in tokyo';
    const off = new AgentBrain({ router, voice });
    expect(await off.planGoal(goal)).toEqual([]);

    const ollama = json({ steps: [{ toolName: 'browser.open', parameters: { url: 'https://wttr.in/tokyo' }, thought: 'weather' }] });
    const brain = new AgentBrain({ router, voice, llmPlanner: new LLMPlanner({ registry, runners: { ollama } }) });
    const plan = await brain.planGoal(goal);
    expect(plan[0].source).toBe('llm:ollama');
  });
});

describe('improvement-plan 9.1: task text survives enhancement', () => {
  it('passes "ask claude to <task>" through to claude.complete_task', async () => {
    const reg = new ToolRegistry();
    const router = new ToolRouter({ registry: reg, policyEngine: new PolicyEngine(), auditLogger: new AuditLogger() });
    const brain = new AgentBrain({ router, voice: new VoiceSystem({ enabled: false }) });
    const plan = await brain.planGoal('open d2s in vs code and ask claude to fix the login bug');
    const task = plan.find((s) => s.toolName === 'claude.complete_task');
    expect(task?.parameters.taskPrompt).toBe('fix the login bug');
  });
});
