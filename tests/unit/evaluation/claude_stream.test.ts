import { describe, it, expect } from 'vitest';
import { buildClaudeArgs, parseClaudeStream } from '../../../core/evaluation/ClaudeStream.js';

const L = (...evs: unknown[]): string => evs.map((e) => (typeof e === 'string' ? e : JSON.stringify(e))).join('\n') + '\n';
const usage = (i: number, cc: number, cr: number, o: number) => ({ input_tokens: i, cache_creation_input_tokens: cc, cache_read_input_tokens: cr, output_tokens: o });
const init = { type: 'system', subtype: 'init', model: 'claude-sonnet-5-5', claude_code_version: '2.1.329', tools: ['Read', 'Grep', 'Glob'], mcp_servers: [], plugins: [] };
const asst = (id: string, u: object, content: object[] = [{ type: 'text', text: 'x' }]) => ({ type: 'assistant', message: { id, model: 'claude-sonnet-5-5', content, usage: u } });

describe('parseClaudeStream', () => {
  const stream = L(
    init,
    { type: 'system', subtype: 'hook_started' },
    { type: 'system', subtype: 'hook_response' },
    asst('m1', usage(10, 100, 0, 5), [{ type: 'text', text: 'thinking' }]),
    asst('m1', usage(10, 100, 0, 30), [{ type: 'tool_use', id: 't1', name: 'Read', input: {} }]),
    asst('m1', usage(10, 100, 0, 30), [{ type: 'tool_use', id: 't2', name: 'Grep', input: {} }]),
    { type: 'user', message: { content: [{ type: 'tool_result' }] } },
    'not json at all',
    '{"truncated":',
    asst('m2', usage(20, 0, 500, 40)),
    { type: 'result', subtype: 'success', is_error: false, result: 'final answer', num_turns: 2, duration_ms: 1234, duration_api_ms: 1000, total_cost_usd: 0.05, usage: usage(30, 100, 500, 70), modelUsage: { 'claude-sonnet-5-5': { contextWindow: 1000 } } },
  );

  it('applies the formulas, dedupes by message id and reads the fingerprint', () => {
    const r = parseClaudeStream(stream);
    expect(r.valid).toBe(true);
    expect(r.inputTotal).toBe(630);
    expect(r.tokensTotal).toBe(700);
    expect(r.outputTokens).toBe(70);
    expect(r.firstTurnInput).toBe(110);
    expect(r.peakContext).toBe(520);
    expect(r.peakContextPct).toBe(52);
    expect(r.toolCalls).toBe(2);
    expect(r).toMatchObject({ costUsd: 0.05, timeMs: 1234, turns: 2, answer: 'final answer' });
    expect(r.fingerprint).toEqual({ model: 'claude-sonnet-5-5', claudeCodeVersion: '2.1.329', toolCount: 3, mcpServerCount: 0, pluginCount: 0, hookEventCount: 2 });
    expect(r.rawLineCount).toBe(11);
  });

  it('sums every model in modelUsage and keeps the main-model figures', () => {
    const mu = { 'claude-sonnet-5-5': { inputTokens: 30, outputTokens: 70, cacheReadInputTokens: 500, cacheCreationInputTokens: 100, costUSD: 0.04, contextWindow: 1000 }, 'claude-haiku-5-5': { inputTokens: 1000, outputTokens: 189, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.01 } };
    const r = parseClaudeStream(stream.replace('"modelUsage":{"claude-sonnet-5-5":{"contextWindow":1000}}', `"modelUsage":${JSON.stringify(mu)}`));
    expect(r.tokensTotal).toBe(700);
    expect(r.tokensAllModels).toBe(700 + 1189);
    expect(r.tokensAllModelsSource).toBe('modelUsage');
    expect(r.inputSumOfTurns).toBe(r.inputTotal);
    expect(r.peakContextPct).toBe(52);
    expect(r.modelBreakdown).toEqual([
      { model: 'claude-sonnet-5-5', inputTokens: 30, outputTokens: 70, cacheReadTokens: 500, cacheWriteTokens: 100, tokens: 700, costUsd: 0.04, contextWindow: 1000 },
      { model: 'claude-haiku-5-5', inputTokens: 1000, outputTokens: 189, cacheReadTokens: 0, cacheWriteTokens: 0, tokens: 1189, costUsd: 0.01 },
    ]);
  });

  it('falls back to the main-model total when modelUsage is absent or empty', () => {
    for (const mu of ['"modelUsage":{}', '"x":1']) {
      const r = parseClaudeStream(stream.replace('"modelUsage":{"claude-sonnet-5-5":{"contextWindow":1000}}', mu));
      expect(r.tokensAllModels).toBe(700);
      expect(r.tokensAllModelsSource).toBe('usage-fallback');
      expect(r.modelBreakdown).toEqual([]);
    }
  });

  it('passes --disable-slash-commands', () => {
    expect(buildClaudeArgs('p')).toContain('--disable-slash-commands');
  });

  it('leaves peakContextPct out when contextWindow is absent', () => {
    const r = parseClaudeStream(stream.replace('"modelUsage":{"claude-sonnet-5-5":{"contextWindow":1000}}', '"modelUsage":{}'));
    expect(r.valid).toBe(true);
    expect(r.peakContextPct).toBeUndefined();
  });

  it('marks an auth-error run invalid', () => {
    const r = parseClaudeStream(L(init, { type: 'result', subtype: 'error', is_error: true, result: 'Failed to authenticate: OAuth session expired and could not be refreshed', usage: usage(0, 0, 0, 0), modelUsage: {} }));
    expect(r.valid).toBe(false);
    expect(r.authError).toBe(true);
    expect(r.invalidReason).toContain('/login');
    expect(r.inputTotal).toBe(0);
  });

  it('never throws on garbage and says why the run is invalid', () => {
    for (const bad of ['', 'garbage\n{{{\n', '[1,2]\nnull\n42\n', L({ type: 'result' })]) {
      const r = parseClaudeStream(bad);
      expect(r.valid).toBe(false);
      expect(r.invalidReason).toBeTruthy();
    }
    expect(parseClaudeStream('garbage\n').rawLineCount).toBe(1);
  });

  it('buildClaudeArgs returns exactly the controlled flags', () => {
    expect(buildClaudeArgs('hi')).toEqual(['-p', 'hi', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--restricted', '--strict-mcp-config', '--disable-slash-commands', '--tools', 'Read,Grep,Glob']);
    expect(buildClaudeArgs('hi', { model: 'm' }).slice(-2)).toEqual(['--model', 'm']);
    expect(buildClaudeArgs('hi', { tools: '' }).slice(-2)).toEqual(['--tools', '']);
  });
});
