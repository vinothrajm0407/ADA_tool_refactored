import { AlignLeft } from 'lucide-react';
import { buildAssistiveViolation } from '../../utils/assistiveFixAdapter';
import AssistiveAutoFixControl from './AssistiveAutoFixControl';
import { ResultSummary, ResultLayout, Section, IssueList, ChecksList, AllClear, ErrorCard } from './ResultParts';

// ─── Heading tree ─────────────────────────────────────────────────────────────

const INDENT = { 1: 0, 2: 14, 3: 28, 4: 42, 5: 56, 6: 70 };
const LEVEL_COLORS = {
  1: 'bg-teal/10 text-teal-800',
  2: 'bg-brand-blue/10 text-brand-blue-700',
  3: 'bg-sage/10 text-sage-700',
  4: 'bg-amber/10 text-amber-800',
  5: 'bg-terracotta/10 text-terracotta-700',
  6: 'bg-gray-100 text-body',
};

function HeadingRow({ heading }) {
  const color = LEVEL_COLORS[heading.level] ?? LEVEL_COLORS[6];
  return (
    <li className="flex items-center gap-2 h-7" style={{ paddingLeft: INDENT[heading.level] ?? 70 }}>
      <span className={`shrink-0 inline-flex items-center px-1.5 rounded text-[11px] font-bold ${color}`}>H{heading.level}</span>
      <span className="text-sm text-ink leading-snug truncate flex-1" title={heading.text}>
        {heading.text || <em className="text-body">(empty)</em>}
      </span>
    </li>
  );
}

// ─── Landmark chip ────────────────────────────────────────────────────────────

const LANDMARK_COLORS = {
  main: 'bg-teal/10 text-teal-800',
  navigation: 'bg-brand-blue/10 text-brand-blue-700',
  banner: 'bg-sage/10 text-sage-700',
  contentinfo: 'bg-terracotta/10 text-terracotta-700',
  complementary: 'bg-amber/10 text-amber-800',
  search: 'bg-violet-100 text-violet-700',
  form: 'bg-gray-100 text-body',
  region: 'bg-gray-100 text-body',
};

function LandmarkChip({ landmark }) {
  const color = LANDMARK_COLORS[landmark.role] ?? LANDMARK_COLORS.region;
  const label = landmark.label || (landmark.tagName !== landmark.role ? `<${landmark.tagName}>` : '');
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 h-6 rounded-lg text-xs font-semibold ${color}`}>
      <span className="font-mono">{landmark.role}</span>
      {label && <span className="opacity-90 font-normal">{label}</span>}
    </span>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function PageStructureModule({ result }) {
  const raw = result?.metadata ?? result;
  const testType = result?.testType;
  const url = result?.url;

  const checks         = raw?.checks ?? [];
  const headings       = raw?.headings ?? [];
  const headingIssues  = raw?.headingIssues ?? [];
  const landmarks      = raw?.landmarks ?? [];
  const landmarkIssues = raw?.landmarkIssues ?? [];
  const errors         = raw?.errors ?? [];
  const pageTitle      = raw?.title ?? '';

  const allIssues    = [...headingIssues, ...landmarkIssues];
  const errorCount   = allIssues.filter(i => i.severity === 'error').length;
  const warningCount = allIssues.filter(i => i.severity === 'warning').length;

  if (errors.length > 0 && checks.length === 0) return <ErrorCard message={errors[0]} />;

  const renderAction = (issue) => (
    <AssistiveAutoFixControl
      pageUrl={url}
      rule={buildAssistiveViolation({
        testType, url,
        message: issue.message, detail: issue.detail, severity: issue.severity,
        html: issue.html,
        // "skipped_level"/"no_h1" map to a real axe rule with a free,
        // deterministic fallback fixer (see RULES_WITH_FALLBACK in
        // auto_fix_service.py) — "skipped_level" carries the exact
        // heading to shift down a level, "no_h1" needs no element at all
        // since that fixer inserts a new <h1> from the scanned page's own
        // URL alone. "unlabelled_navs" has no deterministic fixer, but
        // giving it axe's own real rule id (landmark-unique) instead of a
        // generic slug is what lets verify_page_wide_fix check the right
        // condition afterward (unique nav labels) instead of falling
        // back to a free-text guess that can collide with an unrelated
        // issue's wording (see auto_fix_service.py:verify_page_wide_fix).
        ruleId: issue.type === 'skipped_level' ? 'heading-order'
              : issue.type === 'no_h1' ? 'page-has-heading-one'
              : issue.type === 'unlabelled_navs' ? 'landmark-unique'
              : undefined,
      })}
      node={{ html: issue.html || '' }}
    />
  );

  return (
    <div className="space-y-3">
      <ResultSummary
        title="Page structure"
        subtitle={pageTitle}
        icon={AlignLeft}
        accent={errorCount > 0 ? '#dc2626' : warningCount > 0 ? '#d97706' : '#16a34a'}
        stats={[
          { label: 'Headings', value: headings.length, tone: 'teal' },
          { label: 'Landmarks', value: landmarks.length, tone: 'teal' },
          { label: 'Errors', value: errorCount, tone: errorCount === 0 ? 'sage' : 'coral' },
          { label: 'Warnings', value: warningCount, tone: warningCount === 0 ? 'sage' : 'amber' },
        ]}
      />
      <ResultLayout
        main={<>
          {allIssues.length > 0 && <IssueList issues={allIssues} renderAction={renderAction} />}
          {checks.length > 0 && <ChecksList checks={checks} />}
          {checks.length > 0 && allIssues.length === 0 && (
            <AllClear title="Page structure looks good" text="Heading hierarchy is logical and key landmark regions are present." />
          )}
        </>}
        side={(headings.length > 0 || landmarks.length > 0) && <>
          {headings.length > 0 && (
            <Section title="Heading tree" hint={`${headings.length} heading${headings.length !== 1 ? 's' : ''}`}>
              <ul className="list-none m-0 p-0 max-h-80 overflow-y-auto">
                {headings.map((h, i) => <HeadingRow key={i} heading={h} />)}
              </ul>
            </Section>
          )}
          {landmarks.length > 0 && (
            <Section title="Landmark regions">
              <div className="flex flex-wrap gap-1.5">
                {landmarks.map((l, i) => <LandmarkChip key={i} landmark={l} />)}
              </div>
            </Section>
          )}
        </>}
      />
    </div>
  );
}
