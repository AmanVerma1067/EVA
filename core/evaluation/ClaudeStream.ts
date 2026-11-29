/**
 * Parser for `claude -p --output-format stream-json --verbose` (Claude Code's own usage reports, counted by
 * Claude's tokenizer). One parser and one set of formulas for every run, live or loaded from a baseline file.
 * Never throws: bad input yields `valid: false` with a reason.
 */

export interface ModelBreakdown {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** inputTokens + cacheReadTokens + cacheWriteTokens + outputTokens. */
  tokens: number;
  costUsd: number;
  contextWindow?: number;
}

export interface ParsedRun {
  valid: boolean;
  invalidReason?: string;
  /** The failure is an expired / missing login (retrying will not help). */
  authError: boolean;
  /** usage.input_tokens + cache_creation_input_tokens + cache_read_input_tokens (from the result event). */
  inputTotal: number;
  outputTokens: number;
  /** inputTotal + usage.output_tokens: the MAIN model only (result.usage); excludes Claude Code's background calls. */
  tokensTotal: number;
  /** Σ over result.modelUsage of (input + cache read + cache creation + output): every model Claude Code used, incl. background calls (e.g. haiku). */
  tokensAllModels: number;
  /** 'usage-fallback' = modelUsage absent or empty, tokensAllModels equals tokensTotal. */
  tokensAllModelsSource: 'modelUsage' | 'usage-fallback';
  modelBreakdown: ModelBreakdown[];
  /** Independent cross-check: Σ over unique assistant messages of (input + cache_creation + cache_read). Should equal inputTotal. */
  inputSumOfTurns: number;
  /** max over unique assistant messages of (input + cache_creation + cache_read). */
  peakContext: number;
  /** peakContext / modelUsage[model].contextWindow x 100, only when the CLI reported contextWindow. */
  peakContextPct?: number;
  /** Same sum for the first unique assistant message. */
  firstTurnInput: number;
  costUsd: number;
  timeMs: number;
  turns: number;
  /** Count of tool_use blocks across unique assistant messages. */
  toolCalls: number;
  answer: string;
  fingerprint: { model: string; claudeCodeVersion: string; toolCount: number; mcpServerCount: number; pluginCount: number; hookEventCount: number };
  rawLineCount: number;
}

/** Controlled flags, identical for every run on both sides and both machines. Keep in sync with scripts/baseline_without_eva.mjs. */
export const buildClaudeArgs = (prompt: string, o: { model?: string; tools?: string } = {}): string[] => [
  '-p', prompt, '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--restricted', '--strict-mcp-config', '--disable-slash-commands',
  '--tools', o.tools ?? 'Read,Grep,Glob', ...(o.model ? ['--model', o.model] : []),
];

const AUTH_ERROR = /authenticat|oauth|login|expired/i;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const n0 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const len = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
const inputOf = (u: unknown): number => (isObj(u) ? n0(u.input_tokens) + n0(u.cache_creation_input_tokens) + n0(u.cache_read_input_tokens) : 0);

interface Acc {
  fp: ParsedRun['fingerprint'];
  turns: Map<string, unknown>; // message.id -> last usage seen (insertion order = first appearance)
  toolUseIds: Set<string>;
  anon: number;
  result?: Obj;
}

function onSystem(acc: Acc, ev: Obj): void {
  const fp = acc.fp;
  if (ev.subtype === 'hook_started' || ev.subtype === 'hook_response') fp.hookEventCount++;
  if (ev.subtype !== 'init') return;
  if (typeof ev.model === 'string') fp.model = ev.model;
  if (typeof ev.claude_code_version === 'string') fp.claudeCodeVersion = ev.claude_code_version;
  fp.toolCount = len(ev.tools);
  fp.mcpServerCount = len(ev.mcp_servers);
  fp.pluginCount = len(ev.plugins);
}

function onAssistant(acc: Acc, m: Obj): void {
  if (isObj(m.usage)) acc.turns.set(typeof m.id === 'string' ? m.id : `anon-${acc.anon++}`, m.usage);
  const blocks = Array.isArray(m.content) ? m.content : [];
  for (const b of blocks) {
    if (isObj(b) && b.type === 'tool_use') acc.toolUseIds.add(typeof b.id === 'string' ? b.id : `anon-tool-${acc.anon++}`);
  }
}

function onEvent(acc: Acc, ev: unknown): void {
  if (!isObj(ev)) return;
  if (ev.type === 'system') onSystem(acc, ev);
  else if (ev.type === 'assistant' && isObj(ev.message)) onAssistant(acc, ev.message);
  else if (ev.type === 'result') acc.result = ev;
}

const tryJson = (line: string): unknown => {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
};

/** contextWindow reported for the model, 0 when absent. */
function contextWindow(result: Obj | undefined, model: string): number {
  const mu = result && isObj(result.modelUsage) ? result.modelUsage : {};
  const m = mu[model];
  return isObj(m) ? n0(m.contextWindow) : 0;
}

function breakdownOf(result: Obj | undefined): ModelBreakdown[] {
  const mu = result && isObj(result.modelUsage) ? result.modelUsage : {};
  return Object.entries(mu).filter(([, m]) => isObj(m)).map(([model, v]) => {
    const m = v as Obj;
    const cw = n0(m.contextWindow);
    const b = { model, inputTokens: n0(m.inputTokens), outputTokens: n0(m.outputTokens), cacheReadTokens: n0(m.cacheReadInputTokens), cacheWriteTokens: n0(m.cacheCreationInputTokens) };
    return { ...b, tokens: b.inputTokens + b.outputTokens + b.cacheReadTokens + b.cacheWriteTokens, costUsd: n0(m.costUSD), ...(cw > 0 ? { contextWindow: cw } : {}) };
  });
}

/** Why a run is unusable, or undefined when valid. */
function invalidity(result: Obj | undefined, answer: string, inputTotal: number): { reason?: string; auth: boolean } {
  if (!result) return { reason: 'no result event in the stream (run crashed, timed out or produced no JSON)', auth: false };
  if (result.is_error === true) {
    const msg = answer.replace(/\s+/g, ' ').trim().slice(0, 300) || 'is_error with no message';
    const auth = AUTH_ERROR.test(msg);
    return { reason: auth ? `${msg} (run \`claude\`, then \`/login\`, and retry)` : msg, auth };
  }
  return inputTotal <= 0 ? { reason: 'inputTotal is 0 (the result event carried no usage)', auth: false } : { auth: false };
}

export function parseClaudeStream(stdout: string): ParsedRun {
  const acc: Acc = { fp: { model: 'unknown', claudeCodeVersion: 'unknown', toolCount: 0, mcpServerCount: 0, pluginCount: 0, hookEventCount: 0 }, turns: new Map(), toolUseIds: new Set(), anon: 0 };
  const lines = stdout.split('\n').filter((l) => l.trim());
  for (const line of lines) onEvent(acc, tryJson(line));

  const { result } = acc;
  const ctx = [...acc.turns.values()].map(inputOf);
  const u = result && isObj(result.usage) ? result.usage : {};
  const inputTotal = inputOf(u);
  const outputTokens = n0((u as Obj).output_tokens);
  const peakContext = ctx.length ? Math.max(...ctx) : 0;
  const cw = contextWindow(result, acc.fp.model);
  const answer = result && typeof result.result === 'string' ? result.result : '';
  const bad = invalidity(result, answer, inputTotal);
  const modelBreakdown = breakdownOf(result);
  return {
    valid: bad.reason === undefined,
    ...(bad.reason === undefined ? {} : { invalidReason: bad.reason }),
    authError: bad.auth,
    inputTotal,
    outputTokens,
    tokensTotal: inputTotal + outputTokens,
    tokensAllModels: modelBreakdown.length ? modelBreakdown.reduce((a, m) => a + m.tokens, 0) : inputTotal + outputTokens,
    tokensAllModelsSource: modelBreakdown.length ? 'modelUsage' : 'usage-fallback',
    modelBreakdown,
    inputSumOfTurns: ctx.reduce((a, b) => a + b, 0),
    peakContext,
    ...(cw > 0 ? { peakContextPct: (peakContext / cw) * 100 } : {}),
    firstTurnInput: ctx[0] ?? 0,
    costUsd: n0(result?.total_cost_usd),
    timeMs: n0(result?.duration_ms),
    turns: n0(result?.num_turns),
    toolCalls: acc.toolUseIds.size,
    answer,
    fingerprint: acc.fp,
    rawLineCount: lines.length,
  };
}

const trunc = (v: string, n = 100): string => (v.length > n ? `${v.slice(0, n)}…` : v);

/** One stream-json line as human-readable progress: assistant text, and one line per tool call (e.g. "→ Write index.html"). */
export function formatStreamLine(line: string): string {
  let ev: { type?: string; message?: { content?: unknown[] } };
  try {
    ev = JSON.parse(line);
  } catch {
    return '';
  }
  if (ev?.type !== 'assistant' || !Array.isArray(ev.message?.content)) return '';
  let out = '';
  for (const b of ev.message!.content! as { type?: string; text?: string; name?: string; input?: Record<string, unknown> }[]) {
    if (b?.type === 'text' && typeof b.text === 'string') out += `${b.text}\n`;
    else if (b?.type === 'tool_use') {
      const i = b.input ?? {};
      const target = i.file_path ?? i.path ?? i.pattern ?? i.command ?? i.description ?? '';
      out += `→ ${b.name}${target ? ` ${trunc(String(target))}` : ''}\n`;
    }
  }
  return out;
}

