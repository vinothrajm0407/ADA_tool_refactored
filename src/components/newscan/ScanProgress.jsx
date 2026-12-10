import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// Indicative stages only — the backend reports no progress, so these advance by elapsed time.
const STAGES = [
  { label: 'Loading your page', hint: 'Opening it in a real browser', until: 8 },
  { label: 'Reading the page structure', hint: 'Headings, landmarks, forms, images', until: 20 },
  { label: 'Running WCAG checks', hint: 'Contrast, names, keyboard, ARIA', until: 60 },
  { label: 'Building your report', hint: 'Scoring and prioritising fixes', until: Infinity },
];

const TIPS = [
  'Automated checks catch roughly a third of WCAG issues, so keep a manual pass in your routine.',
  'Missing image descriptions are among the most common issues on the web, and each one is a quick fix.',
  'Low contrast text hurts far more people than colour blindness alone: older eyes, glare, small screens.',
  'Every form field needs a visible, programmatic label. A placeholder alone does not count.',
  'Auto-Fix can turn a finding into a pull request, so you review the change instead of writing it.',
];

const SP_T = 4.4; // seconds per sweep, matches --sp-t in NewScanPage.css
const ELEMENTS = [
  { x: 12, y: 12, w: 70, h: 12, cls: 'brand', s: 'ok', y01: 0.1 },
  { x: 170, y: 14, w: 36, h: 8, cls: '', s: 'warn', y01: 0.1, tag: '!' },
  { x: 214, y: 14, w: 60, h: 8, cls: '', s: 'ok', y01: 0.1 },
  { x: 12, y: 40, w: 160, h: 70, cls: 'dark', s: 'bad', y01: 0.27, tag: '1' },
  { x: 184, y: 42, w: 92, h: 10, cls: 'dark', s: 'ok', y01: 0.27 },
  { x: 184, y: 60, w: 80, h: 6, cls: '', s: 'warn', y01: 0.36, tag: '2' },
  { x: 184, y: 72, w: 70, h: 6, cls: '', s: 'ok', y01: 0.4 },
  { x: 184, y: 90, w: 56, h: 18, cls: 'brand', s: 'bad', y01: 0.47, tag: '3' },
  { x: 12, y: 128, w: 80, h: 56, cls: '', s: 'ok', y01: 0.64 },
  { x: 100, y: 128, w: 80, h: 56, cls: '', s: 'warn', y01: 0.64, tag: '4' },
  { x: 188, y: 128, w: 88, h: 56, cls: '', s: 'ok', y01: 0.64 },
  { x: 12, y: 194, w: 120, h: 10, cls: '', s: 'bad', y01: 0.9, tag: '5' },
];

// Decorative: a browser frame with a beam sweeping down and flagging elements as it passes.
function ScanStage({ url }) {
  const host = (url || '').replace(/^https?:\/\//, '');
  return (
    <div className="sp-stage" aria-hidden="true">
      <div className="sp-chrome">
        <span className="sp-dot" /><span className="sp-dot" /><span className="sp-dot" />
        <span className="sp-url">{host}</span>
      </div>
      <div className="sp-page">
        <div className="sp-grid" />
        {ELEMENTS.map((el, i) => {
          const delay = `${(el.y01 * SP_T - 0.08 * SP_T).toFixed(2)}s`;
          return (
            <span key={i}>
              <span className={`sp-el ${el.cls}`} data-s={el.s}
                style={{ left: el.x, top: el.y, width: el.w, height: el.h, animationDelay: delay }} />
              {el.tag && (
                <span className="sp-tag" data-s={el.s} style={{ left: el.x + el.w - 8, top: el.y - 9, animationDelay: delay }}>{el.tag}</span>
              )}
            </span>
          );
        })}
        <span className="sp-beam" />
        <span className="sp-corner tl" /><span className="sp-corner tr" />
        <span className="sp-corner bl" /><span className="sp-corner br" />
      </div>
    </div>
  );
}

// startedAt (ms): when the audit began, so leaving the page and coming back
// keeps counting instead of restarting at 0:01.
export default function ScanProgress({ url, bare = false, startedAt }) {
  const [now, setNow] = useState(Date.now);
  const [mountedAt] = useState(Date.now);
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - (startedAt ?? mountedAt)) / 1000));
  const current = STAGES.findIndex(s => elapsed < s.until);
  const tip = TIPS[Math.floor(elapsed / 8) % TIPS.length];

  const inner = (
    <div className="p-5 flex flex-col md:flex-row items-center justify-center gap-7" role="status" aria-live="polite">
      <ScanStage url={url} />
      <div className="w-full max-w-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-teal m-0">Audit in progress</p>
        <h2 className="font-heading font-bold text-2xl text-ink m-0 mt-1">Auditing your page</h2>
        {url && (
          <p className="inline-block max-w-full text-xs text-teal-800 bg-teal/10 rounded-full px-3 py-1 mt-2 mb-0 font-mono truncate align-top" title={url}>{url}</p>
        )}
        <div className="sp-rail mt-4" aria-hidden="true" />
        <ol className="list-none p-0 m-0 mt-3 space-y-2">
          {STAGES.map((s, i) => {
            const done = i < current;
            const active = i === current;
            return (
              <li key={s.label} className={`flex items-start gap-2.5 text-sm ${done || active ? 'text-ink' : 'text-gray-500'}`}>
                <span className={`w-5 h-5 mt-px rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${done ? 'bg-teal text-white' : active ? 'bg-teal/10 text-teal' : 'bg-gray-100'}`}>
                  {done ? <Check size={12} strokeWidth={3} /> : active ? <Loader2 size={12} className="animate-spin" /> : null}
                </span>
                <span className="min-w-0">
                  <span className={`block leading-tight ${active ? 'font-semibold' : ''}`}>{s.label}</span>
                  {active && <span className="block text-xs text-body mt-0.5">{s.hint}</span>}
                </span>
              </li>
            );
          })}
        </ol>
        <p key={tip} className="sp-tip text-xs text-body bg-gray-50 border border-solid border-gray-100 rounded-lg px-3 py-2 mt-4 mb-0 leading-snug min-h-[52px]">
          <strong className="text-ink">Did you know?</strong> {tip}
        </p>
        <p className="text-xs text-body mt-2 mb-0 tabular-nums">Usually 1–2 minutes · Elapsed {fmt(elapsed)}</p>
      </div>
    </div>
  );

  if (bare) return inner;

  return <div className="card">{inner}</div>;
}
