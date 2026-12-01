import { describe, it, expect } from 'vitest';
import { tokenExpiry } from './tokenExpiry';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const inDays = d => new Date(NOW + d * 86400000).toISOString();

describe('tokenExpiry', () => {
  it('warns within 14 days, flags expired, stays quiet otherwise', () => {
    expect(tokenExpiry(null, NOW)).toBeNull();
    expect(tokenExpiry(inDays(60), NOW).level).toBe('ok');
    expect(tokenExpiry(inDays(10), NOW)).toMatchObject({ level: 'soon', days: 10 });
    expect(tokenExpiry(inDays(1), NOW).text).toMatch(/in 1 day /);
    expect(tokenExpiry(inDays(-2), NOW).level).toBe('expired');
  });
});
