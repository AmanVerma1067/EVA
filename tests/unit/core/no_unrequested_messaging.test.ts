import { describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { AgentBrain } from '../../../core/planner/AgentBrain.js';
import { PromptEnhancer, mentionsWhatsApp } from '../../../core/planner/PromptEnhancer.js';
import { LLMPlanner } from '../../../core/planner/LLMPlanner.js';
import { ToolRegistry } from '../../../core/tools/ToolRegistry.js';
import { WhatsAppTool, WhatsAppCallTool } from '../../../tools/messaging/WhatsAppTool.js';

const brain = new AgentBrain({ router: { dispatch: async () => ({ success: true }) } as any });
const tools = (goal: string) => brain.parseGoalToPlan(goal).map((s) => s.toolName);

describe('Messaging apps open only when the user names them', () => {
  it('goals that do not name WhatsApp never plan a WhatsApp step', () => {
    for (const goal of [
      'call shivam',
      'videocall mom',
      'facetime mom',
      'check the function call graph',
      'add a phone field to the form',
      'send the report to the team',
      'text hello to priya',
      'tell priya that I am late',
    ]) {
      expect(tools(goal).some((t) => t.startsWith('whatsapp.')), goal).toBe(false);
    }
  });

  it('the prompt enhancer does not inject WhatsApp into requests that never mentioned it', () => {
    const enhancer = new PromptEnhancer();
    for (const goal of ['call shivam', 'send hi to shivam', 'videocall mom']) {
      expect(mentionsWhatsApp(enhancer.enhance(goal).enhancedPrompt), goal).toBe(false);
    }
  });

  it('explicit WhatsApp requests still work', () => {
    expect(tools('call shivam on whatsapp')).toEqual(['whatsapp.call']);
    expect(tools('video call shivam on whatsapp')).toEqual(['whatsapp.video_call']);
    expect(tools('send hi to shivam in whatsapp')).toEqual(['whatsapp.send_message']);
  });

  it('the LLM planner drops a WhatsApp step the request did not ask for', async () => {
    const registry = new ToolRegistry();
    registry.register(new WhatsAppCallTool({ runner: async () => true }));
    const json = JSON.stringify({ steps: [{ toolName: 'whatsapp.call', parameters: { recipient: 'Mom' }, thought: 'call' }] });
    const planner = new LLMPlanner({ registry, runners: { claude: async () => ({ text: json }) } });
    const unasked = await planner.plan('remind me to call mom');
    expect(unasked.steps).toHaveLength(0);
    expect(unasked.rejected[0]?.reason).toMatch(/names WhatsApp/);
    const asked = await planner.plan('call mom on whatsapp');
    expect(asked.steps.map((s) => s.toolName)).toEqual(['whatsapp.call']);
  });
});

describe('Test guard: no real app launches from tests', () => {
  it('refuses `open` (which would launch WhatsApp or any app)', async () => {
    await expect(promisify(execFile)('open', ['-a', 'WhatsApp'])).rejects.toMatchObject({ code: 'EVA_TEST_GUARD' });
  });

  it('a WhatsApp tool without an injected runner cannot open the real app in tests', async () => {
    const res = await new WhatsAppTool().execute({ recipient: 'Nobody', message: 'test' }, {
      taskId: 't', sessionId: 's', deviceId: 'd', workspaceRoot: process.cwd(), abortSignal: new AbortController().signal,
    });
    expect(res.success).toBe(false);
  });

  it('tests run against a temporary EVA home, not the real one', () => {
    expect(process.env.EVA_HOME).toMatch(/eva-test-home-/);
  });
});
