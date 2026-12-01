import { describe, it, expect } from 'vitest';
import { setupSteps } from './SetupChecklist';

describe('setupSteps', () => {
  it('a developer gets three steps, each done from real data', () => {
    const steps = setupSteps({ links: 1, fixes: 0, approver: false, teammates: 0 }, 4);
    expect(steps.map(s => s.done)).toEqual([true, true, false]);
    expect(steps[2].page).toBe('scan-history');
  });

  it('an Approver also adds their team, and is told the repo token is needed to approve', () => {
    const steps = setupSteps({ links: 0, fixes: 0, approver: true, teammates: 2 }, 0);
    expect(steps).toHaveLength(4);
    expect(steps[3]).toMatchObject({ done: true, page: 'settings', hash: 'team' });
    expect(steps[1].text).toMatch(/approve/);
  });
});
