/**
 * Honest provider detection. Nothing is "available" until a real probe says so.
 * EVA is local-only: the only network call is loopback to Ollama; cloud API keys are
 * reported as present but never used (no client is implemented in this build).
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface ProviderProbeResult {
  probedAt: string;
  claudeCli: { available: boolean; path?: string };
  ollama: { available: boolean; version?: string; error?: string };
  apiKeys: { anthropic: boolean; openai: boolean; gemini: boolean };
  /** Human-readable note for key-only providers. */
  apiKeyNote: string;
}

export interface ProbeOptions {
  /** Returns the path of a binary on PATH, or undefined. Injectable for tests. */
  which?: (bin: string) => Promise<string | undefined>;
  fetchFn?: typeof fetch;
  env?: NodeJS.ProcessEnv;
  ollamaUrl?: string;
  timeoutMs?: number;
}

const defaultWhich = async (bin: string): Promise<string | undefined> => {
  try {
    const { stdout } = await execFileAsync('which', [bin]);
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
};

export async function probeProviders(opts: ProbeOptions = {}): Promise<ProviderProbeResult> {
  const env = opts.env ?? process.env;
  const fetchFn = opts.fetchFn ?? fetch;
  const base = opts.ollamaUrl ?? 'http://127.0.0.1:11434';

  const claudePath = await (opts.which ?? defaultWhich)('claude');

  let ollama: ProviderProbeResult['ollama'];
  try {
    const res = await fetchFn(`${base}/api/version`, { signal: AbortSignal.timeout(opts.timeoutMs ?? 800) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { version?: string };
    ollama = { available: true, version: data.version };
  } catch (err) {
    ollama = { available: false, error: err instanceof Error ? err.message : String(err) };
  }

  return {
    probedAt: new Date().toISOString(),
    claudeCli: { available: !!claudePath, path: claudePath },
    ollama,
    apiKeys: { anthropic: !!env.ANTHROPIC_API_KEY, openai: !!env.OPENAI_API_KEY, gemini: !!env.GEMINI_API_KEY },
    apiKeyNote: 'key present, no client implemented — local-only build',
  };
}
