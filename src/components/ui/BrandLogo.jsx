import { BRAND } from '../../config/appConfig';

/**
 * AccessZen mark: an ensō (open Zen brush circle) around a checkmark — scan & fix.
 * `tile` draws it white-on-teal (app icon); otherwise teal on the page, amber accents.
 */
export function ZenMark({ size = 28, tile = false }) {
  const ring = tile ? '#FFFFFF' : 'currentColor';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={tile ? '' : 'text-teal'}>
      {tile && <rect width="64" height="64" rx="15" fill="#0F6E63" />}
      <g transform={tile ? undefined : 'translate(-4.5 -4.5) scale(1.14)'}>
        <path d="M45.6 16.4A21 21 0 1 1 36.4 11.5" fill="none" stroke={ring} strokeWidth="5.5" strokeLinecap="round" />
        <circle cx="45.6" cy="16.4" r="3.4" fill="#F59E0B" />
        <polyline points="22,32.5 29,39.5 42.5,26" fill="none" stroke="#F59E0B" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/**
 * AccessZen logo.
 *   "sidebar" / "landing" — mark + wordmark (+ tagline on landing); follows the theme
 *   "compact"             — app-icon tile only (mobile header)
 * `dark` forces light lettering (for dark panels in light mode).
 * `byline={false}` drops "by United Techno" where the company's own logo is shown beside it.
 */
export default function BrandLogo({ variant = 'sidebar', dark = false, byline = true }) {
  if (variant === 'compact') return <ZenMark size={28} tile />;
  const big = variant === 'landing';
  const ink = dark ? 'text-white' : 'text-ink';
  const zen = dark ? 'text-amber-300' : 'text-amber-700 dark:text-amber-300';
  return (
    <span className="inline-flex items-center gap-2" role="img" aria-label={byline ? `${BRAND.productName} by ${BRAND.companyName}` : BRAND.productName}>
      <ZenMark size={big ? 34 : 28} />
      <span className="flex flex-col items-start leading-none" aria-hidden="true">
        <span className={`font-heading font-bold tracking-[-0.02em] ${big ? 'text-[21px]' : 'text-[18px]'} ${ink}`}>
          Access<span className={zen}>Zen</span>
        </span>
        {big ? (
          // One line, so the logo still fits the landing page's slim top bar.
          <span className={`mt-1 whitespace-nowrap text-[9.5px] font-semibold uppercase tracking-[0.18em] ${dark ? 'text-white/60' : 'text-body'}`}>
            {byline
              ? <><span className="hidden sm:inline">{BRAND.productTagline} · </span>by {BRAND.companyName}</>
              : BRAND.productTagline}
          </span>
        ) : (
          <span className={`mt-1 text-[10px] font-medium ${dark ? 'text-white/70' : 'text-body'}`}>
            by {BRAND.companyName}
          </span>
        )}
      </span>
    </span>
  );
}
