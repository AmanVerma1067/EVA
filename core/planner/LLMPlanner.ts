/**
 * LLM-backed planner: goal -> validated tool-call plan, using a LOCAL backend only
 * (Claude Code CLI, then Ollama on loopback). It never executes anything; AgentBrain
 * dispatches the returned steps through ToolRouter so PolicyEngine approvals still apply.
 */
import { execFile } from 'node:child_process';
import { mentionsWhatsApp } from './PromptEnhancer.js';
import { z } from 'zod';
import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { findClaudeCli } from '../../tools/claude/ClaudeCodeTool.js';
import { modelFor, runWithFallback } from '../providers/ModelRouting.js';

export type PlannerMode = 'off' | 'claude' | 'ollama' | 'auto';
export type PlannerBackend = 'claude' | 'ollama';

export interface LLMRunResult {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  costUsd?: number;
  durationMs?: number;
  /** Model that actually answered, when the backend reports it (claude: modelUsage keys). */
  servedModel?: string;
}
/** Takes a prompt (and, for claude, the model to request), returns raw model text. Injected in tests. */
export type LLMRunner = (prompt: string, model?: string) => Promise<LLMRunResult>;

export interface LLMPlanStep {
  toolName: string;
  parameters: Record<string, unknown>;
  thought: string;
}

export interface LLMPlanResult {
  steps: LLMPlanStep[];
  backend?: PlannerBackend;
  /** Steps the model proposed that were dropped (unknown tool / invalid parameters). */
  rejected: Array<{ toolName: string; reason: string }>;
  usage?: Omit<LLMRunResult, 'text'>;
  /** Claude backend only: orchestrator model asked for, and the one that actually served. */
  requestedModel?: string;
  servedModel?: string;
  error?: string;
}

export interface LLMPlannerOptions {
  registry: ToolRegistry;
  mode?: PlannerMode;
  /** If any runner is injected, only injected runners are used (no real claude/ollama). */
  runners?: Partial<Record<PlannerBackend, LLMRunner>>;
  timeoutMs?: number;
  ollamaUrl?: string;
  ollamaModel?: string;
}

const MODES: PlannerMode[] = ['off', 'claude', 'ollama', 'auto'];

export function resolvePlannerMode(explicit?: PlannerMode, hasInjectedRunner = false): PlannerMode {
  if (explicit) return explicit;
  if (process.env.VITEST && !hasInjectedRunner) return 'off';
  const env = process.env.EVA_LLM_PLANNER as PlannerMode | undefined;
  return env && MODES.includes(env) ? env : 'auto';
}

/** Short human type string for a zod schema, e.g. `string`, `"all"|"battery"`, `number?`. */
function describeZod(schema: z.ZodTypeAny): string {
  let optional = false;
  let s: z.ZodTypeAny = schema;
  for (;;) {
    const t = s._def.typeName as string;
    if (t === 'ZodOptional' || t === 'ZodDefault' || t === 'ZodNullable') {
      optional = true;
      s = s._def.innerType;
    } else if (t === 'ZodEffects') s = s._def.schema;
    else break;
  }
  const t = s._def.typeName as string;
  let base: string;
  if (t === 'ZodEnum') base = (s._def.values as string[]).map((v) => `"${v}"`).join('|');
  else if (t === 'ZodArray') base = `${describeZod(s._def.type)}[]`;
  else if (t === 'ZodLiteral') base = JSON.stringify(s._def.value);
  else base = t.replace(/^Zod/, '').toLowerCase();
  return optional ? `${base}?` : base;
}

export function describeParams(schema: z.ZodTypeAny): string {
  let s = schema;
  while (s._def.typeName === 'ZodEffects') s = s._def.schema;
  if (s._def.typeName !== 'ZodObject') return '(see tool)';
  const shape = (s as z.ZodObject<z.ZodRawShape>).shape;
  const parts = Object.entries(shape).map(([k, v]) => `${k}: ${describeZod(v)}`);
  return parts.length ? `{ ${parts.join(', ')} }` : '{}';
}

export function buildPlannerPrompt(goal: string, registry: ToolRegistry): string {
  const tools = registry
    .getAll()
    .map((t) => `- ${t.name} [risk ${t.riskLevel}]: ${t.description}\n    parameters: ${describeParams(t.inputSchema)}`)
    .join('\n');
  return [
    'You are the planner for EVA, a local macOS developer agent. Turn the user goal into an ordered list of tool calls.',
    'Use ONLY the tools below. Never invent tools or parameters. If no tool can do the goal, return {"steps":[]}.',
    'Respond with strict JSON only, no prose, no code fences: {"steps":[{"toolName":"...","parameters":{...},"thought":"one short sentence"}]}',
    '',
    'Tools:',
    tools,
    '',
    `Goal: ${goal}`,
  ].join('\n');
}

/** Extracts the first JSON object from model text (tolerates ``` fences / stray prose). */
function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error('no JSON object in model output');
  }
}

interface Routed {
  out: LLMRunResult;
  requestedModel?: string;
  servedModel?: string;
}

export class LLMPlanner {
  private registry: ToolRegistry;
  private mode: PlannerMode;
  private runners?: Partial<Record<PlannerBackend, LLMRunner>>;
  private timeoutMs: number;
  private ollamaUrl: string;
  private ollamaModel?: string;

  constructor(opts: LLMPlannerOptions) {
    this.registry = opts.registry;
    this.runners = opts.runners && Object.keys(opts.runners).length ? opts.runners : undefined;
    this.mode = resolvePlannerMode(opts.mode, !!this.runners);
    this.timeoutMs = opts.timeoutMs ?? 60_000;
    this.ollamaUrl = opts.ollamaUrl ?? 'http://127.0.0.1:11434';
    this.ollamaModel = opts.ollamaModel ?? process.env.EVA_OLLAMA_MODEL;
  }

  public getMode(): PlannerMode {
    return this.mode;
  }

  public async plan(goal: string): Promise<LLMPlanResult> {
    if (this.mode === 'off') return { steps: [], rejected: [], error: 'LLM planner is off' };
    const order: PlannerBackend[] = this.mode === 'auto' ? ['claude', 'ollama'] : [this.mode];
    const prompt = buildPlannerPrompt(goal, this.registry);
    const errors: string[] = [];

    for (const backend of order) {
      const run = this.runners ? this.runners[backend] : backend === 'claude' ? this.runClaude : this.runOllama;
      if (!run) continue;
      try {
        const { out, requestedModel, servedModel } = await this.runBackend(backend, run, prompt);
        const { steps, rejected } = this.validate(extractJson(out.text), goal);
        const { text: _t, ...usage } = out;
        return { steps, rejected, backend, usage, ...(requestedModel ? { requestedModel, servedModel } : {}) };
      } catch (err) {
        errors.push(`${backend}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return { steps: [], rejected: [], error: errors.join('; ') || 'no LLM backend available' };
  }

  /** The planner is the ORCHESTRATOR: claude runs on the best model, falling back when it is unavailable. */
  private async runBackend(backend: PlannerBackend, run: LLMRunner, prompt: string): Promise<Routed> {
    if (backend !== 'claude') return { out: await run.call(this, prompt) } as Routed;
    const { model, fallbacks } = modelFor({ role: 'orchestrator' });
    const { value, servedModel } = await runWithFallback([model, ...fallbacks], (m) => run.call(this, prompt, m));
    return { out: value, requestedModel: model, servedModel: value.servedModel ?? servedModel };
  }

  private validate(raw: unknown, goal: string): Pick<LLMPlanResult, 'steps' | 'rejected'> {
    const list = (raw as { steps?: unknown })?.steps;
    if (!Array.isArray(list)) throw new Error('model output has no "steps" array');
    const steps: LLMPlanStep[] = [];
    const rejected: LLMPlanResult['rejected'] = [];
    for (const item of list) {
      const toolName = String((item as any)?.toolName ?? '');
      const tool = this.registry.get(toolName);
      if (!tool) {
        rejected.push({ toolName, reason: 'unknown tool' });
        continue;
      }
      if (toolName.startsWith('whatsapp.') && !mentionsWhatsApp(goal)) {
        rejected.push({ toolName, reason: 'messaging tools run only when the request names WhatsApp' });
        continue;
      }
      const parsed = tool.inputSchema.safeParse((item as any).parameters ?? {});
      if (!parsed.success) {
        rejected.push({ toolName, reason: `invalid parameters: ${parsed.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; ')}` });
        continue;
      }
      steps.push({
        toolName,
        parameters: parsed.data as Record<string, unknown>,
        thought: String((item as any).thought ?? `Run ${toolName}`),
      });
    }
    return { steps, rejected };
  }

  private runClaude = async (prompt: string, model?: string): Promise<LLMRunResult> => {
    const cli = await findClaudeCli();
    const stdout = await new Promise<string>((resolve, reject) => {
      const child = execFile(
        cli,
        ['-p', prompt, '--output-format', 'json', '--tools', '', '--no-session-persistence', ...(model ? ['--model', model] : [])],
        { timeout: this.timeoutMs, maxBuffer: 4 * 1024 * 1024 },
        // A non-zero exit still carries the JSON error result on stdout; keep it so errors classify.
        (err, out) => (err && !out ? reject(err) : resolve(out)),
      );
      child.stdin?.end();
    });
    const j = JSON.parse(stdout) as {
      result?: string;
      is_error?: boolean;
      total_cost_usd?: number;
      duration_ms?: number;
      modelUsage?: Record<string, unknown>;
      usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
    };
    if (j.is_error || typeof j.result !== 'string') throw new Error(j.result ?? 'claude returned no result');
    return {
      text: j.result,
      inputTokens: j.usage?.input_tokens,
      outputTokens: j.usage?.output_tokens,
      cacheReadTokens: j.usage?.cache_read_input_tokens,
      cacheWriteTokens: j.usage?.cache_creation_input_tokens,
      costUsd: j.total_cost_usd,
      durationMs: j.duration_ms,
      servedModel: Object.keys(j.modelUsage ?? {})[0],
    };
  };

  private runOllama = async (prompt: string): Promise<LLMRunResult> => {
    const signal = () => AbortSignal.timeout(this.timeoutMs);
    let model = this.ollamaModel;
    if (!model) {
      const tags = (await (await fetch(`${this.ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(800) })).json()) as {
        models?: Array<{ name: string }>;
      };
      model = tags.models?.[0]?.name;
      if (!model) throw new Error('Ollama has no models installed (ollama pull llama3)');
    }
    const res = await fetch(`${this.ollamaUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt, stream: false, format: 'json' }),
      signal: signal(),
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const d = (await res.json()) as { response: string; prompt_eval_count?: number; eval_count?: number; total_duration?: number };
    return {
      text: d.response,
      inputTokens: d.prompt_eval_count,
      outputTokens: d.eval_count,
      durationMs: d.total_duration ? Math.round(d.total_duration / 1e6) : undefined,
    };
  };
}
