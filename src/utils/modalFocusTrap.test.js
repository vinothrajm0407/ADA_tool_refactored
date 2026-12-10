import { describe, it, expect, beforeEach, vi } from 'vitest';
import { trapModalFocus } from './modalFocusTrap';

// jsdom has no layout; treat every element as visible.
Element.prototype.getClientRects = () => [{}];

function tab(shiftKey = false) {
  const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, cancelable: true });
  trapModalFocus(e);
  return e.defaultPrevented;
}

describe('trapModalFocus', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="behind">behind</button>
      <div role="dialog" aria-modal="true" tabindex="-1" id="dlg">
        <button id="a">a</button><button disabled>x</button><input id="b" />
      </div>`;
  });

  it('wraps forward from the last item to the first', () => {
    document.getElementById('b').focus();
    expect(tab()).toBe(true);
    expect(document.activeElement.id).toBe('a');
  });

  it('wraps backward from the first item to the last', () => {
    document.getElementById('a').focus();
    expect(tab(true)).toBe(true);
    expect(document.activeElement.id).toBe('b');
  });

  it('pulls focus back in from the page behind, and from the dialog container itself', () => {
    document.getElementById('behind').focus();
    tab();
    expect(document.activeElement.id).toBe('a');
    document.getElementById('dlg').focus();
    tab(true);
    expect(document.activeElement.id).toBe('b');
  });

  it('leaves Tab alone between inner items and when no modal is open', () => {
    document.getElementById('a').focus();
    expect(tab()).toBe(false);
    document.getElementById('dlg').remove();
    expect(tab()).toBe(false);
  });
});
