import { describe, expect, it } from 'vitest';
import { ModelRegistry } from '../../../core/providers/ModelRegistry.js';
import { AIRouter } from '../../../core/providers/AIRouter.js';
import { probeProviders, type ProviderProbeResult } from '../../../core/providers/ProviderProbe.js';

const probe = (claude: boolean, ollama: boolean): ProviderProbeResult => ({
  probedAt: 'now',
  claudeCli: { available: claude, path: claude ? '/x/claude' : undefined },
  ollama: { available: ollama },
  apiKeys: { anthropic: false, openai: false, gemini: false },
  apiKeyNote: '',
});
const onlineRouter = () => {
  const r = new AIRouter();
  r.applyProbe(probe(true, false));
  return r;
};

describe('AI Model Registry and Dynamic AIRouter', () => {
  it('registers defaults across all primary categories without storing credentials', () => {
    const registry = new ModelRegistry();
    const models = registry.getAll();

    expect(models.length).toBeGreaterThanOrEqual(5);

    const categories = models.map((m) => m.category);
    expect(categories).toContain('fast');
    expect(categories).toContain('reasoning');
    expect(categories).toContain('coding');
    expect(categories).toContain('vision');
    expect(categories).toContain('local');

    // Ensure zero credentials / secrets exist in metadata
    for (const m of models) {
      expect((m as any).apiKey).toBeUndefined();
      expect((m as any).token).toBeUndefined();
      expect((m as any).secret).toBeUndefined();
    }
  });

  it('is UNKNOWN (not ONLINE) and nothing is AVAILABLE until probed', () => {
    const router = new AIRouter();
    expect(router.getConnectionMode()).toBe('UNKNOWN');
    expect(router.getRegistry().getAll().every((m) => m.availability === 'UNKNOWN')).toBe(true);
    expect(router.getRegistry().get('claude-sonnet-5-5')).toBeDefined();
    expect(router.getRegistry().get('claude-3-5-sonnet')).toBeUndefined();
  });

  it('derives connection mode and availability from real probe results', () => {
    const none = new AIRouter();
    none.applyProbe(probe(false, false));
    expect(none.getConnectionMode()).toBe('OFFLINE');
    expect(none.getRegistry().get('claude-code-cli')?.availability).toBe('UNAVAILABLE');

    const cli = onlineRouter();
    expect(cli.getConnectionMode()).toBe('ONLINE');
    expect(cli.getRegistry().get('claude-code-cli')?.availability).toBe('AVAILABLE');
    expect(cli.getRegistry().get('ollama-llama-3')?.availability).toBe('UNAVAILABLE');
  });

  it('probeProviders uses injected which/fetch/env and never routes to key-only providers', async () => {
    const down = await probeProviders({
      which: async () => undefined,
      fetchFn: (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch,
      env: { OPENAI_API_KEY: 'sk-x' },
    });
    expect(down.claudeCli.available).toBe(false);
    expect(down.ollama.available).toBe(false);
    expect(down.apiKeys).toEqual({ anthropic: false, openai: true, gemini: false });
    expect(down.apiKeyNote).toContain('no client implemented');

    const up = await probeProviders({
      which: async () => '/usr/bin/claude',
      fetchFn: (async () => new Response(JSON.stringify({ version: '0.9.0' }))) as unknown as typeof fetch,
      env: {},
    });
    expect(up.claudeCli.path).toBe('/usr/bin/claude');
    expect(up.ollama).toEqual({ available: true, version: '0.9.0' });
  });

  it('dynamically routes simple interaction tasks to fast model', () => {
    const router = onlineRouter();
    const decision = router.route({
      taskType: 'interaction',
      complexity: 'low',
    });

    expect(decision.category).toBe('fast');
    expect(decision.selectedModel?.id).toBe('claude-haiku-5-5');
    expect(decision.connectionMode).toBe('ONLINE');
  });

  it('routes complex architecture / planning tasks to reasoning model', () => {
    const router = onlineRouter();
    const decision = router.route({
      taskType: 'planning',
      complexity: 'high',
    });

    expect(decision.category).toBe('reasoning');
    expect(decision.selectedModel?.id).toBe('claude-opus-5-5');
  });

  it('routes coding tasks to the coding model and agent tasks to opus', () => {
    const router = onlineRouter();
    const decision = router.route({
      taskType: 'coding',
    });

    expect(decision.category).toBe('coding');
    expect(decision.selectedModel?.id).toBe('claude-sonnet-5-5');
    expect(onlineRouter().route({ taskType: 'agent' }).selectedModel?.id).toBe('claude-opus-5-5');
  });

  it('routes vision tasks to vision model', () => {
    const router = new AIRouter();
    const decision = router.route({
      taskType: 'vision',
    });

    expect(decision.category).toBe('vision');
    expect(decision.selectedModel?.id).toBe('macos-native-vision');
    expect(decision.isLocal).toBe(true);
  });

  it('routes sensitive tasks or local privacy requirement to local model', () => {
    const router = new AIRouter();
    const decision = router.route({
      taskType: 'sensitive',
      privacy: 'local',
    });

    expect(decision.isLocal).toBe(true);
    expect(decision.selectedModel?.privacyClass).toBe('local');
  });

  it('transitions to OFFLINE mode and restricts routing to local models', () => {
    const router = new AIRouter();
    router.applyProbe(probe(false, true));

    const decision = router.route({
      taskType: 'interaction',
    });

    expect(decision.connectionMode).toBe('OFFLINE');
    expect(decision.isLocal).toBe(true);
    expect(decision.selectedModel?.provider).toBe('ollama');
  });

  it('transitions to DEGRADED mode when cloud model is rate limited', () => {
    const registry = new ModelRegistry();
    const router = new AIRouter(registry);
    router.applyProbe(probe(true, false));
    registry.updateAvailability('claude-haiku-5-5', 'RATE_LIMITED');
    router.setProviderAvailability('anthropic', true);

    expect(router.getConnectionMode()).toBe('DEGRADED');

    const decision = router.route({
      taskType: 'interaction',
      complexity: 'low',
    });

    // Should avoid rate-limited haiku and select available alternative
    expect(decision.selectedModel?.id).not.toBe('claude-haiku-5-5');
  });

  it('formats human-readable routing explanation for observability', () => {
    const router = onlineRouter();
    const decision = router.route({ taskType: 'coding' });
    const explanation = router.explainRouting(decision);

    expect(explanation).toContain('[AI Router: ONLINE]');
    expect(explanation).toContain('claude-sonnet-5-5');
    expect(explanation).toContain('anthropic');
  });
});
