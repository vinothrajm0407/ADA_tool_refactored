import { useRef } from 'react';
import { Volume2, X, CheckCircle2 } from 'lucide-react';

// Re-scan proof for one Auto-Fix: before/after screenshots + what a screen
// reader announces (see backend/services/fix_proof.py).
function Side({ label, shot, announce }) {
  const dlg = useRef(null);
  const src = `data:image/jpeg;base64,${shot}`;
  return (
    <figure className="m-0 flex flex-col gap-1.5 min-w-0">
      <figcaption className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide ${label === 'Before' ? 'text-coral-700' : 'text-sage-700'}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${label === 'Before' ? 'bg-coral' : 'bg-sage'}`} aria-hidden="true" />{label}
      </figcaption>
      {shot ? (
        <>
          <button type="button" onClick={() => dlg.current?.showModal()} title="Click to enlarge"
            className="p-0 border-0 bg-transparent cursor-zoom-in rounded-lg focus-visible:ring-2 focus-visible:ring-teal/40">
            <img src={src} alt={`${label}: screenshot of the element (click to enlarge)`}
              className="w-full rounded-lg border border-solid border-gray-200/80 bg-white shadow-soft" />
          </button>
          {/* Native modal: Esc, focus trap and backdrop for free. Click anywhere closes it. */}
          <dialog ref={dlg} aria-label={`${label} screenshot`}
            onClick={() => dlg.current?.close()}
            onKeyDown={e => e.key === 'Escape' && e.stopPropagation()}
            className="p-0 border-0 bg-transparent max-w-[95vw] max-h-[95vh] backdrop:bg-black/80">
            <div className="relative">
              <span className="absolute top-2 left-2 text-xs font-semibold uppercase bg-white/90 text-ink px-2 py-0.5 rounded">{label}</span>
              <button type="button" aria-label="Close" autoFocus
                className="absolute top-2 right-2 bg-white/90 rounded-full p-1 border-0 cursor-pointer">
                <X size={16} />
              </button>
              <img src={src} alt={`${label}: screenshot of the element`}
                className="block w-[min(95vw,1400px)] h-auto max-h-[95vh] object-contain bg-white rounded-md" />
            </div>
          </dialog>
        </>
      ) : (
        <div className="text-[11px] text-gray-500 border border-dashed border-gray-200 rounded-lg p-3">Screenshot unavailable</div>
      )}
      <p className="m-0 flex items-start gap-1.5 text-xs text-ink">
        <Volume2 size={12} className="text-teal flex-shrink-0 mt-0.5" aria-hidden="true" />
        <span><span className="sr-only">Screen reader announces: </span>{announce || '—'}</span>
      </p>
    </figure>
  );
}

export default function FixProof({ proof }) {
  if (!proof) return null;
  return (
    <section aria-label="Fix proof" className="flex flex-col gap-2.5 border border-solid border-gray-200/80 rounded-xl p-3 bg-white">
      <p className="m-0 inline-flex items-center gap-1.5 self-start text-[11px] font-semibold text-sage-700 bg-sage/10 rounded-full px-2 h-5">
        <CheckCircle2 size={12} aria-hidden="true" />{proof.rescan || 'Re-scanned after the fix'}
      </p>
      {(proof.help || proof.issue) && (
        <p className="m-0 text-xs text-ink">
          <span className="font-semibold">Issue found: </span>{proof.help}{proof.issue && ` — ${proof.issue}`}
        </p>
      )}
      {proof.selector && (
        <p className="m-0 text-xs text-body">
          <span className="font-semibold text-ink">Exact spot: </span><code className="font-mono bg-gray-100 px-1 rounded break-all">{proof.selector}</code>
        </p>
      )}
      {proof.element_html && (
        <pre className="m-0 text-[11px] font-mono bg-gray-50 border border-solid border-gray-200/80 rounded-lg p-2.5 whitespace-pre-wrap break-all">{proof.element_html}</pre>
      )}
      {(proof.before_announce || proof.after_announce) && (
        <div className="rounded-lg bg-teal/5 border border-solid border-teal/15 px-3 py-2.5 text-xs text-ink">
          <p className="m-0 font-semibold flex items-center gap-1.5"><Volume2 size={13} className="text-teal" aria-hidden="true" /> What a screen reader user hears</p>
          {proof.before_announce === proof.after_announce ? (
            <p className="m-0 mt-0.5">Same before and after: {proof.after_announce}. This fix is for something else (e.g. captions or a keyboard user); the code change shows it.</p>
          ) : (
            <div className="mt-1.5 grid gap-1">
              <p className="m-0"><span className="inline-block w-12 text-coral-700 font-semibold">Before:</span> {proof.before_announce || 'nothing'}</p>
              <p className="m-0"><span className="sr-only">, </span><span className="inline-block w-12 text-sage-700 font-semibold">After:</span> {proof.after_announce || 'nothing'}</p>
            </div>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Side label="Before" shot={proof.before_screenshot} announce={proof.before_announce} />
        <Side label="After" shot={proof.after_screenshot} announce={proof.after_announce} />
      </div>
      <p className="m-0 text-[11px] text-gray-500">Red box = the failing element, green box = the same element after the fix. Most fixes (names, labels, captions, page titles) change what assistive technology gets, not how the page looks, so the two pictures can look the same. The real proof is the code change, the screen reader line and the re-scan.</p>
    </section>
  );
}
