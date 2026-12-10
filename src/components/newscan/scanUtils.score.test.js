import { describe, it, expect } from 'vitest';
import { nsComputeScore } from './scanUtils';

// Same cases as tests/unit/test_scoring.py, so the two copies of the formula stay in step.
const v = (impact, n) => ({ impact, nodes: Array(n).fill({}) });

describe('nsComputeScore (weighted rules)', () => {
  it('matches the backend formula', () => {
    expect(nsComputeScore([])).toBe(100);
    expect(nsComputeScore([v('serious', 1)])).toBe(94);
    expect(nsComputeScore([v('serious', 3)])).toBe(93);
    expect(nsComputeScore([v('serious', 17)])).toBe(88);
    expect(nsComputeScore([v('critical', 1), v('serious', 17), v('serious', 1), v('serious', 1), v('moderate', 1)])).toBe(63);
    expect(nsComputeScore(Array(8).fill(v('critical', 5)))).toBe(0);
  });
});
