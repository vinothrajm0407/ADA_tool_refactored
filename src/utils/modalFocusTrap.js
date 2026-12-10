// One document-level Tab handler keeps keyboard focus inside whichever
// aria-modal dialog is open (the last one in the DOM, i.e. the topmost).
// Every dialog in the app already handles Escape and initial focus itself;
// this covers the part none of them did — Tab walking off into the page behind.
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function trapModalFocus(e) {
  if (e.key !== 'Tab') return;
  const dialogs = document.querySelectorAll('[aria-modal="true"]');
  const dialog = dialogs[dialogs.length - 1];
  if (!dialog) return;
  const items = [...dialog.querySelectorAll(FOCUSABLE)].filter(el => el.getClientRects().length > 0);
  const active = document.activeElement;
  if (items.length === 0) { e.preventDefault(); return; }
  const first = items[0];
  const last = items[items.length - 1];
  if (!dialog.contains(active) || active === dialog) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}

export function installModalFocusTrap() {
  document.addEventListener('keydown', trapModalFocus);
}
