import { Eye } from 'lucide-react';
import { buildAssistiveViolation } from '../../utils/assistiveFixAdapter';
import AssistiveAutoFixControl from './AssistiveAutoFixControl';
import { ResultSummary, ResultLayout, Section, Pill, AllClear } from './ResultParts';

function colorHex(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (s.startsWith('#') && (s.length === 4 || s.length === 7)) return s;
  const m = s.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/i);
  if (m) {
    return '#' + [m[1], m[2], m[3]].map(n => parseInt(n, 10).toString(16).padStart(2, '0')).join('');
  }
  return null;
}

function ViolationRow({ item, testType, url }) {
  const current = item.ratio?.current;
  const required = item.ratio?.required ?? 4.5;
  const passes = typeof current === 'number' ? current >= required : false;
  const displayRatio = typeof current === 'number' ? `${current.toFixed(2)}:1` : '—';

  const fg = colorHex(item.fgColor);
  const bg = colorHex(item.bgColor);
  const hasColors = fg && bg;

  const violationRule = buildAssistiveViolation({
    testType, url,
    message: `Insufficient color contrast${item.summary ? `: ${item.summary}` : ''}`,
    detail: `Current ratio ${displayRatio}, required ${required}:1`,
    severity: 'error',
    selector: item.target,
    html: item.html,
    // This check IS axe's real color-contrast rule under the hood (see
    // run_color_contrast_assisted_test) — tagging it with the real id lets
    // Auto-Fix use the same free, deterministic contrast-ratio fix a normal
    // scan gets, instead of always spending a Gemini call on it.
    ruleId: 'color-contrast',
  });

  return (
    <li className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2">
      {hasColors && (
        <span
          className="w-10 h-10 rounded-lg border border-black/10 flex items-center justify-center text-sm font-bold flex-shrink-0"
          style={{ color: fg, backgroundColor: bg }}
          title={`Text ${fg} on ${bg}`}
        >
          Aa
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-mono text-ink truncate m-0" title={item.target}>{item.target}</p>
        <p className="text-xs text-body m-0 flex items-center gap-1.5 flex-wrap">
          {hasColors && <span className="font-mono">{fg} on {bg}</span>}
          {item.count > 1 && <Pill tone="amber">{item.count} occurrences</Pill>}
        </p>
        {item.summary && <p className="text-xs text-body mt-0.5 mb-0 line-clamp-2">{item.summary}</p>}
      </div>
      <div className="text-right flex-shrink-0">
        <p className={`font-heading font-bold text-base leading-tight m-0 tabular-nums ${passes ? 'text-sage-700' : 'text-coral-700'}`}>
          {displayRatio}
        </p>
        <p className="text-[11px] text-body m-0">needs {required}:1</p>
        <span className={`mt-0.5 inline-flex text-[11px] font-semibold px-1.5 rounded-full ${passes ? 'bg-sage/10 text-sage-700' : 'bg-coral/10 text-coral-700'}`}>
          {passes ? 'AA Pass' : 'AA Fail'}
        </span>
      </div>
      {!passes && (
        <div className="flex-shrink-0">
          <AssistiveAutoFixControl
            pageUrl={url}
            rule={violationRule}
            node={{
              html: item.html || '',
              // Backend's _parse_contrast_data reads fgColor/bgColor/
              // expectedContrastRatio from here, same shape axe itself
              // produces — without it, the deterministic contrast fix
              // has no color values to compute a corrected one from.
              any: hasColors ? [{ data: { fgColor: fg, bgColor: bg, expectedContrastRatio: `${required}:1` } }] : [],
            }}
          />
        </div>
      )}
    </li>
  );
}

export default function ColorContrastModule({ result }) {
  const raw = result?.metadata ?? result;
  const testType = result?.testType;
  const url = result?.url;

  const passed   = raw?.passed ?? false;
  const overview = raw?.ratioOverview ?? {};
  const items    = raw?.groupedTargets ?? raw?.affectedSamples ?? [];
  const total    = raw?.totalAffectedElements ?? items.length;
  const rules    = raw?.totalContrastRules ?? 0;

  if (passed || (rules === 0 && items.length === 0)) {
    return (
      <AllClear
        title="No contrast violations found"
        text="All text on this page meets the WCAG 2.2 AA contrast minimum (4.5:1)."
      />
    );
  }

  const lowest = overview.lowestFound;
  const avg = overview.averageFound;
  const required = overview.requiredAA ?? 4.5;

  return (
    <div className="space-y-3">
      <ResultSummary
        title="Color contrast"
        subtitle={`Required ratio for normal text: ${required}:1 (WCAG 1.4.3)`}
        icon={Eye}
        accent="#dc2626"
        stats={[
          { label: 'Violations', value: rules, tone: rules > 0 ? 'coral' : 'sage' },
          { label: 'Affected elements', value: total, tone: total > 0 ? 'amber' : 'sage' },
          { label: 'Lowest ratio', value: lowest != null ? `${lowest}:1` : '—', tone: lowest != null && lowest < required ? 'coral' : 'teal' },
          { label: 'Average', value: avg != null ? `${avg}:1` : '—' },
        ]}
      />
      <ResultLayout
        main={items.length > 0 && (
          <Section
            title="Failing elements"
            badge={<Pill tone="coral">{items.length} unique selector{items.length !== 1 ? 's' : ''}</Pill>}
            hint="Most occurrences first"
          >
            <ul className="list-none m-0 p-0 space-y-1.5">
              {items.map((item, i) => <ViolationRow key={i} item={item} testType={testType} url={url} />)}
            </ul>
          </Section>
        )}
        side={
          <Section title="What to aim for">
            <ul className="list-none m-0 p-0 space-y-1.5 text-sm text-ink">
              {[['Normal text', '4.5 : 1'], ['Large text (18pt+ or 14pt bold)', '3 : 1'], ['Icons and input borders', '3 : 1']].map(([label, ratio]) => (
                <li key={label} className="flex items-center justify-between gap-2">
                  <span>{label}</span>
                  <span className="font-mono text-xs font-semibold bg-teal/10 text-teal-800 rounded px-1.5">{ratio}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-body mt-2 mb-0 leading-snug">Auto Fix works out a corrected colour for each failing element.</p>
          </Section>
        }
      />
    </div>
  );
}
