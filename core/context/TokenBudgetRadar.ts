/**
 * EVA Token Budget Radar & Provider Limit Tracking Engine
 * Conforms to Section 4 of EVA Master Architecture Spec (Phase 18)
 * Tracks token utilization as REPORTED by the model/tool (no estimates), Claude Code rate limit radar,
 * and renders CLI visual progress gauges.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { EvaHomeManager } from '../distribution/EvaHomeManager.js';

export interface TokenUsageRecord {
  timestamp: string;
  taskId?: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costUsd: number;
  cacheWriteTokens?: number;
  durationMs?: number;
}

export interface BudgetConfig {
  dailyTokenLimit: number;
  weeklyTokenLimit: number;
  dailyCostLimitUsd: number;
  warningThresholdPercentage: number;
}

export const DEFAULT_BUDGET: BudgetConfig = {
  dailyTokenLimit: 500_000,
  weeklyTokenLimit: 2_500_000,
  dailyCostLimitUsd: 10.0,
  warningThresholdPercentage: 80,
};

export interface ClaudeLimitStatus {
  hasLimit: boolean;
  rawMessage?: string;
  resetDate?: string;
  resetHoursRemaining?: number;
}

export class TokenBudgetRadar {
  private homeManager: EvaHomeManager;
  private budgetConfig: BudgetConfig;
  private persist: boolean;
  private sessionInputTokens = 0;
  private sessionOutputTokens = 0;
  private sessionCachedTokens = 0;
  private sessionCostUsd = 0;
  private records: TokenUsageRecord[] = [];
  private lastClaudeLimit: ClaudeLimitStatus = { hasLimit: false };

  constructor(options?: { homeManager?: EvaHomeManager; budget?: Partial<BudgetConfig>; persist?: boolean }) {
    this.homeManager = options?.homeManager ?? new EvaHomeManager();
    this.budgetConfig = { ...DEFAULT_BUDGET, ...options?.budget };
    this.persist = options?.persist ?? true;
    if (this.persist) {
      this.loadState();
    }
  }

  public resetSession(): void {
    this.sessionInputTokens = 0;
    this.sessionOutputTokens = 0;
    this.sessionCachedTokens = 0;
    this.sessionCostUsd = 0;
    this.records = [];
    this.lastClaudeLimit = { hasLimit: false };
    if (this.persist) {
      this.saveState();
    }
  }

  /**
   * Records a usage event exactly as reported by the model/tool (Claude Code usage + total_cost_usd,
   * Ollama prompt_eval_count/eval_count with cost 0). Cache read/write tokens count toward the session total.
   */
  public recordRealUsage(params: {
    model?: string;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    costUsd: number;
    durationMs?: number;
    taskId?: string;
  }): TokenUsageRecord {
    const model = params.model ?? 'unknown';
    const read = params.cacheReadTokens ?? 0;
    const write = params.cacheWriteTokens ?? 0;
    const costUsd = params.costUsd;
    this.sessionInputTokens += params.inputTokens;
    this.sessionOutputTokens += params.outputTokens;
    this.sessionCachedTokens += read + write;
    this.sessionCostUsd += costUsd;
    const record: TokenUsageRecord = {
      timestamp: new Date().toISOString(),
      taskId: params.taskId,
      model,
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      cachedTokens: read,
      cacheWriteTokens: write,
      costUsd: Math.round(costUsd * 10000) / 10000,
      durationMs: params.durationMs,
    };
    this.records.push(record);
    this.saveState();
    return record;
  }

  public getRecords(): TokenUsageRecord[] {
    return [...this.records];
  }

  public getTotalTokens(): number {
    return this.sessionInputTokens + this.sessionOutputTokens + this.sessionCachedTokens;
  }

  public getSessionInputTokens(): number {
    return this.sessionInputTokens;
  }

  public getSessionOutputTokens(): number {
    return this.sessionOutputTokens;
  }

  public getSessionCachedTokens(): number {
    return this.sessionCachedTokens;
  }

  public getSessionCostUsd(): number {
    return Math.round(this.sessionCostUsd * 10000) / 10000;
  }

  public getBudgetConfig(): BudgetConfig {
    return { ...this.budgetConfig };
  }

  public setBudgetConfig(config: Partial<BudgetConfig>): void {
    this.budgetConfig = { ...this.budgetConfig, ...config };
    this.saveState();
  }

  /**
   * Inspects Claude Code CLI execution output for weekly and rate limits
   */
  public parseClaudeLimitMessage(text: string): ClaudeLimitStatus {
    const lower = text.toLowerCase();
    const limitRegex = /(?:hit your weekly limit|weekly limit reached|rate limit exceeded|resets\s+([A-Za-z]{3}\s+\d+\s+at\s+[\d:]+(?:am|pm)?))/i;
    const match = text.match(limitRegex);

    if (match || lower.includes('weekly limit') || lower.includes('usage limit')) {
      const resetDateMatch = text.match(/resets\s+([A-Za-z]{3}\s+\d+\s+at\s+[\d:]+(?:am|pm)?)/i);
      const resetDate = resetDateMatch ? resetDateMatch[1] : undefined;

      this.lastClaudeLimit = {
        hasLimit: true,
        rawMessage: text.slice(0, 200),
        resetDate,
        resetHoursRemaining: resetDate ? 24 : undefined,
      };
      return this.lastClaudeLimit;
    }

    this.lastClaudeLimit = { hasLimit: false };
    return this.lastClaudeLimit;
  }

  public getLastClaudeLimit(): ClaudeLimitStatus {
    return this.lastClaudeLimit;
  }

  /**
   * Renders an ASCII visual progress gauge for the CLI
   */
  public renderGauge(width = 25): string {
    const total = this.getTotalTokens();
    const limit = this.budgetConfig.dailyTokenLimit;
    const ratio = Math.min(1.0, total / limit);
    const filled = Math.round(ratio * width);
    const empty = Math.max(0, width - filled);

    const bar = '█'.repeat(filled) + '░'.repeat(empty);
    const pct = Math.round(ratio * 100);

    return `[${bar}] ${pct}% (${total.toLocaleString()} / ${limit.toLocaleString()} tokens | $${this.getSessionCostUsd().toFixed(4)} reported)`;
  }

  /**
   * Generates a comprehensive summary report
   */
  public getStatusReport(): {
    sessionTotalTokens: number;
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    costUsd: number;
    dailyLimit: number;
    usagePercentage: number;
    remainingTokens: number;
    gauge: string;
    claudeLimit: ClaudeLimitStatus;
  } {
    const total = this.getTotalTokens();
    const dailyLimit = this.budgetConfig.dailyTokenLimit;
    const usagePercentage = Math.round((total / dailyLimit) * 1000) / 10;
    const remainingTokens = Math.max(0, dailyLimit - total);

    return {
      sessionTotalTokens: total,
      inputTokens: this.sessionInputTokens,
      outputTokens: this.sessionOutputTokens,
      cachedTokens: this.sessionCachedTokens,
      costUsd: this.getSessionCostUsd(),
      dailyLimit,
      usagePercentage,
      remainingTokens,
      gauge: this.renderGauge(20),
      claudeLimit: this.lastClaudeLimit,
    };
  }

  private getStateFilePath(): string {
    const stateDir = this.homeManager.getDirectoryPath('state');
    if (!fs.existsSync(stateDir)) {
      try {
        fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      } catch {}
    }
    return path.join(stateDir, 'token_radar_state.json');
  }

  private loadState(): void {
    try {
      const p = this.getStateFilePath();
      if (!fs.existsSync(p)) return;
      const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
      if (parsed.budgetConfig) this.budgetConfig = { ...this.budgetConfig, ...parsed.budgetConfig };
      // Older state files (no schema 2) hold estimate-based totals: keep only the budget config from them.
      if (parsed.schema === 2) this.restoreUsage(parsed);
    } catch {}
  }

  private restoreUsage(parsed: Record<string, any>): void {
    this.sessionInputTokens = parsed.sessionInputTokens ?? 0;
    this.sessionOutputTokens = parsed.sessionOutputTokens ?? 0;
    this.sessionCachedTokens = parsed.sessionCachedTokens ?? 0;
    this.sessionCostUsd = parsed.sessionCostUsd ?? 0;
    if (Array.isArray(parsed.records)) this.records = parsed.records.slice(-100);
  }

  private saveState(): void {
    if (!this.persist) return;
    try {
      const p = this.getStateFilePath();
      const payload = {
        schema: 2, // 2 = reported usage only (no estimates)
        sessionInputTokens: this.sessionInputTokens,
        sessionOutputTokens: this.sessionOutputTokens,
        sessionCachedTokens: this.sessionCachedTokens,
        sessionCostUsd: this.sessionCostUsd,
        budgetConfig: this.budgetConfig,
        records: this.records.slice(-100),
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(p, JSON.stringify(payload, null, 2), { mode: 0o600 });
    } catch {}
  }
}
