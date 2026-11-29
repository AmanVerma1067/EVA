/**
 * EVA Local Offline Inference Engine
 * Conforms to Section 12, 14, 15 of EVA Architecture Specification
 * Provides high-performance, private, zero-cloud local LLM execution via Ollama / DeepSeek / Llama
 * Implemented using Node standard library fetch with zero external npm dependencies (Ponytail YAGNI).
 */

import { rootLogger, Logger } from '../logger/Logger.js';

export interface LocalInferenceConfig {
  baseUrl?: string;
  defaultModel?: string;
  timeoutMs?: number;
  /** Off by default. When true, results are fabricated and carry isSimulated: true. */
  enableSimulationFallback?: boolean;
}

export const OLLAMA_INSTALL_HINT = 'brew install ollama && ollama serve';

export interface LocalModelInfo {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
  digest: string;
  /** True only when fabricated by the explicit simulation fallback. */
  isSimulated?: boolean;
  details?: {
    format?: string;
    family?: string;
    parameterSize?: string;
    quantizationLevel?: string;
  };
}

export interface LocalGenerateRequest {
  prompt: string;
  model?: string;
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
}

export interface LocalGenerateResponse {
  text: string;
  model: string;
  /** Ollama prompt_eval_count / eval_count exactly as reported; absent when Ollama did not report them (never estimated). */
  promptTokens?: number;
  completionTokens?: number;
  totalDurationMs: number;
  loadDurationMs?: number;
  evalDurationMs?: number;
  /** eval_count / eval_duration, both as reported by Ollama; absent otherwise. */
  tokensPerSecond?: number;
  isSimulated: boolean;
}

export class LocalInferenceEngine {
  private baseUrl: string;
  private defaultModel: string;
  private timeoutMs: number;
  private enableSimulationFallback: boolean;
  private logger: Logger;

  constructor(config: LocalInferenceConfig = {}) {
    this.baseUrl = config.baseUrl || 'http://127.0.0.1:11434';
    this.defaultModel = config.defaultModel || 'llama3';
    this.timeoutMs = config.timeoutMs || 10000;
    this.enableSimulationFallback = config.enableSimulationFallback ?? false;
    this.logger = rootLogger.child('eva:local-inference');
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public getDefaultModel(): string {
    return this.defaultModel;
  }

  /**
   * Health probe checking connectivity to local Ollama daemon.
   */
  public async checkHealth(): Promise<{
    online: boolean;
    baseUrl: string;
    version?: string;
    activeModels: number;
    status: 'RUNNING' | 'NOT RUNNING';
    hint?: string;
    error?: string;
  }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.min(this.timeoutMs, 3000));

    try {
      const res = await fetch(`${this.baseUrl}/api/version`, {
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      }

      const data = (await res.json()) as { version?: string };
      const models = await this.listModels().catch(() => []);

      return {
        online: true,
        baseUrl: this.baseUrl,
        version: data.version || 'unknown',
        activeModels: models.length,
        status: 'RUNNING',
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.debug('Ollama daemon health check failed', { error: msg });
      return {
        online: false,
        baseUrl: this.baseUrl,
        activeModels: 0,
        status: 'NOT RUNNING',
        hint: OLLAMA_INSTALL_HINT,
        error: msg,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Lists available local models stored in Ollama repository.
   */
  public async listModels(): Promise<LocalModelInfo[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, {
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`Failed to list models: HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        models?: Array<{
          name: string;
          size: number;
          modified_at: string;
          digest: string;
          details?: {
            format?: string;
            family?: string;
            parameter_size?: string;
            quantization_level?: string;
          };
        }>;
      };

      if (!data.models) return [];

      return data.models.map((m) => ({
        name: m.name,
        sizeBytes: m.size,
        modifiedAt: m.modified_at,
        digest: m.digest,
        details: m.details
          ? {
              format: m.details.format,
              family: m.details.family,
              parameterSize: m.details.parameter_size,
              quantizationLevel: m.details.quantization_level,
            }
          : undefined,
      }));
    } catch (err) {
      if (this.enableSimulationFallback) {
        // Return default configured model metadata in simulation mode
        return [
          {
            name: this.defaultModel,
            sizeBytes: 4661224676,
            modifiedAt: new Date().toISOString(),
            digest: 'sha256:simulate_local_offline_model_weights',
            isSimulated: true,
            details: {
              format: 'gguf',
              family: 'llama',
              parameterSize: '8.0B',
              quantizationLevel: 'Q4_K_M',
            },
          },
          {
            name: 'deepseek-r1:8b',
            sizeBytes: 4920709632,
            modifiedAt: new Date().toISOString(),
            digest: 'sha256:simulate_deepseek_r1_local_weights',
            isSimulated: true,
            details: {
              format: 'gguf',
              family: 'deepseek',
              parameterSize: '8.0B',
              quantizationLevel: 'Q4_K_M',
            },
          },
        ];
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Generates a single-shot completion from local model.
   */
  public async generate(req: LocalGenerateRequest): Promise<LocalGenerateResponse> {
    const startTime = Date.now();
    const model = req.model || this.defaultModel;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const payload: Record<string, unknown> = {
        model,
        prompt: req.prompt,
        stream: false,
        options: {
          temperature: req.temperature ?? 0.2,
          num_predict: req.maxTokens ?? 1024,
        },
      };

      if (req.systemPrompt) {
        payload.system = req.systemPrompt;
      }

      const res = await fetch(`${this.baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`Local inference failed with HTTP ${res.status}: ${res.statusText}`);
      }

      const data = (await res.json()) as {
        response: string;
        model: string;
        prompt_eval_count?: number;
        eval_count?: number;
        total_duration?: number;
        load_duration?: number;
        eval_duration?: number;
      };

      const durationMs = Date.now() - startTime;
      const tokensPerSecond = data.eval_count && data.eval_duration ? Math.round((data.eval_count / (data.eval_duration / 1e9)) * 10) / 10 : undefined;

      return {
        text: data.response,
        model: data.model || model,
        promptTokens: data.prompt_eval_count,
        completionTokens: data.eval_count,
        totalDurationMs: durationMs,
        loadDurationMs: data.load_duration ? Math.round(data.load_duration / 1e6) : undefined,
        evalDurationMs: data.eval_duration ? Math.round(data.eval_duration / 1e6) : undefined,
        tokensPerSecond,
        isSimulated: false,
      };
    } catch (err: unknown) {
      if (this.enableSimulationFallback) {
        return this.synthesizeSimulatedCompletion(req, startTime);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Real-time streaming generation using async generator yielding tokens as they arrive.
   */
  public async *streamGenerate(
    req: LocalGenerateRequest
  ): AsyncGenerator<string, LocalGenerateResponse, void> {
    const startTime = Date.now();
    const model = req.model || this.defaultModel;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    let accumulatedText = '';
    let promptTokens: number | undefined;
    let completionTokens: number | undefined;
    let evalDuration: number | undefined;

    try {
      const payload: Record<string, unknown> = {
        model,
        prompt: req.prompt,
        stream: true,
        options: {
          temperature: req.temperature ?? 0.2,
          num_predict: req.maxTokens ?? 1024,
        },
      };

      if (req.systemPrompt) {
        payload.system = req.systemPrompt;
      }

      const res = await fetch(`${this.baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`Stream request failed: HTTP ${res.status}`);
      }

      // Read Web Stream reader
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          try {
            const chunk = JSON.parse(trimmed) as {
              response?: string;
              done?: boolean;
              prompt_eval_count?: number;
              eval_count?: number;
              eval_duration?: number;
            };

            if (chunk.response) {
              accumulatedText += chunk.response;
              yield chunk.response;
            }

            if (chunk.prompt_eval_count) promptTokens = chunk.prompt_eval_count;
            if (chunk.eval_count) completionTokens = chunk.eval_count;
            if (chunk.eval_duration) evalDuration = chunk.eval_duration;
          } catch {
            // Ignore partial malformed json
          }
        }
      }

      const durationMs = Date.now() - startTime;
      const tps = completionTokens && evalDuration ? Math.round((completionTokens / (evalDuration / 1e9)) * 10) / 10 : undefined;

      return {
        text: accumulatedText,
        model,
        promptTokens,
        completionTokens,
        totalDurationMs: durationMs,
        tokensPerSecond: tps,
        isSimulated: false,
      };
    } catch (err: unknown) {
      if (this.enableSimulationFallback) {
        const simulated = this.synthesizeSimulatedCompletion(req, startTime);
        // Yield tokens sequentially in simulation mode
        const words = simulated.text.split(' ');
        for (let i = 0; i < words.length; i++) {
          const token = (i === 0 ? '' : ' ') + words[i];
          yield token;
        }
        return simulated;
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Deterministic local fallback generator for offline testing or environments without Ollama.
   */
  private synthesizeSimulatedCompletion(
    req: LocalGenerateRequest,
    startTime: number
  ): LocalGenerateResponse {
    const prompt = req.prompt.toLowerCase();
    let text = '';

    if (prompt.includes('git')) {
      text = 'Local Git tree status verified. Workspace is clean and tracking main.';
    } else if (prompt.includes('health') || prompt.includes('status')) {
      text = 'EVA Local Model Runtime is functioning normally with zero external network connectivity.';
    } else if (prompt.includes('refactor') || prompt.includes('code')) {
      text = 'Refactor verification complete: 0 syntax errors, 100% test pass rate, and zero leaked secrets.';
    } else {
      text = `[SIMULATED] Processed prompt "${req.prompt.slice(0, 50)}..." via ${req.model || this.defaultModel} in offline mode.`;
    }

    const durationMs = Date.now() - startTime;

    return {
      text,
      model: `${req.model || this.defaultModel} (SIMULATED)`,
      totalDurationMs: durationMs,
      isSimulated: true,
    };
  }
}
