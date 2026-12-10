import { useEffect, useState } from 'react';

// Circular score gauge. Default is white-on-dark (teal gradient heroes);
// `light` draws it for a white card, with `color` as the ring colour.
export default function ScoreRing({ value, className = 'w-32 h-32', color, light = false }) {
  const r = 52, c = 2 * Math.PI * r;
  const pct = value == null ? 0 : Math.max(0, Math.min(100, value));
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div className={`relative flex-shrink-0 ${className}`} role="img" aria-label={value == null ? 'No score yet' : `Score ${value} out of 100`}>
      <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke={light ? '#e8ecef' : 'rgba(255,255,255,0.18)'} strokeWidth="10" />
        <circle
          cx="60" cy="60" r={r} fill="none" stroke={color ?? (light ? '#16705f' : '#fff')} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={drawn ? c * (1 - pct / 100) : c}
          style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className={`absolute inset-0 flex flex-col items-center justify-center ${light ? 'text-ink' : 'text-white'}`}>
        <span className={`font-heading font-bold leading-none tabular-nums ${light ? 'text-2xl' : 'text-4xl'}`}>{value ?? '—'}</span>
        <span className={`text-[11px] mt-0.5 ${light ? 'text-body' : 'text-white/70'}`}>out of 100</span>
      </div>
    </div>
  );
}
