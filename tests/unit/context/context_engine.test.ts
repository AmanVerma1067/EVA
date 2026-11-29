import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import { ASTSymbolParser } from '../../../core/context/ASTSymbolParser.js';
import { TokenBudgetRadar } from '../../../core/context/TokenBudgetRadar.js';
import { ContextPruner } from '../../../core/context/ContextPruner.js';
import { ContextAnalyzeTool, ContextBudgetTool } from '../../../tools/developer/ContextTools.js';
import { ExecutionContext } from '../../../core/tools/ToolContract.js';

describe('Phase 18: Aware Context & Token Engine', () => {
  describe('ASTSymbolParser & Semantic Graph Slicing', () => {
    const parser = new ASTSymbolParser();

    const sampleCode = `
import { z } from 'zod';
import * as path from 'node:path';

export interface UserConfig {
  id: string;
  name: string;
  active: boolean;
}

export type UserRole = 'admin' | 'developer' | 'viewer';

export class UserService {
  private config: UserConfig;

  constructor(cfg: UserConfig) {
    this.config = cfg;
  }

  public async fetchUser(id: string): Promise<UserConfig> {
    // Simulated fetch implementation
    return this.config;
  }

  public deleteUser(id: string): boolean {
    // 50 lines of database cleanup logic
    console.log('Deleting user', id);
    return true;
  }
}

export function calculateMetrics(input: number[]): number {
  return input.reduce((a, b) => a + b, 0);
}

export function unusedHelper(text: string): string {
  // Complex unnecessary formatting logic
  return text.trim().toLowerCase();
}
`;

    it('should accurately parse symbols, types, and functions from TypeScript AST', () => {
      const parsed = parser.parseSource(sampleCode, 'user_service.ts');

      expect(parsed.symbols.length).toBeGreaterThan(4);
      expect(parsed.exports).toContain('UserConfig');
      expect(parsed.exports).toContain('UserService');
      expect(parsed.exports).toContain('calculateMetrics');

      const userConfig = parsed.symbols.find((s) => s.name === 'UserConfig');
      expect(userConfig).toBeDefined();
      expect(userConfig?.kind).toBe('interface');

      const fetchUser = parsed.symbols.find((s) => s.name === 'UserService.fetchUser');
      expect(fetchUser).toBeDefined();
      expect(fetchUser?.isAsync).toBe(true);
      expect(fetchUser?.parameters?.[0].name).toBe('id');
    });

    it('should generate a high-signal context slice targeting a specific symbol with an exact character reduction', () => {
      const slice = parser.createContextSlice({
        code: sampleCode,
        fileName: 'user_service.ts',
        targetSymbol: 'calculateMetrics',
      });

      expect(slice.targetSymbol).toBe('calculateMetrics');
      expect(slice.slicedCode).toContain('function calculateMetrics');
      expect(slice.slicedCode).toContain('[PRUNED]');
      expect(slice.originalChars).toBe(sampleCode.length);
      expect(slice.slicedChars).toBe(slice.slicedCode.length);
      expect(slice.slicedLines).toBe(slice.slicedCode.split('\n').length);
      expect(slice.charReductionPct).toBe(Math.round(((slice.originalChars - slice.slicedChars) / slice.originalChars) * 1000) / 10);
      expect(slice.charReductionPct).toBeGreaterThan(20);
    });

    it('should generate a full executive outline with a character reduction when no target symbol is provided', () => {
      const slice = parser.createContextSlice({
        code: sampleCode,
        fileName: 'user_service.ts',
      });

      expect(slice.charReductionPct).toBeGreaterThan(20);
      expect(slice.slicedCode).toContain('Semantic Outline');
      expect(slice.slicedCode).toContain('interface UserConfig');
    });
  });

  describe('TokenBudgetRadar & Quota Tracking', () => {
    let radar: TokenBudgetRadar;

    beforeEach(() => {
      radar = new TokenBudgetRadar({
        budget: { dailyTokenLimit: 100_000, dailyCostLimitUsd: 2.0 },
        persist: false,
      });
    });

    it('should sum reported usage and reported cost', () => {
      const rec = radar.recordRealUsage({
        model: 'claude-sonnet-5-5',
        inputTokens: 10_000,
        outputTokens: 2_000,
        costUsd: 0.04, // as reported by Claude Code
      });

      expect(rec.costUsd).toBe(0.04);
      expect(radar.getSessionCostUsd()).toBe(0.04);
      expect(radar.getSessionInputTokens()).toBe(10_000);
      expect(radar.getSessionOutputTokens()).toBe(2_000);
      expect(radar.getTotalTokens()).toBe(12_000);
    });

    it('should report usage percentage against the daily limit', () => {
      radar.recordRealUsage({ inputTokens: 85_000, outputTokens: 0, costUsd: 0 });
      expect(radar.getStatusReport().usagePercentage).toBe(85);
      expect(radar.getStatusReport().remainingTokens).toBe(15_000);
    });

    it('should parse Claude Code weekly limit messages and extract reset timing', () => {
      const msg = "You've hit your weekly limit · resets Sep 13 at 9:30pm";
      const limit = radar.parseClaudeLimitMessage(msg);

      expect(limit.hasLimit).toBe(true);
      expect(limit.resetDate).toContain('Sep 13 at 9:30pm');
    });

    it('should render a visual progress gauge for terminal output', () => {
      radar.recordRealUsage({ inputTokens: 50_000, outputTokens: 0, costUsd: 0 });
      const gauge = radar.renderGauge(10);

      expect(gauge).toContain('[');
      expect(gauge).toContain(']');
      expect(gauge).toContain('50%');
    });
  });

  describe('ContextPruner & Diff-Only Slices', () => {
    const pruner = new ContextPruner();

    it('should strip license comments and redundant blank lines', () => {
      const codeWithLicense = `/*
 * Copyright (c) 2026 Acme Corp
 * MIT License
 */


function hello() {
  return 'world';
}


`;
      const cleaned = pruner.compactCode(codeWithLicense);
      expect(cleaned).not.toContain('Copyright');
      expect(cleaned).toContain('function hello()');
    });

    it('should construct a minimal diff-only context slice from unified git diffs', () => {
      const sampleDiff = `diff --git a/core/index.ts b/core/index.ts
index 123..456 100644
--- a/core/index.ts
+++ b/core/index.ts
@@ -10,3 +10,4 @@
 import * as os from 'node:os';
+import { TokenBudgetRadar } from './TokenBudgetRadar';
 
 export function start() {
`;
      const original = 'x'.repeat(2000);
      const diffSlice = pruner.createDiffSlice(sampleDiff, original);

      expect(diffSlice.modifiedFiles).toContain('core/index.ts');
      expect(diffSlice.diffChars).toBe(diffSlice.diffContext.length);
      expect(diffSlice.originalChars).toBe(2000);
      expect(diffSlice.charReductionPct).toBe(Math.round(((2000 - diffSlice.diffChars) / 2000) * 1000) / 10);
      expect(diffSlice.diffContext).toContain('TokenBudgetRadar');
    });

    it('reports no savings when no original is supplied (no invented baseline)', () => {
      const diffSlice = pruner.createDiffSlice('diff --git a/a.ts b/a.ts\n@@ -1 +1 @@\n-a\n+b\n');
      expect(diffSlice.diffChars).toBeGreaterThan(0);
      expect(diffSlice.originalChars).toBeUndefined();
      expect(diffSlice.charReductionPct).toBeUndefined();
    });
  });

  describe('Registered Context Tools Integration', () => {
    const mockCtx: ExecutionContext = {
      workspaceRoot: process.cwd(),
      taskId: 'task-test',
      sessionId: 'sess-test',
      deviceId: 'dev-test',
    };

    it('should execute context.analyze on package.json', async () => {
      const tool = new ContextAnalyzeTool();
      const res = await tool.execute({ path: 'package.json' }, mockCtx);

      expect(res.success).toBe(true);
      expect(res.data?.originalChars).toBe(fs.readFileSync('package.json', 'utf-8').length);
      expect(res.data?.slicedChars).toBe(res.data?.contextSlice.length);
      expect(res.data?.charReductionPct).toBeGreaterThanOrEqual(0);
    });

    it('should execute context.budget tool and return usage gauge', async () => {
      const tool = new ContextBudgetTool();
      const res = await tool.execute({ action: 'status' });

      expect(res.success).toBe(true);
      expect(res.data?.dailyLimit).toBeGreaterThan(0);
      expect(res.data?.gauge).toBeDefined();
    });
  });
});
