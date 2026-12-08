import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, ArrowUpDown, CornerDownLeft } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NAV_SECTIONS } from './AppSidebar';

const ITEMS = NAV_SECTIONS.flatMap(s => s.items.map(i => ({ ...i, group: s.label || 'General' })));
export const openPalette = () => window.dispatchEvent(new Event('ada:open-palette'));

// "Jump to…" (Ctrl/⌘ K): type a page name, Enter to go.
export default function CommandPalette() {
  const { navigate, activePage } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const backTo = useRef(null);

  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? ITEMS.filter(i => i.label.toLowerCase().includes(t) || i.group.toLowerCase().includes(t)) : ITEMS;
  }, [q]);

  useEffect(() => {
    const onKey = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(o => !o); } };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('ada:open-palette', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('ada:open-palette', onOpen); };
  }, []);

  useEffect(() => {
    if (open) {
      backTo.current = document.activeElement;
      setQ(''); setSel(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      backTo.current?.focus?.();
    }
  }, [open]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => { listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  if (!open) return null;

  function go(item) {
    setOpen(false);
    if (item) navigate(item.id);
  }
  function onKeyDown(e) {
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(v => Math.min(v + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(v => Math.max(v - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(items[sel]); }
    else if (e.key === 'Tab') e.preventDefault(); // keep focus in the dialog; it has one control
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center pt-[12vh] px-4 bg-ink/40"
      style={{ backdropFilter: 'blur(2px)' }} onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div role="dialog" aria-modal="true" aria-label="Quick navigation" onKeyDown={onKeyDown}
        className="w-full max-w-md bg-white rounded-xl border border-gray-200 shadow-pop overflow-hidden" style={{ animation: 'pop .24s cubic-bezier(.22,1,.36,1) both' }}>
        <div className="flex items-center gap-2 px-3 h-10 border-b border-gray-100">
          <Search size={14} className="text-gray-500 flex-shrink-0" aria-hidden="true" />
          <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)} placeholder="Jump to a page…"
            aria-label="Search pages" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
            aria-activedescendant={items[sel] ? `palette-opt-${items[sel].id}` : undefined}
            className="flex-1 bg-transparent border-0 text-[12px] text-ink placeholder-gray-500 outline-none" />
          <kbd className="text-[11px] text-gray-500 border border-solid border-gray-200 rounded px-1 py-px">esc</kbd>
        </div>
        {items.length === 0 && <p role="status" className="px-3 py-6 text-center text-body m-0">No pages match “{q}”.</p>}
        <ul ref={listRef} id="palette-list" role="listbox" aria-label="Pages" className="max-h-[280px] overflow-y-auto p-1 m-0 list-none">
          {items.map((it, i) => {
            const Icon = it.icon, on = i === sel;
            return (
              <li key={it.id} id={`palette-opt-${it.id}`} role="option" aria-selected={on} data-active={on}
                onMouseMove={() => setSel(i)} onClick={() => go(it)}
                className={`w-full flex items-center gap-2 px-2 h-8 rounded-md text-[12px] cursor-pointer transition-colors ${on ? 'bg-teal/10 text-teal-800' : 'text-ink'}`}>
                <Icon size={14} className={on ? 'text-teal' : 'text-gray-500'} aria-hidden="true" />
                <span className="flex-1 truncate font-medium">{it.label}</span>
                <span className="text-[11px] text-gray-500">{it.id === activePage ? 'Current' : it.group}</span>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-3 px-3 h-7 border-t border-gray-100 bg-gray-50/70 text-[11px] text-gray-500">
          <span className="inline-flex items-center gap-1"><ArrowUpDown size={10} aria-hidden="true" /> navigate</span>
          <span className="inline-flex items-center gap-1"><CornerDownLeft size={10} aria-hidden="true" /> open</span>
        </div>
      </div>
    </div>
  );
}
