import { describe, it, expect } from 'vitest';
import { getRuleTitle, getRuleWho } from './axeFixGuidance';

describe('plain-language rule names', () => {
  it('known rules get an everyday title and who it blocks', () => {
    expect(getRuleTitle('button-name', 'Buttons must have discernible text')).toBe('Button has no name');
    expect(getRuleWho('button-name')).toMatch(/Blind users/);
    expect(getRuleTitle('COLOR-CONTRAST')).toBe('Text is hard to read');
  });

  it('unknown rules fall back to axe help text, then the prettified id', () => {
    expect(getRuleTitle('brand-new-rule', 'Axe says this')).toBe('Axe says this');
    expect(getRuleTitle('brand-new-rule')).toBe('Brand new rule');
    expect(getRuleTitle('')).toBe('Accessibility issue');
    expect(getRuleWho('brand-new-rule')).toBeNull();
  });
});
