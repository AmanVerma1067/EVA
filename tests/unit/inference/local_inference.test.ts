/**
 * Local inference engine tests. Loopback only: port 1 has no listener, so the engine is "Ollama not running".
 */

import { describe, it, expect } from 'vitest';
import { LocalInferenceEngine } from '../../../core/inference/LocalInferenceEngine.js';
import { LocalInferenceStatusTool } from '../../../tools/developer/BenchmarkTools.js';
import { ExecutionContext } from '../../../core/tools/ToolContract.js';

const DEAD = 'http://127.0.0.1:1';

describe('Local inference engine (Ollama)', () => {
  const dummyCtx: ExecutionContext = {
    taskId: 'test-infer-1',
    sessionId: 'test-sess-1',
    deviceId: 'test-dev-1',
    workspaceRoot: '/tmp',
    abortSignal: new AbortController().signal,
  };

  it('retains custom configuration', () => {
    const engine = new LocalInferenceEngine({ baseUrl: DEAD, defaultModel: 'llama3' });
    expect(engine.getBaseUrl()).toBe(DEAD);
    expect(engine.getDefaultModel()).toBe('llama3');
  });

  it('reports NOT RUNNING with an install hint when Ollama is unreachable (no simulation by default)', async () => {
    const engine = new LocalInferenceEngine({ baseUrl: DEAD });
    const health = await engine.checkHealth();
    expect(health.online).toBe(false);
    expect(health.status).toBe('NOT RUNNING');
    expect(health.hint).toBe('brew install ollama && ollama serve');
    await expect(engine.listModels()).rejects.toBeDefined();
    await expect(engine.generate({ prompt: 'hi' })).rejects.toBeDefined();
  });

  it('status tool says NOT RUNNING, lists no models and is not simulated by default', async () => {
    const result = await new LocalInferenceStatusTool(new LocalInferenceEngine({ baseUrl: DEAD })).execute({}, dummyCtx);
    expect(result.success).toBe(true);
    expect(result.data?.online).toBe(false);
    expect(result.data?.operatingMode).toBe('NOT RUNNING');
    expect(result.data?.installedModels).toEqual([]);
    expect(result.data?.isSimulated).toBe(false);
    expect(result.data?.hint).toContain('brew install ollama');
  });

  describe('explicit simulation fallback', () => {
    const engine = new LocalInferenceEngine({ baseUrl: DEAD, defaultModel: 'llama3', enableSimulationFallback: true });

    it('labels every simulated result', async () => {
      const models = await engine.listModels();
      expect(models.length).toBeGreaterThanOrEqual(1);
      expect(models.every((m) => m.isSimulated)).toBe(true);

      const res = await engine.generate({ prompt: 'Check local system health' });
      expect(res.isSimulated).toBe(true);
      expect(res.model).toContain('SIMULATED');

      const chunks: string[] = [];
      const stream = engine.streamGenerate({ prompt: 'Describe git status' });
      let step = await stream.next();
      while (!step.done) {
        chunks.push(step.value);
        step = await stream.next();
      }
      expect(chunks.length).toBeGreaterThan(0);
      expect(step.value.isSimulated).toBe(true);
    });

    it('status tool shows SIMULATED and offline', async () => {
      const result = await new LocalInferenceStatusTool(engine).execute({}, dummyCtx);
      expect(result.data?.online).toBe(false);
      expect(result.data?.isSimulated).toBe(true);
      expect(result.data?.operatingMode).toBe('SIMULATED');
    });
  });
});
