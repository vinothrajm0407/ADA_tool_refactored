import { CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import ScoreGauge from '../ui/ScoreGauge';
import ViolationRow from '../newscan/ViolationList';
import { buildAssistiveViolation } from '../../utils/assistiveFixAdapter';

// Shared building blocks for the four assistive result modules (AccessZen look).

const scoreColor = (s) => (s >= 70 ? '#16a34a' : s >= 50 ? '#d97706' : '#dc2626');
const TONE = { teal: 'text-teal', coral: 'text-coral-700', amber: 'text-amber-800', sage: 'text-sage-700', default: 'text-ink' };

export function ResultSummary({ title, subtitle, score, icon: Icon, accent, stats = [], note }) {
  const color = accent ?? (score != null ? scoreColor(score) : '#16705f');
  return (
    <section
      aria-label={`${title} summary`}
      className="card accent-top px-4 py-3.5 shadow-pop border-teal/25 bg-gradient-to-br from-white via-white to-teal/[0.07]"
      style={{ '--accent': color }}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {score != null ? (
          <ScoreGauge score={score} size={80} label="/ 100" color={color} />
        ) : Icon && (
          <span className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${color}1f`, color }}>
            <Icon size={26} aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1 basis-[220px]">
          <h2 className="font-heading font-semibold text-lg text-ink m-0 leading-tight">{title}</h2>
          {subtitle && <p className="text-xs text-body m-0 mt-1 truncate" title={subtitle}>{subtitle}</p>}
          {note && <p className="text-xs text-amber-800 bg-amber/10 rounded-md px-2 py-1 mt-1.5 mb-0 inline-block">{note}</p>}
        </div>
        <div className="flex gap-2 flex-wrap">
          {stats.map(({ label, value, tone = 'default', sub }) => (
            <div key={label} className="min-w-[78px] rounded-lg border border-gray-200 bg-white px-3 py-1.5">
              <p className={`font-heading font-bold text-xl leading-none m-0 tabular-nums ${TONE[tone]}`}>{value ?? '—'}</p>
              <p className="text-xs text-body mt-1 mb-0">{label}</p>
              {sub && <p className="text-[11px] text-body m-0">{sub}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Section({ title, hint, badge, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-solid border-gray-200 bg-white overflow-hidden ${className}`}>
      <div className="flex items-center gap-2 px-4 h-11 bg-gray-50/70 border-0 border-b border-solid border-gray-200">
        <h3 className="font-heading font-semibold text-sm text-ink m-0 whitespace-nowrap">{title}</h3>
        {badge}
        {hint && <span className="text-xs text-body ml-auto truncate">{hint}</span>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

const PILL = { coral: 'bg-coral/10 text-coral-700', amber: 'bg-amber/10 text-amber-800', teal: 'bg-teal/10 text-teal-800', sage: 'bg-sage/10 text-sage-700' };
export function Pill({ tone = 'teal', children }) {
  return <span className={`text-[11px] font-semibold px-2 h-5 inline-flex items-center rounded-full whitespace-nowrap flex-shrink-0 ${PILL[tone]}`}>{children}</span>;
}

const WcagTag = ({ wcag, className = 'bg-gray-100' }) => (
  <span className={`ml-1.5 text-[11px] font-mono text-body px-1.5 rounded font-normal ${className}`}>WCAG {wcag}</span>
);

export function ChecksList({ checks }) {
  const sorted = [...checks].sort((a, b) => Number(a.passed) - Number(b.passed));
  const passed = checks.filter((c) => c.passed).length;
  return (
    <Section title="Automated checks" hint={`${passed} of ${checks.length} passed`}>
      <ul className="list-none m-0 p-0 grid md:grid-cols-2 gap-x-4 gap-y-0.5">
        {sorted.map((c, i) => (
          <li key={c.id ?? i} className={`flex items-start gap-2 rounded-lg px-2 py-1.5 ${c.passed ? '' : 'bg-coral/[0.05]'}`}>
            {c.passed
              ? <CheckCircle2 size={14} className="text-sage mt-0.5 flex-shrink-0" aria-label="Passed" />
              : <XCircle size={14} className="text-coral-700 mt-0.5 flex-shrink-0" aria-label="Failed" />}
            <span className="min-w-0">
              <span className={`block text-sm font-medium leading-snug ${c.passed ? 'text-ink' : 'text-coral-700'}`}>
                {c.label}{c.wcag && <WcagTag wcag={c.wcag} />}
              </span>
              {c.details && <span className="block text-xs text-body leading-snug">{c.details}</span>}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// Issues shown as the same cards as a page scan's violations: how to fix,
// before/after code, the affected element, a screenshot, verify steps, Auto Fix.
// `ruleIdFor(issue)` returns the real axe rule an issue matches, if any.
export function IssueList({ issues, testType, url, ruleIdFor, title = 'Issues found' }) {
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.length - errors;
  const sorted = [...issues].sort((a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1));
  return (
    <Section
      title={title}
      badge={<>
        {errors > 0 && <Pill tone="coral">{errors} error{errors !== 1 ? 's' : ''}</Pill>}
        {warnings > 0 && <Pill tone="amber">{warnings} warning{warnings !== 1 ? 's' : ''}</Pill>}
      </>}
    >
      <div className="space-y-2">
        {sorted.map((issue, i) => (
          <ViolationRow
            key={i}
            pageUrl={url}
            violation={buildAssistiveViolation({ testType, url, ...issue, ruleId: ruleIdFor?.(issue) })}
          />
        ))}
      </div>
    </Section>
  );
}

// One row of a right-hand list: number or icon, text, optional tag.
export const SIDE_LIST = 'list-none m-0 -mx-4 -my-1 p-0 divide-y divide-gray-100 max-h-[420px] overflow-y-auto';
export const SIDE_ROW = 'flex items-center gap-2.5 px-4 py-2 min-w-0';

export function ResultLayout({ main, side }) {
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-3 items-start">
      <div className="min-w-0 space-y-3">{main}</div>
      {side && <div className="min-w-0 space-y-3 lg:sticky lg:top-3">{side}</div>}
    </div>
  );
}

export function ErrorCard({ message }) {
  return (
    <div className="card p-4 flex items-start gap-3 bg-coral/5 border border-coral/20">
      <AlertCircle size={18} className="text-coral-700 shrink-0 mt-0.5" aria-hidden="true" />
      <div>
        <p className="font-semibold text-sm text-coral-700 m-0">Test could not complete</p>
        <p className="text-xs text-body mt-1 mb-0">{message}</p>
      </div>
    </div>
  );
}

export function AllClear({ title, text, icon: Icon = CheckCircle2 }) {
  return (
    <div className="card px-4 py-5 flex items-center gap-3">
      <Icon className="w-8 h-8 text-sage flex-shrink-0" aria-hidden="true" />
      <div>
        <p className="font-heading font-bold text-base text-ink m-0">{title}</p>
        <p className="text-sm text-body m-0">{text}</p>
      </div>
    </div>
  );
}

// Count of things to fix in one built assistive result — drives the report tabs.
export function resultIssueCount(result) {
  const m = result?.metadata ?? {};
  let n;
  switch (result?.testType) {
    case 'keyboard': n = (m.failedChecks ?? (m.checks ?? []).filter((c) => !c.passed)).length; break;
    case 'color-contrast': n = m.passed ? 0 : (m.totalContrastRules ?? (m.groupedTargets ?? []).length); break;
    case 'forms':
    case 'screen-reader': n = (m.issues ?? []).length; break;
    case 'page-structure': n = (m.headingIssues ?? []).length + (m.landmarkIssues ?? []).length; break;
    default: n = (result?.findings ?? []).length;
  }
  return { count: n, passed: n === 0 };
}
