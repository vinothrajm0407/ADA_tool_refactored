import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export default function ScreenshotModal({ src, title, onClose }) {
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!src) return;
    const prev = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [src]);

  if (!src) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-5"
      role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="absolute inset-0 bg-slate-900/60 animate-[fade-in_.2s_ease-out]" />
      <div className="relative bg-white rounded-xl shadow-pop max-w-[90vw] max-h-[90vh] flex flex-col overflow-hidden animate-[pop_.2s_ease-out]"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 h-11 border-0 border-b border-solid border-gray-100 flex-shrink-0">
          <h3 className="m-0 text-sm font-semibold text-ink">{title}</h3>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-body hover:bg-gray-100 hover:text-ink transition-colors">
            <X size={16} />
          </button>
        </div>
        <div role="region" aria-label={`${title}, scrollable`} tabIndex={0}
          className="flex-1 overflow-auto px-4 pb-4 pt-3 flex justify-center items-start min-h-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal">
          <img src={src} alt={title} className="w-full h-auto max-w-full block rounded-lg object-contain" />
        </div>
      </div>
    </div>
  );
}
