/**
 * EVA Context & Token Optimization Tools (Phase 18)
 * Provides context.analyze and context.budget tools
 */

import { z } from 'zod';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { ToolContract, RiskLevel, ToolResult, VerificationResult, ExecutionContext } from '../../core/tools/ToolContract.js';
import { ASTSymbolParser } from '../../core/context/ASTSymbolParser.js';
import { ContextPruner } from '../../core/context/ContextPruner.js';
import { TokenBudgetRadar } from '../../core/context/TokenBudgetRadar.js';
import { buildContextPack } from '../../core/context/RepoContextEngine.js';

// ==========================================
// 1. context.analyze
// ==========================================
export const ContextAnalyzeInputSchema = z.object({
  /** Single-file mode. */
  path: z.string().min(1).optional(),
  targetSymbol: z.string().optional(),
  /** Repo mode: task description; builds a ranked context pack for the whole workspace. */
  query: z.string().min(1).optional(),
  budgetTokens: z.number().int().positive().optional(),
}).refine((v) => v.path || v.query, { message: 'Provide either path (single file) or query (repo mode)' });
export type ContextAnalyzeInput = z.infer<typeof ContextAnalyzeInputSchema>;

export const ContextAnalyzeOutputSchema = z.object({
  filePath: z.string(),
  mode: z.enum(['file', 'repo']).optional(),
  /** File mode only: exact size of the file. */
  originalChars: z.number().optional(),
  originalLines: z.number().optional(),
  /** Exact size of contextSlice (the outline in file mode, the pack in repo mode). */
  slicedChars: z.number(),
  slicedLines: z.number(),
  /** File mode only: (originalChars - slicedChars) / originalChars * 100. */
  charReductionPct: z.number().optional(),
  symbolsCount: z.number(),
  symbols: z.array(z.string()),
  contextSlice: z.string(),
  /** Repo mode only: exact file/item counts and measured timings. */
  repo: z.object({ files: z.number(), items: z.number(), indexMs: z.number(), rankMs: z.number(), totalMs: z.number() }).optional(),
});
export type ContextAnalyzeOutput = z.infer<typeof ContextAnalyzeOutputSchema>;

export class ContextAnalyzeTool implements ToolContract<ContextAnalyzeInput, ContextAnalyzeOutput> {
  public readonly name = 'context.analyze';
  public readonly version = '1.0.0';
  public readonly description = 'Single file (path): AST symbol outline slice with exact chars/lines before and after. Repo mode (query): ranked context pack for a task with its exact chars/lines, file and item counts, and timings';
  public readonly riskLevel: RiskLevel = 'READ';
  public readonly timeoutMs = 60000;
  public readonly inputSchema = ContextAnalyzeInputSchema;
  public readonly outputSchema = ContextAnalyzeOutputSchema;

  private parser: ASTSymbolParser;
  private pruner: ContextPruner;

  constructor(options?: { parser?: ASTSymbolParser; pruner?: ContextPruner }) {
    this.parser = options?.parser ?? new ASTSymbolParser();
    this.pruner = options?.pruner ?? new ContextPruner(this.parser);
  }

  public async execute(params: ContextAnalyzeInput, ctx: ExecutionContext): Promise<ToolResult<ContextAnalyzeOutput>> {
    const startTime = Date.now();
    try {
      if (params.query) {
        const pack = buildContextPack(params.query, { repoRoot: ctx.workspaceRoot, budgetTokens: params.budgetTokens });
        const files = new Set(pack.items.filter((i) => i.kind !== 'map').map((i) => i.path)).size;
        return {
          success: true,
          data: {
            filePath: params.query,
            mode: 'repo',
            slicedChars: pack.chars,
            slicedLines: pack.lines,
            symbolsCount: pack.items.filter((i) => i.symbol).length,
            symbols: [],
            contextSlice: pack.text,
            repo: { files, items: pack.items.length, ...pack.timings },
          },
          metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
        };
      }
      const resolved = path.isAbsolute(params.path!) ? params.path! : path.resolve(ctx.workspaceRoot, params.path!);
      if (!fs.existsSync(resolved)) {
        return {
          success: false,
          error: {
            code: 'FILE_NOT_FOUND',
            message: `Target file not found: ${resolved}`,
            category: 'recoverable',
          },
          metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
        };
      }

      const code = fs.readFileSync(resolved, 'utf-8');
      const parsed = this.parser.parseSource(code, path.basename(resolved));
      const slice = this.parser.createContextSlice({
        code,
        fileName: path.basename(resolved),
        targetSymbol: params.targetSymbol,
      });

      return {
        success: true,
        data: {
          filePath: params.path!,
          mode: 'file',
          originalChars: slice.originalChars,
          originalLines: slice.originalLines,
          slicedChars: slice.slicedChars,
          slicedLines: slice.slicedLines,
          charReductionPct: slice.charReductionPct,
          symbolsCount: parsed.symbols.length,
          symbols: parsed.symbols.map((s) => `${s.kind} ${s.name}`),
          contextSlice: slice.slicedCode,
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    } catch (err) {
      return {
        success: false,
        error: {
          code: 'CONTEXT_ANALYZE_ERROR',
          message: String(err),
          category: 'recoverable',
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    }
  }

  public async verify(params: ContextAnalyzeInput, result: ToolResult<ContextAnalyzeOutput>): Promise<VerificationResult> {
    if (!result.success) {
      return { verified: false, status: 'FAILED', evidence: result.error?.message ?? 'Analysis failed' };
    }
    const d = result.data;
    const evidence = d?.mode === 'repo'
      ? `Built context pack: ${d.slicedChars} chars, ${d.slicedLines} lines from ${d.repo?.files} files.`
      : `Parsed ${d?.symbolsCount} symbols; ${d?.originalChars} -> ${d?.slicedChars} chars (${d?.charReductionPct}% fewer).`;
    return { verified: true, status: 'CONFIRMED', evidence };
  }
}

// ==========================================
// 2. context.budget
// ==========================================
export const ContextBudgetInputSchema = z.object({
  action: z.enum(['status', 'set_limit']).optional().default('status'),
  dailyLimit: z.number().positive().optional(),
});
export type ContextBudgetInput = z.infer<typeof ContextBudgetInputSchema>;

export const ContextBudgetOutputSchema = z.object({
  sessionTotalTokens: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cachedTokens: z.number(),
  costUsd: z.number(),
  dailyLimit: z.number(),
  usagePercentage: z.number(),
  remainingTokens: z.number(),
  gauge: z.string(),
  claudeLimitDetected: z.boolean(),
  claudeLimitDetails: z.string().optional(),
});
export type ContextBudgetOutput = z.infer<typeof ContextBudgetOutputSchema>;

export class ContextBudgetTool implements ToolContract<ContextBudgetInput, ContextBudgetOutput> {
  public readonly name = 'context.budget';
  public readonly version = '1.0.0';
  public readonly description = 'Reports token utilization and cost exactly as reported by Claude Code/Ollama, and Claude Code quota limits';
  public readonly riskLevel: RiskLevel = 'READ';
  public readonly timeoutMs = 5000;
  public readonly inputSchema = ContextBudgetInputSchema;
  public readonly outputSchema = ContextBudgetOutputSchema;

  private radar: TokenBudgetRadar;

  constructor(options?: { radar?: TokenBudgetRadar }) {
    this.radar = options?.radar ?? new TokenBudgetRadar();
  }

  public async execute(params: ContextBudgetInput): Promise<ToolResult<ContextBudgetOutput>> {
    const startTime = Date.now();
    try {
      if (params.action === 'set_limit' && params.dailyLimit) {
        this.radar.setBudgetConfig({ dailyTokenLimit: params.dailyLimit });
      }

      const report = this.radar.getStatusReport();

      return {
        success: true,
        data: {
          sessionTotalTokens: report.sessionTotalTokens,
          inputTokens: report.inputTokens,
          outputTokens: report.outputTokens,
          cachedTokens: report.cachedTokens,
          costUsd: report.costUsd,
          dailyLimit: report.dailyLimit,
          usagePercentage: report.usagePercentage,
          remainingTokens: report.remainingTokens,
          gauge: report.gauge,
          claudeLimitDetected: report.claudeLimit.hasLimit,
          claudeLimitDetails: report.claudeLimit.rawMessage,
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    } catch (err) {
      return {
        success: false,
        error: {
          code: 'CONTEXT_BUDGET_ERROR',
          message: String(err),
          category: 'recoverable',
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    }
  }

  public async verify(params: ContextBudgetInput, result: ToolResult<ContextBudgetOutput>): Promise<VerificationResult> {
    return {
      verified: result.success,
      status: result.success ? 'CONFIRMED' : 'FAILED',
      evidence: result.data ? `Tokens: ${result.data.sessionTotalTokens} ($${result.data.costUsd} USD)` : 'Failed to query budget',
    };
  }
}
