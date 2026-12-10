import { useEffect, useState } from 'react';

const KEY = 'ada-tool-theme';
const EVENT = 'ada:theme';

export const isDark = () => document.documentElement.classList.contains('dark');

function apply(dark) {
  const el = document.documentElement;
  el.classList.toggle('dark', dark);
  el.setAttribute('data-theme', dark ? 'dark' : 'light');
  try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(EVENT));
}

/** Flip light/dark. With a click event, reveals the new theme in a circle from the button. */
export function toggleTheme(e) {
  const dark = !isDark();
  const el = document.documentElement;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce || !e) { apply(dark); return dark; }
  const r = e.currentTarget.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  el.style.setProperty('--tx', `${x}px`);
  el.style.setProperty('--ty', `${y}px`);
  el.style.setProperty('--tr', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
  el.dataset.themeAnim = dark ? 'sunset' : 'sunrise';
  document.startViewTransition(() => apply(dark)).finished.finally(() => delete el.dataset.themeAnim);
  return dark;
}

/** React hook: current theme plus a toggle that accepts the click event. */
export function useTheme() {
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    const sync = () => setDark(isDark());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return { dark, toggle: toggleTheme };
}
