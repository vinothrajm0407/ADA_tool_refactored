import { Eye } from 'lucide-react';
import { ResultSummary, ResultLayout, Section, IssueList, AllClear, SIDE_LIST, SIDE_ROW } from './ResultParts';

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

// One failing selector as an assistive issue. nodeData is the shape axe gives
// the backend's contrast fixer (_parse_contrast_data), so Auto Fix can work out
// a corrected colour without the AI.
function toIssue(item) {
  const current = item.ratio?.current;
  const required = item.ratio?.required ?? 4.5;
  const ratio = typeof current === 'number' ? `${current.toFixed(2)}:1` : 'too low';
  const fg = colorHex(item.fgColor);
  const bg = colorHex(item.bgColor);
  return {
    type: 'contrast',
    severity: 'error',
    wcag: '1.4.3',
    message: `Contrast ${ratio}${fg && bg ? ` (${fg} on ${bg})` : ''}, needs ${required}:1`,
    detail: [item.count > 1 && `${item.count} elements.`, item.summary].filter(Boolean).join(' '),
    selector: item.target,
    html: item.html,
    screenshot: item.screenshot,
    screenshotType: item.screenshotType,
    nodeData: fg && bg ? { fgColor: fg, bgColor: bg, expectedContrastRatio: `${required}:1` } : undefined,
  };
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
          <IssueList title="Failing elements" issues={items.map(toIssue)} testType={testType} url={url} ruleIdFor={() => 'color-contrast'} />
        )}
        side={
          <Section title="What to aim for">
            <ul className={`${SIDE_LIST} text-sm text-ink`}>
              {[['Normal text', '4.5:1'], ['Large text (18pt+ or 14pt bold)', '3:1'], ['Icons and input borders', '3:1']].map(([label, ratio]) => (
                <li key={label} className={`${SIDE_ROW} justify-between`}>
                  <span>{label}</span>
                  <span className="font-heading font-bold text-sm text-teal-800 tabular-nums">{ratio}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-body mt-3 mb-0 pt-3 border-0 border-t border-solid border-gray-100 leading-snug">Auto Fix works out a corrected colour for each failing element.</p>
          </Section>
        }
      />
    </div>
  );
}
