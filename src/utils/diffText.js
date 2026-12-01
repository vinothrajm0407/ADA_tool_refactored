// Split before/after into [same-start, removed, added, same-end] so the UI can
// highlight only what the fix changed (fixes are one small edit, so trimming the
// common start and end is enough).
// ponytail: one changed region; use a real diff (e.g. jsdiff) if fixes start making scattered edits.
export function diffParts(before = '', after = '') {
  before = before || ''; after = after || '';
  let i = 0;
  while (i < before.length && i < after.length && before[i] === after[i]) i++;
  // snap to tag/word edges so "<track>" is shown whole, not "track><"
  while (i > 0 && !/[\s>"';:{}(),=]/.test(before[i - 1])) i--;
  let j = 0;
  while (j < before.length - i && j < after.length - i
    && before[before.length - 1 - j] === after[after.length - 1 - j]) j++;
  while (j > 0 && !/[\s<>"';{}(),=]/.test(before[before.length - j])) j--;
  return {
    same: before.slice(0, i),
    removed: before.slice(i, before.length - j),
    added: after.slice(i, after.length - j),
    end: before.slice(before.length - j),
  };
}
