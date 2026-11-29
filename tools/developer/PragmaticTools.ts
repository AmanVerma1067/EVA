/**
 * EVA "Ponytail" Pragmatic AI Developer Tools (Phase 19)
 * Provides pragmatic.yagni_eval and code.review tools
 */

import { z } from 'zod';
import * as path from 'node:path';
import { ToolContract, RiskLevel, ToolResult, VerificationResult, ExecutionContext } from '../../core/tools/ToolContract.js';
import { YagniDecisionLadder } from '../../core/pragmatic/YagniDecisionLadder.js';
import { CodeReviewAuditor, CodeReviewResult } from '../../core/pragmatic/CodeReviewAuditor.js';
import { findDeadCode } from '../../core/pragmatic/DeadCodeFinder.js';
import { findDuplicates } from '../../core/pragmatic/DuplicateFinder.js';
import { runQualityGate } from '../../core/pragmatic/QualityGate.js';

// ==========================================
// 1. pragmatic.yagni_eval
// ==========================================
export const PragmaticYagniInputSchema = z.object({
  taskDescription: z.string().min(1),
  proposedDependency: z.string().optional(),
  codeSnippet: z.string().optional(),
  estimatedLinesOfCode: z.number().optional(),
});
export type PragmaticYagniInput = z.infer<typeof PragmaticYagniInputSchema>;

export const PragmaticYagniOutputSchema = z.object({
  decision: z.string(),
  step: z.number(),
  stepName: z.string(),
  mode: z.string(),
  approved: z.boolean(),
  rationale: z.string(),
  suggestedApproach: z.string(),
  /** Guideline cap on lines of new code (a rule, not a measurement). */
  locBudget: z.number(),
  matches: z.array(z.object({ name: z.string(), file: z.string(), line: z.number(), sharedTerms: z.number() })).optional(),
  warnings: z.array(z.string()),
  remediation: z.string().optional(),
});
export type PragmaticYagniOutput = z.infer<typeof PragmaticYagniOutputSchema>;

export class PragmaticYagniTool implements ToolContract<PragmaticYagniInput, PragmaticYagniOutput> {
  public readonly name = 'pragmatic.yagni_eval';
  public readonly version = '1.0.0';
  public readonly description = 'Evaluates a proposed feature, task, or dependency against the 7-step Ponytail YAGNI decision ladder';
  public readonly riskLevel: RiskLevel = 'READ';
  public readonly timeoutMs = 10000;
  public readonly inputSchema = PragmaticYagniInputSchema;
  public readonly outputSchema = PragmaticYagniOutputSchema;

  private ladder: YagniDecisionLadder;

  constructor(options?: { ladder?: YagniDecisionLadder }) {
    this.ladder = options?.ladder ?? new YagniDecisionLadder();
  }

  public async execute(params: PragmaticYagniInput, ctx: ExecutionContext): Promise<ToolResult<PragmaticYagniOutput>> {
    const startTime = Date.now();
    try {
      const evaluation = this.ladder.evaluate({
        taskDescription: params.taskDescription,
        proposedDependency: params.proposedDependency,
        codeSnippet: params.codeSnippet,
        workspaceRoot: ctx.workspaceRoot,
        estimatedLinesOfCode: params.estimatedLinesOfCode,
      });

      return {
        success: true,
        data: evaluation,
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: {
          code: 'YAGNI_EVAL_ERROR',
          message: err instanceof Error ? err.message : String(err),
          category: 'recoverable',
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    }
  }

  public async verify(params: PragmaticYagniInput, result: ToolResult<PragmaticYagniOutput>): Promise<VerificationResult> {
    if (!result.success || !result.data) {
      return { verified: false, status: 'FAILED', evidence: 'YAGNI evaluation failed to produce valid result' };
    }
    return { verified: true, status: 'CONFIRMED', evidence: `YAGNI evaluated: Decision=${result.data.decision} Step=${result.data.stepName}` };
  }
}

// ==========================================
// 2. code.review
// ==========================================
export const CodeReviewInputSchema = z.object({
  path: z.string().optional(),
  code: z.string().optional(),
  diff: z.string().optional(),
});
export type CodeReviewInput = z.infer<typeof CodeReviewInputSchema>;

export const CodeReviewOutputSchema = z.object({
  filePath: z.string().optional(),
  score: z.number(),
  verdict: z.enum(['PASS', 'WARN', 'FAIL']),
  violationsCount: z.number(),
  violations: z.array(
    z.object({
      rule: z.string(),
      severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']),
      line: z.number().optional(),
      message: z.string(),
      snippet: z.string().optional(),
      remediation: z.string(),
    })
  ),
  metrics: z.object({
    totalLines: z.number(),
    codeLines: z.number(),
    commentLines: z.number(),
    blankLines: z.number(),
    functionCount: z.number(),
    complexityScore: z.number(),
    avgComplexity: z.number(),
    complexFunctions: z.number(),
    longFunctions: z.number(),
    anyCount: z.number(),
    consoleLogCount: z.number(),
    unusedImportCount: z.number(),
    secretLeaksFound: z.number(),
    functions: z.array(z.object({ name: z.string(), line: z.number(), lines: z.number(), complexity: z.number(), maxNesting: z.number() })),
  }),
  deductions: z.array(z.object({ rule: z.string(), count: z.number(), points: z.number(), reason: z.string() })),
  summary: z.string(),
});
export type CodeReviewOutput = z.infer<typeof CodeReviewOutputSchema>;

export class CodeReviewTool implements ToolContract<CodeReviewInput, CodeReviewOutput> {
  public readonly name = 'code.review';
  public readonly version = '1.0.0';
  public readonly description = 'Performs automated static code review, quality scoring, secret leak detection, and anti-over-engineering audit';
  public readonly riskLevel: RiskLevel = 'READ';
  public readonly timeoutMs = 15000;
  public readonly inputSchema = CodeReviewInputSchema;
  public readonly outputSchema = CodeReviewOutputSchema;

  private auditor: CodeReviewAuditor;

  constructor(options?: { auditor?: CodeReviewAuditor }) {
    this.auditor = options?.auditor ?? new CodeReviewAuditor();
  }

  public async execute(params: CodeReviewInput, ctx: ExecutionContext): Promise<ToolResult<CodeReviewOutput>> {
    const startTime = Date.now();
    try {
      let result: CodeReviewResult;

      if (params.diff) {
        result = this.auditor.auditDiff(params.diff);
      } else if (params.code) {
        result = this.auditor.auditCode(params.code, params.path || 'snippet.ts');
      } else if (params.path) {
        const resolved = path.isAbsolute(params.path) ? params.path : path.resolve(ctx.workspaceRoot, params.path);
        result = await this.auditor.auditFile(resolved);
      } else {
        return {
          success: false,
          error: {
            code: 'INVALID_PARAMETERS',
            message: 'Either path, code, or diff must be provided for code.review',
            category: 'recoverable',
          },
          metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
        };
      }

      return {
        success: result.verdict !== 'FAIL' || result.score >= 0, // tool execution succeeded even if code failed audit
        data: result,
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: {
          code: 'CODE_REVIEW_ERROR',
          message: err instanceof Error ? err.message : String(err),
          category: 'recoverable',
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    }
  }

  public async verify(params: CodeReviewInput, result: ToolResult<CodeReviewOutput>): Promise<VerificationResult> {
    if (!result.success || !result.data) {
      return { verified: false, status: 'FAILED', evidence: 'Code review execution failed' };
    }
    return {
      verified: true,
      status: 'CONFIRMED',
      evidence: `Code review completed: Score=${result.data.score}/100 Verdict=${result.data.verdict} Violations=${result.data.violationsCount}`,
    };
  }
}

// ==========================================
// 3. code.dead_code (measured deletable LOC + duplicate lines)
// ==========================================
export const DeadCodeInputSchema = z.object({
  includeTests: z.boolean().optional(),
  includeDuplicates: z.boolean().optional(),
  maxFindings: z.number().int().positive().optional(),
});
export type DeadCodeInput = z.infer<typeof DeadCodeInputSchema>;

const KindStats = z.object({ count: z.number(), loc: z.number() });
export const DeadCodeOutputSchema = z.object({
  deletableLoc: z.number(),
  byKind: z.object({ import: KindStats, local: KindStats, parameter: KindStats, export: KindStats }),
  findings: z.array(z.object({ file: z.string(), line: z.number(), endLine: z.number(), kind: z.string(), name: z.string(), loc: z.number() })),
  totalFindings: z.number(),
  duplicatedLoc: z.number().optional(),
  duplicateBlocks: z.number().optional(),
  ms: z.number(),
});
export type DeadCodeOutput = z.infer<typeof DeadCodeOutputSchema>;

export class DeadCodeTool implements ToolContract<DeadCodeInput, DeadCodeOutput> {
  public readonly name = 'code.dead_code';
  public readonly version = '1.0.0';
  public readonly description = 'Measures deletable lines of code (unused imports, locals, parameters, never-imported exports) and duplicated lines in the workspace';
  public readonly riskLevel: RiskLevel = 'READ';
  public readonly timeoutMs = 120000;
  public readonly inputSchema = DeadCodeInputSchema;
  public readonly outputSchema = DeadCodeOutputSchema;

  public async execute(params: DeadCodeInput, ctx: ExecutionContext): Promise<ToolResult<DeadCodeOutput>> {
    const startTime = Date.now();
    try {
      const r = findDeadCode(ctx.workspaceRoot, { includeTests: params.includeTests });
      const dup = params.includeDuplicates ? findDuplicates(ctx.workspaceRoot, { includeTests: params.includeTests }) : undefined;
      return {
        success: true,
        data: {
          deletableLoc: r.deletableLoc,
          byKind: r.byKind,
          findings: r.findings.slice(0, params.maxFindings ?? 50),
          totalFindings: r.findings.length,
          duplicatedLoc: dup?.duplicatedLoc,
          duplicateBlocks: dup?.blocks.length,
          ms: r.ms,
        },
        metrics: { durationMs: Date.now() - startTime, timestamp: startTime },
      };
    } catch (err: unknown) {
      return { success: false, error: { code: 'DEAD_CODE_ERROR', message: err instanceof Error ? err.message : String(err), category: 'recoverable' }, metrics: { durationMs: Date.now() - startTime, timestamp: startTime } };
    }
  }

  public async verify(_params: DeadCodeInput, result: ToolResult<DeadCodeOutput>): Promise<VerificationResult> {
    if (!result.success || !result.data) return { verified: false, status: 'FAILED', evidence: 'Dead-code analysis failed' };
    return { verified: true, status: 'CONFIRMED', evidence: `Dead code: ${result.data.totalFindings} findings, ${result.data.deletableLoc} deletable LOC` };
  }
}

// ==========================================
// 4. quality.gate (typecheck, tests, review, secrets, dead code, duplicates)
// ==========================================
export const QualityGateInputSchema = z.object({
  runTests: z.boolean().optional(),
  files: z.array(z.string()).optional(),
});
export type QualityGateInput = z.infer<typeof QualityGateInputSchema>;

export const QualityGateOutputSchema = z.object({
  passed: z.boolean(),
  checks: z.array(z.object({ name: z.string(), passed: z.boolean(), blocking: z.boolean(), skipped: z.boolean().optional(), details: z.string(), ms: z.number() })),
  files: z.array(z.string()),
  totalMs: z.number(),
});
export type QualityGateOutput = z.infer<typeof QualityGateOutputSchema>;

export class QualityGateTool implements ToolContract<QualityGateInput, QualityGateOutput> {
  public readonly name = 'quality.gate';
  public readonly version = '1.0.0';
  public readonly description = 'Runs the SDLC quality gate on the workspace: typecheck, optional tests, code review of changed files, secret scan, dead code and duplicate summaries';
  public readonly riskLevel: RiskLevel = 'READ';
  public readonly timeoutMs = 600000;
  public readonly inputSchema = QualityGateInputSchema;
  public readonly outputSchema = QualityGateOutputSchema;

  public async execute(params: QualityGateInput, ctx: ExecutionContext): Promise<ToolResult<QualityGateOutput>> {
    const startTime = Date.now();
    try {
      const data = await runQualityGate(ctx.workspaceRoot, { runTests: params.runTests, files: params.files });
      return { success: true, data, metrics: { durationMs: Date.now() - startTime, timestamp: startTime } };
    } catch (err: unknown) {
      return { success: false, error: { code: 'QUALITY_GATE_ERROR', message: err instanceof Error ? err.message : String(err), category: 'recoverable' }, metrics: { durationMs: Date.now() - startTime, timestamp: startTime } };
    }
  }

  public async verify(_params: QualityGateInput, result: ToolResult<QualityGateOutput>): Promise<VerificationResult> {
    if (!result.success || !result.data) return { verified: false, status: 'FAILED', evidence: 'Quality gate failed to run' };
    const failed = result.data.checks.filter((c) => !c.passed && c.blocking).map((c) => c.name);
    return { verified: true, status: 'CONFIRMED', evidence: `Quality gate ${result.data.passed ? 'PASSED' : `FAILED (${failed.join(', ')})`} in ${result.data.totalMs}ms` };
  }
}
