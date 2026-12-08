import { describe, it, expect } from 'vitest';
import { WCAG_CRITERIA, getWcagCriterion, AXE_RULE_TO_CRITERIA } from './wcag';

describe('WCAG data', () => {
  it('has every WCAG 2.2 criterion once, in order', () => {
    const ids = WCAG_CRITERIA.map(c => c.id);
    expect(ids.length).toBe(86);
    expect(new Set(ids).size).toBe(86);
    expect(ids.slice(0, 3)).toEqual(['1.1.1', '1.2.1', '1.2.2']);
    expect(getWcagCriterion('2.5.8').title).toMatch(/Target Size/);
    expect(AXE_RULE_TO_CRITERIA['image-alt']).toContain('1.1.1');
  });
});
