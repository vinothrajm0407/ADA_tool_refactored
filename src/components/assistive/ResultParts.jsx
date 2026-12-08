import { CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import ScoreGauge from '../ui/ScoreGauge';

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
    <section className={`card ${className}`}>
      <div className="flex items-center gap-2 px-3 h-9">
        <h3 className="font-heading font-semibold text-sm text-ink m-0 whitespace-nowrap">{title}</h3>
        {badge}
        {hint && <span className="text-xs text-body ml-auto truncate">{hint}</span>}
      </div>
      <div className="px-3 pb-3">{children}</div>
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

const SEV = {
  error:   { Icon: XCircle,     row: 'bg-coral/[0.06] border-coral/20', text: 'text-coral-700' },
  warning: { Icon: AlertCircle, row: 'bg-amber/[0.07] border-amber/25', text: 'text-amber-800' },
};

export function IssueList({ issues, renderAction, title = 'Issues found' }) {
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  const sorted = [...issues].sort((a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1));
  return (
    <Section
      title={title}
      badge={<>
        {errors > 0 && <Pill tone="coral">{errors} error{errors !== 1 ? 's' : ''}</Pill>}
        {warnings > 0 && <Pill tone="amber">{warnings} warning{warnings !== 1 ? 's' : ''}</Pill>}
      </>}
    >
      <ul className="list-none m-0 p-0 space-y-1.5">
        {sorted.map((issue, i) => {
          const s = SEV[issue.severity] ?? SEV.warning;
          const action = renderAction?.(issue);
          return (
            <li key={i} className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 ${s.row}`}>
              <s.Icon size={14} className={`${s.text} flex-shrink-0`} aria-label={issue.severity === 'error' ? 'Error' : 'Warning'} />
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-medium leading-snug m-0 ${s.text}`}>
                  {issue.message}{issue.wcag && <WcagTag wcag={issue.wcag} className="bg-white/70" />}
                </p>
                {issue.detail && <p className="text-xs text-body leading-snug m-0 break-words">{issue.detail}</p>}
                {issue.selector && <p className="text-[11px] font-mono text-body m-0 truncate" title={issue.selector}>{issue.selector}</p>}
              </div>
              {action && <div className="flex-shrink-0">{action}</div>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function ResultLayout({ main, side }) {
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-3 items-start">
      <div className="min-w-0 space-y-3">{main}</div>
      {side && <div className="min-w-0 space-y-3">{side}</div>}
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
    case 'forms': n = (m.issues ?? []).length; break;
    case 'page-structure': n = (m.headingIssues ?? []).length + (m.landmarkIssues ?? []).length; break;
    default: n = (result?.findings ?? []).length;
  }
  return { count: n, passed: n === 0 };
}
