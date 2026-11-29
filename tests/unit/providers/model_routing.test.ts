import { describe, expect, it, vi } from 'vitest';
import {
  classifyTask, modelFor, routeTask, describeRouting, runWithFallback,
  isModelUnavailableError, isAuthError, HEAVY_FILES_THRESHOLD, HEAVY_CONTEXT_CHARS_THRESHOLD,
} from '../../../core/providers/ModelRouting.js';
import { runRouteCli } from '../../../core/providers/RoutingCli.js';

describe('classifyTask', () => {
  it.each([
    ['explain how the audit log works', 'small'],
    ['build a simple calculator web page', 'medium'],
    ['create a navigation menu for a restaurant website', 'medium'],
    ['refactor the policy engine and migrate all tools', 'heavy'],
    ['fix typo in README', 'small'],
    ['do the thing', 'medium'],
  ])('%s -> %s', (task, tier) => {
    const c = classifyTask(task);
    expect(c.tier).toBe(tier);
    expect(c.reasons.length).toBeGreaterThan(0);
  });

  it('heavy beats small; thresholds escalate', () => {
    expect(classifyTask('explain the architecture').tier).toBe('heavy');
    expect(classifyTask('add a button', { filesInScope: 12 }).tier).toBe('heavy');
    expect(classifyTask('add a button', { filesInScope: HEAVY_FILES_THRESHOLD }).tier).toBe('medium');
    expect(classifyTask('add a button', { contextChars: HEAVY_CONTEXT_CHARS_THRESHOLD + 1 }).tier).toBe('heavy');
    expect(classifyTask('add a button', { filesInScope: 12 }).reasons.join()).toContain('escalate');
  });
});

describe('modelFor / routeTask', () => {
  it('orchestrator is opus; tiers map and chains fall back', () => {
    expect(modelFor({ role: 'orchestrator' }, {})).toEqual({ model: 'claude-opus-5-5', fallbacks: ['claude-sonnet-5-5', 'claude-haiku-5-5'] });
    expect(modelFor({ role: 'worker', tier: 'heavy' }, {}).model).toBe('claude-opus-5-5');
    expect(modelFor({ role: 'worker', tier: 'medium' }, {})).toEqual({ model: 'claude-sonnet-5-5', fallbacks: ['claude-haiku-5-5'] });
    expect(modelFor({ role: 'worker', tier: 'small' }, {})).toEqual({ model: 'claude-haiku-5-5', fallbacks: [] });
  });

  it('env overrides', () => {
    const env = { EVA_MODEL_ORCHESTRATOR: 'o', EVA_MODEL_HEAVY: 'h', EVA_MODEL_MEDIUM: 'm', EVA_MODEL_SMALL: 's' };
    expect(modelFor({ role: 'orchestrator' }, env)).toEqual({ model: 'o', fallbacks: ['m', 's'] });
    expect(modelFor({ role: 'worker', tier: 'heavy' }, env).model).toBe('h');
    expect(modelFor({ role: 'worker', tier: 'medium' }, env).model).toBe('m');
    expect(modelFor({ role: 'worker', tier: 'small' }, env).model).toBe('s');
  });

  it('user override wins and disables fallbacks', () => {
    const r = routeTask('refactor everything', { override: 'my-model' });
    expect(r).toMatchObject({ model: 'my-model', fallbacks: [], overridden: true, tier: 'heavy' });
    expect(routeTask('fix typo', { env: {} })).toMatchObject({ tier: 'small', model: 'claude-haiku-5-5', overridden: false });
    expect(routeTask('fix typo', { role: 'orchestrator', env: {} }).model).toBe('claude-opus-5-5');
  });

  it('describeRouting returns printable rows; CLI prints and validates', () => {
    const [row] = describeRouting(['fix typo in README']);
    expect(row).toMatchObject({ tier: 'small', model: 'claude-haiku-5-5', fallbacks: '-' });
    const quiet = [vi.spyOn(console, 'log'), vi.spyOn(console, 'error')].map((s) => s.mockImplementation(() => {}));
    expect(runRouteCli(['build a calculator', '--json'])).toBe(0);
    expect(runRouteCli([])).toBe(2);
    quiet.forEach((s) => s.mockRestore());
  });
});

describe('error patterns', () => {
  it('recognises unavailable-model text, not auth errors', () => {
    for (const t of [
      "There's an issue with the selected model (claude-opus-5-5). It may not exist or you may not have access to it.",
      'model: claude-x not found',
      'Invalid model name',
      'The model claude-opus-5-5 is not available on your plan',
    ]) expect(isModelUnavailableError(t), t).toBe(true);
    for (const t of ['Invalid API key. Please run /login', 'OAuth token has expired', 'Not logged in, please login to access your model', 'rate limit reached', 'Here is the plan']) {
      expect(isModelUnavailableError(t), t).toBe(false);
    }
    expect(isAuthError('OAuth token has expired')).toBe(true);
    expect(isAuthError('model not found')).toBe(false);
  });

  it('runWithFallback walks the chain only for unavailable-model errors', async () => {
    const seen: string[] = [];
    const ok = await runWithFallback(['a', 'b'], async (m) => {
      seen.push(m);
      if (m === 'a') throw new Error('model a does not exist');
      return 'done';
    });
    expect(ok).toMatchObject({ value: 'done', servedModel: 'b', tried: ['a', 'b'] });
    await expect(runWithFallback(['a', 'b'], async () => { throw new Error('OAuth token expired'); })).rejects.toThrow('expired');
  });
});

describe('classification precedence (orchestrator review fixes)', () => {
  it('a build/create verb beats small nouns like list, status and format', () => {
    expect(classifyTask('build a list component').tier).toBe('medium');
    expect(classifyTask('create a status page').tier).toBe('medium');
    expect(classifyTask('add a date format option').tier).toBe('medium');
  });
  it('small verbs alone, and trivial scope words, stay small', () => {
    expect(classifyTask('format the code').tier).toBe('small');
    expect(classifyTask('explain how the audit log works').tier).toBe('small');
    expect(classifyTask('fix typo in README').tier).toBe('small');
  });
  it('race conditions, deadlocks and memory leaks are heavy', () => {
    expect(classifyTask('find the race condition in the gateway').tier).toBe('heavy');
    expect(classifyTask('debug the memory leak').tier).toBe('heavy');
  });
});

