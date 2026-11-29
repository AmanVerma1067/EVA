import { describe, it, expect } from 'vitest';
import { mean, sampleSd, meanCi95, pairedComparison, tCritical95 } from '../../../core/evaluation/Stats.js';

describe('Stats: exact arithmetic checked against hand calculation', () => {
  it('mean and sample SD (n−1)', () => {
    // xs = 2,4,4,4,5,5,7,9 → mean 5, Σ(x−5)² = 32, sample var = 32/7
    const xs = [2, 4, 4, 4, 5, 5, 7, 9];
    expect(mean(xs)).toBe(5);
    expect(sampleSd(xs)).toBeCloseTo(Math.sqrt(32 / 7), 12);
    expect(sampleSd([3])).toBeUndefined();
  });

  it('t critical values from the standard table, conservative between rows', () => {
    expect(tCritical95(1)).toBe(12.706);
    expect(tCritical95(4)).toBe(2.776);
    expect(tCritical95(30)).toBe(2.042);
    expect(tCritical95(35)).toBe(2.042); // uses df=30 row → wider interval
    expect(tCritical95(500)).toBe(1.96);
    expect(() => tCritical95(0)).toThrow();
  });

  it('95% CI = mean ± t(0.975,n−1)·sd/√n', () => {
    // xs = 10,12,14 → mean 12, sd 2, se 2/√3, t(2)=4.303
    const r = meanCi95([10, 12, 14]);
    const half = 4.303 * (2 / Math.sqrt(3));
    expect(r.mean).toBe(12);
    expect(r.sd).toBeCloseTo(2, 12);
    expect(r.ci95![0]).toBeCloseTo(12 - half, 9);
    expect(r.ci95![1]).toBeCloseTo(12 + half, 9);
    expect(r.significant).toBe(true);
    expect(meanCi95([5]).ci95).toBeUndefined();
  });

  it('paired comparison: differences, per-pair relative savings, ratio of sums', () => {
    const without = [1000, 1200, 800];
    const withEva = [600, 600, 600];
    const c = pairedComparison(without, withEva);
    // d = 400, 600, 200 → mean 400, sd 200
    expect(c.difference.mean).toBe(400);
    expect(c.difference.sd).toBeCloseTo(200, 12);
    // p = 40%, 50%, 25% → mean 38.333…%
    expect(c.relativeSavingsPct.mean).toBeCloseTo((40 + 50 + 25) / 3, 9);
    // 1 − 1800/3000 = 40%
    expect(c.ratioOfSumsSavingsPct).toBeCloseTo(40, 12);
  });

  it('a difference whose interval spans 0 is not significant', () => {
    const c = pairedComparison([100, 100, 100], [90, 110, 100]);
    expect(c.difference.mean).toBe(0);
    expect(c.difference.significant).toBe(false);
  });

  it('rejects unequal or non-positive baselines', () => {
    expect(() => pairedComparison([1, 2], [1])).toThrow();
    expect(() => pairedComparison([0], [1])).toThrow();
  });
});
