/**
 * Task -> model routing (spec section 12): small tasks use small models, heavy tasks heavy models,
 * the best available model orchestrates. Deterministic and explainable: every rule that fired is
 * returned in `reasons`. Pure; nothing here runs a model.
 */
export type Tier = 'small' | 'medium' | 'heavy';
export type Role = 'orchestrator' | 'worker';

export const MODEL_HAIKU = 'claude-haiku-5-5';
export const MODEL_SONNET = 'claude-sonnet-5-5';
export const MODEL_OPUS = 'claude-opus-5-5';

/** Escalate to heavy when a task touches more files / more context than this. */
export const HEAVY_FILES_THRESHOLD = 8;
export const HEAVY_CONTEXT_CHARS_THRESHOLD = 60_000;

/** Matched case-insensitively as a word prefix (so "refactoring", "migrates" match). */
export const HEAVY_KEYWORDS = [
  'refactor', 'architecture', 'migrate', 'security audit', 'multi-file', 'redesign',
  'debug race', 'race condition', 'deadlock', 'memory leak', 'concurrency', 'performance', 'rewrite',
] as const;
/** Scope words that keep a change trivial even with a build/fix verb ("fix typo in README"). Whole words. */
export const SMALL_SCOPE_KEYWORDS = ['typo', 'spelling', 'reformat', 'what is', 'where is'] as const;
/** Small only when no medium verb is present ("explain X" is small, "build a list component" is not). Whole words. */
export const SMALL_KEYWORDS = ['explain', 'summarize', 'describe', 'rename', 'format', 'status', 'list', 'count'] as const;
/** Default tier for normal coding work. Whole words. */
export const MEDIUM_KEYWORDS = ['build', 'create', 'generate', 'implement', 'add', 'fix'] as const;

export interface TaskSignals {
  filesInScope?: number;
  contextChars?: number;
  repoSourceFiles?: number;
}
export interface Classification {
  tier: Tier;
  reasons: string[];
}

const hits = (task: string, words: readonly string[], re: (w: string) => RegExp): string[] =>
  words.filter((w) => re(w).test(task));
const prefix = (w: string) => new RegExp(`\\b${w.replace(/ /g, '\\s+')}`, 'i');
const whole = (w: string) => new RegExp(`\\b${w.replace(/ /g, '\\s+')}(?:s|es|ed|ing)?\\b`, 'i');

/** Precedence: heavy > small scope > medium verb > small verb > default medium. Every rule that decides is recorded. */
function keywordTier(task: string, reasons: string[]): Tier {
  const heavy = hits(task, HEAVY_KEYWORDS, prefix);
  if (heavy.length) {
    reasons.push(`heavy keyword(s): ${heavy.join(', ')}`);
    return 'heavy';
  }
  const scope = hits(task, SMALL_SCOPE_KEYWORDS, whole);
  if (scope.length) {
    reasons.push(`small scope keyword(s): ${scope.join(', ')}`);
    return 'small';
  }
  const medium = hits(task, MEDIUM_KEYWORDS, whole);
  if (medium.length) {
    reasons.push(`medium keyword(s): ${medium.join(', ')}`);
    return 'medium';
  }
  const small = hits(task, SMALL_KEYWORDS, whole);
  reasons.push(small.length ? `small keyword(s): ${small.join(', ')}` : 'no keyword matched: default medium');
  return small.length ? 'small' : 'medium';
}

export function classifyTask(task: string, signals: TaskSignals = {}): Classification {
  const reasons: string[] = [];
  let tier = keywordTier(task, reasons);
  const { filesInScope, contextChars, repoSourceFiles } = signals;
  if (filesInScope !== undefined && filesInScope > HEAVY_FILES_THRESHOLD) {
    reasons.push(`filesInScope ${filesInScope} > ${HEAVY_FILES_THRESHOLD}: escalate to heavy`);
    tier = 'heavy';
  }
  if (contextChars !== undefined && contextChars > HEAVY_CONTEXT_CHARS_THRESHOLD) {
    reasons.push(`contextChars ${contextChars} > ${HEAVY_CONTEXT_CHARS_THRESHOLD}: escalate to heavy`);
    tier = 'heavy';
  }
  // Informational only; does not change the tier.
  if (repoSourceFiles !== undefined) reasons.push(`repo has ${repoSourceFiles} source files (informational)`);
  return { tier, reasons };
}

type Env = Record<string, string | undefined>;
export interface ModelChoice {
  model: string;
  /** Tried in order when `model` is not available on the user's plan. */
  fallbacks: string[];
}

export function modelFor(req: { role: Role; tier?: Tier }, env: Env = process.env): ModelChoice {
  const opus = env.EVA_MODEL_HEAVY ?? MODEL_OPUS;
  const sonnet = env.EVA_MODEL_MEDIUM ?? MODEL_SONNET;
  const haiku = env.EVA_MODEL_SMALL ?? MODEL_HAIKU;
  const tier = req.tier ?? 'heavy';
  let chain: string[];
  if (req.role === 'orchestrator') chain = [env.EVA_MODEL_ORCHESTRATOR ?? MODEL_OPUS, sonnet, haiku];
  else if (tier === 'heavy') chain = [opus, sonnet, haiku];
  else if (tier === 'medium') chain = [sonnet, haiku];
  else chain = [haiku];
  const [model, ...rest] = [...new Set(chain)];
  return { model, fallbacks: rest };
}

export interface RouteResult extends ModelChoice {
  tier: Tier;
  reasons: string[];
  overridden: boolean;
}

export function routeTask(
  task: string,
  opts: { role?: Role; signals?: TaskSignals; override?: string; env?: Env } = {},
): RouteResult {
  const role = opts.role ?? 'worker';
  const { tier, reasons } = classifyTask(task, opts.signals);
  if (opts.override) {
    // User preference wins; no silent fallback to a model they did not ask for.
    return { tier, model: opts.override, fallbacks: [], reasons: [`user override: ${opts.override}`, ...reasons], overridden: true };
  }
  if (role === 'orchestrator') reasons.push('role orchestrator: best available model');
  return { tier, ...modelFor({ role, tier }, opts.env), reasons, overridden: false };
}

export interface RoutingRow {
  task: string;
  tier: Tier;
  model: string;
  fallbacks: string;
  reasons: string;
}
export function describeRouting(tasks: string[], opts: { role?: Role; env?: Env } = {}): RoutingRow[] {
  return tasks.map((task) => {
    const r = routeTask(task, opts);
    return { task, tier: r.tier, model: r.model, fallbacks: r.fallbacks.join(' > ') || '-', reasons: r.reasons.join('; ') };
  });
}

// ---- error classification (kept separate: auth errors must not trigger model fallback) ----

export const AUTH_ERROR_RE = /authenticat|oauth|login|expired/i;
// ponytail: real Claude Code wording unverified (login expired); covers the documented
// "issue with the selected model ... may not exist or you may not have access" and API not_found style text.
export const MODEL_UNAVAILABLE_RE =
  /issue with the selected model|\bmodel\b[^.\n]{0,120}\b(?:not found|not available|unavailable|invalid|unsupported|not supported|does not exist|doesn't exist|may not exist|access)\b|\b(?:unknown|invalid|unsupported)\s+model\b/i;

export const isAuthError = (text: string): boolean => AUTH_ERROR_RE.test(text);
export const isModelUnavailableError = (text: string): boolean =>
  MODEL_UNAVAILABLE_RE.test(text) && !isAuthError(text);

/** Runs `run(model)` down [model, ...fallbacks]; moves on only for model-unavailable errors. */
export async function runWithFallback<T>(
  chain: string[],
  run: (model: string) => Promise<T>,
): Promise<{ value: T; servedModel: string; tried: string[] }> {
  const tried: string[] = [];
  let last: unknown;
  for (const model of chain) {
    tried.push(model);
    try {
      return { value: await run(model), servedModel: model, tried };
    } catch (err) {
      last = err;
      if (!isModelUnavailableError(err instanceof Error ? err.message : String(err))) throw err;
    }
  }
  throw last;
}
