/**
 * Exact descriptive statistics for paired with/without-EVA measurements.
 * Every function here is plain arithmetic on measured values: no sampling, no estimation of inputs.
 */

/** Two-sided 95% Student-t critical values t(0.975, df). Source: standard t-table. */
const T_975: Record<number, number> = {
  1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
  11: 2.201, 12: 2.179, 13: 2.16, 14: 2.145, 15: 2.131, 16: 2.12, 17: 2.11, 18: 2.101, 19: 2.093, 20: 2.086,
  21: 2.08, 22: 2.074, 23: 2.069, 24: 2.064, 25: 2.06, 26: 2.056, 27: 2.052, 28: 2.048, 29: 2.045, 30: 2.042,
  40: 2.021, 60: 2.0, 120: 1.98,
};

/** t(0.975, df). Between table rows the next lower df is used, which gives a slightly wider (conservative) interval. */
export function tCritical95(df: number): number {
  if (!Number.isInteger(df) || df < 1) throw new Error(`df must be a positive integer, got ${df}`);
  if (df > 120) return 1.96;
  const rows = Object.keys(T_975).map(Number).filter((k) => k <= df);
  return T_975[Math.max(...rows)]!;
}

export function mean(xs: number[]): number {
  if (xs.length === 0) throw new Error('mean of empty sample');
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

/** Sample standard deviation (n − 1 denominator). Undefined for n < 2. */
export function sampleSd(xs: number[]): number | undefined {
  if (xs.length < 2) return undefined;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

export interface Interval {
  n: number;
  mean: number;
  sd?: number;
  /** Standard error of the mean: sd / √n. */
  se?: number;
  tCrit?: number;
  /** 95% confidence interval for the mean: mean ± t(0.975, n−1) · se. Absent when n < 2. */
  ci95?: [number, number];
  /** True when the 95% interval excludes 0 (paired difference is statistically significant at α = 0.05). */
  significant?: boolean;
}

/** Mean with a two-sided 95% Student-t confidence interval. */
export function meanCi95(xs: number[]): Interval {
  const m = mean(xs);
  const sd = sampleSd(xs);
  if (sd === undefined) return { n: xs.length, mean: m };
  const se = sd / Math.sqrt(xs.length);
  const tCrit = tCritical95(xs.length - 1);
  const ci95: [number, number] = [m - tCrit * se, m + tCrit * se];
  return { n: xs.length, mean: m, sd, se, tCrit, ci95, significant: ci95[0] > 0 || ci95[1] < 0 };
}

export interface PairedComparison {
  n: number;
  meanWithout: number;
  meanWith: number;
  /** d_r = without_r − with_r (positive = EVA used less). */
  difference: Interval;
  /** p_r = 1 − with_r / without_r, per pair, as a percentage. */
  relativeSavingsPct: Interval;
  /** 1 − Σwith / Σwithout, as a percentage (aggregate, pair-weighted by size). */
  ratioOfSumsSavingsPct: number;
}

/** Paired comparison of the same metric measured without and with EVA, pair r = run r of the same task. */
export function pairedComparison(without: number[], withEva: number[]): PairedComparison {
  if (without.length !== withEva.length) throw new Error('paired samples must have equal length');
  if (without.length === 0) throw new Error('no pairs');
  if (without.some((x) => x <= 0)) throw new Error('baseline values must be positive to compute relative savings');
  const diffs = without.map((w, i) => w - withEva[i]!);
  const rel = without.map((w, i) => (1 - withEva[i]! / w) * 100);
  const sumWithout = without.reduce((s, x) => s + x, 0);
  const sumWith = withEva.reduce((s, x) => s + x, 0);
  return {
    n: without.length,
    meanWithout: mean(without),
    meanWith: mean(withEva),
    difference: meanCi95(diffs),
    relativeSavingsPct: meanCi95(rel),
    ratioOfSumsSavingsPct: (1 - sumWith / sumWithout) * 100,
  };
}
