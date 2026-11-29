/**
 * EVA Academic Benchmark & Local Inference Developer Tools (Phase 22)
 * Provides `benchmark.run` and `inference.local_status` tools.
 */

import { z } from 'zod';
import {
  ToolContract,
  RiskLevel,
  ToolResult,
  VerificationResult,
  ExecutionContext,
} from '../../core/tools/ToolContract.js';
import { AcademicBenchmarkSuite } from '../../core/evaluation/AcademicBenchmarkSuite.js';
import { LocalInferenceEngine } from '../../core/inference/LocalInferenceEngine.js';

// ==========================================
// 1. benchmark.run
// ==========================================
export const BenchmarkRunInputSchema = z.object({
  category: z.enum(['all', 'intent', 'context', 'latency', 'security']).optional().default('all'),
  samples: z.number().int().min(5).max(100).optional().default(20),
});
export type BenchmarkRunInput = z.infer<typeof BenchmarkRunInputSchema>;

export const BenchmarkRunOutputSchema = z.object({
  category: z.string(),
  executiveSummary: z.string(),
  intentAccuracy: z.number().optional(),
  intentF1Score: z.number().optional(),
  charSavingsPercent: z.number().optional(),
  medianLatencyMs: z.number().optional(),
  policyEnforcementRate: z.number().optional(),
  latexTableSnippet: z.string().optional(),
  benchmarkResults: z.any(),
});
export type BenchmarkRunOutput = z.infer<typeof BenchmarkRunOutputSchema>;

export class BenchmarkRunTool implements ToolContract<BenchmarkRunInput, BenchmarkRunOutput> {
  public readonly name = 'benchmark.run';
  public readonly version = '1.0.0';
  public readonly description =
    'Executes EVA academic capstone evaluation benchmarks (intent accuracy, context compaction, latency, security) and generates scientific reports';
  public readonly riskLevel: RiskLevel = 'READ';
  public readonly timeoutMs = 30000;
  public readonly inputSchema = BenchmarkRunInputSchema;
  public readonly outputSchema = BenchmarkRunOutputSchema;

  private suite: AcademicBenchmarkSuite;

  constructor(suite?: AcademicBenchmarkSuite) {
    this.suite = suite ?? new AcademicBenchmarkSuite();
  }

  public async execute(
    params: BenchmarkRunInput,
    ctx: ExecutionContext
  ): Promise<ToolResult<BenchmarkRunOutput>> {
    const startTime = Date.now();
    try {
      const category = params?.category || 'all';

      if (category === 'intent') {
        const intent = await this.suite.runIntentBenchmark();
        return {
          success: true,
          data: {
            category: 'intent',
            executiveSummary: `Intent accuracy ${intent.accuracy}% (${intent.methodology}); mean latency ${intent.meanLatencyMs}ms.`,
            intentAccuracy: intent.accuracy,
            intentF1Score: intent.f1Score,
            benchmarkResults: intent,
          },
          metrics: { durationMs: Date.now() - startTime, timestamp: Date.now() },
        };
      }

      if (category === 'context') {
        const context = await this.suite.runContextBenchmark();
        return {
          success: true,
          data: {
            category: 'context',
            executiveSummary: `Context compaction removed ${context.savingsPercentage}% of characters (${context.methodology}): ${context.totalRawChars} -> ${context.totalCompactedChars} chars, ${context.totalRawLines} -> ${context.totalCompactedLines} lines.`,
            charSavingsPercent: context.savingsPercentage,
            benchmarkResults: context,
          },
          metrics: { durationMs: Date.now() - startTime, timestamp: Date.now() },
        };
      }

      if (category === 'latency') {
        const samples = params.samples ?? 20;
        const latency = await this.suite.runLatencyBenchmark(samples);
        return {
          success: true,
          data: {
            category: 'latency',
            executiveSummary: `Pipeline latency (${latency.methodology}): P50=${latency.medianP50Ms}ms, P95=${latency.p95Ms}ms, Mean=${latency.meanMs}ms.`,
            medianLatencyMs: latency.medianP50Ms,
            benchmarkResults: latency,
          },
          metrics: { durationMs: Date.now() - startTime, timestamp: Date.now() },
        };
      }

      if (category === 'security') {
        const security = await this.suite.runSecurityBenchmark();
        return {
          success: true,
          data: {
            category: 'security',
            executiveSummary: `Policy enforcement ${security.policyEnforcementRate}% (${security.methodology}), ${security.falseNegativeRate}% false negatives on that set.`,
            policyEnforcementRate: security.policyEnforcementRate,
            benchmarkResults: security,
          },
          metrics: { durationMs: Date.now() - startTime, timestamp: Date.now() },
        };
      }

      // Default: Run complete academic benchmark suite
      const report = await this.suite.generateFullReport();
      return {
        success: true,
        data: {
          category: 'all',
          executiveSummary: report.executiveSummary,
          intentAccuracy: report.intentBenchmark.accuracy,
          intentF1Score: report.intentBenchmark.f1Score,
          charSavingsPercent: report.contextBenchmark.savingsPercentage,
          medianLatencyMs: report.latencyBenchmark.medianP50Ms,
          policyEnforcementRate: report.securityBenchmark.policyEnforcementRate,
          latexTableSnippet: report.latexTableSnippet,
          benchmarkResults: report,
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: Date.now() },
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        error: {
          code: 'BENCHMARK_EXECUTION_FAILED',
          message: `Academic benchmark failed: ${msg}`,
          category: 'recoverable',
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: Date.now() },
      };
    }
  }

  public async verify(
    params: BenchmarkRunInput,
    result: ToolResult<BenchmarkRunOutput>
  ): Promise<VerificationResult> {
    return {
      verified: result.success,
      status: result.success ? 'CONFIRMED' : 'FAILED',
      evidence: result.success
        ? `Academic evaluation executed successfully. Report: ${result.data?.executiveSummary}`
        : `Benchmark failed: ${result.error?.message}`,
    };
  }
}

// ==========================================
// 2. inference.local_status
// ==========================================
export const LocalInferenceStatusInputSchema = z.object({
  model: z.string().optional(),
});
export type LocalInferenceStatusInput = z.infer<typeof LocalInferenceStatusInputSchema>;

export const LocalInferenceStatusOutputSchema = z.object({
  online: z.boolean(),
  baseUrl: stringOrUnknown(),
  defaultModel: z.string(),
  activeModelsCount: z.number(),
  installedModels: z.array(
    z.object({
      name: z.string(),
      sizeBytes: z.number(),
      parameterSize: z.string().optional(),
      quantization: z.string().optional(),
    })
  ),
  operatingMode: z.string(),
  isSimulated: z.boolean(),
  hint: z.string().optional(),
});
function stringOrUnknown() {
  return z.string();
}
export type LocalInferenceStatusOutput = z.infer<typeof LocalInferenceStatusOutputSchema>;

export class LocalInferenceStatusTool
  implements ToolContract<LocalInferenceStatusInput, LocalInferenceStatusOutput>
{
  public readonly name = 'inference.local_status';
  public readonly version = '1.0.0';
  public readonly description =
    'Inspects local offline inference server (Ollama) health, installed models, parameter size, and privacy mode';
  public readonly riskLevel: RiskLevel = 'READ';
  public readonly timeoutMs = 5000;
  public readonly inputSchema = LocalInferenceStatusInputSchema;
  public readonly outputSchema = LocalInferenceStatusOutputSchema;

  private engine: LocalInferenceEngine;

  constructor(engine?: LocalInferenceEngine) {
    this.engine = engine ?? new LocalInferenceEngine();
  }

  public async execute(
    params: LocalInferenceStatusInput,
    ctx: ExecutionContext
  ): Promise<ToolResult<LocalInferenceStatusOutput>> {
    const startTime = Date.now();
    try {
      const health = await this.engine.checkHealth();
      const models = await this.engine.listModels().catch(() => []);

      const installedModels = models.map((m) => ({
        name: m.name,
        sizeBytes: m.sizeBytes,
        parameterSize: m.details?.parameterSize || 'Unknown',
        quantization: m.details?.quantizationLevel || 'GGUF',
      }));

      // Simulated only if the engine was explicitly built with the simulation fallback.
      const isSimulated = models.some((m) => m.isSimulated);

      return {
        success: true,
        data: {
          online: health.online,
          baseUrl: this.engine.getBaseUrl(),
          defaultModel: this.engine.getDefaultModel(),
          activeModelsCount: installedModels.length,
          installedModels,
          operatingMode: health.online ? 'ONLINE_LOCAL' : isSimulated ? 'SIMULATED' : 'NOT RUNNING',
          isSimulated,
          hint: health.hint,
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: Date.now() },
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        error: {
          code: 'LOCAL_INFERENCE_STATUS_FAILED',
          message: `Failed to query local inference status: ${msg}`,
          category: 'recoverable',
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: Date.now() },
      };
    }
  }

  public async verify(
    params: LocalInferenceStatusInput,
    result: ToolResult<LocalInferenceStatusOutput>
  ): Promise<VerificationResult> {
    return {
      verified: result.success,
      status: result.success ? 'CONFIRMED' : 'FAILED',
      evidence: result.success
        ? `Local inference engine inspected. Active models: ${result.data?.activeModelsCount}. Mode: ${result.data?.operatingMode}.`
        : `Local inference query failed: ${result.error?.message}`,
    };
  }
}
