import { ResultSummary, ResultLayout, ChecksList, AllClear, ErrorCard, Section, IssueList, SIDE_LIST, SIDE_ROW } from './ResultParts';

// What a failed check means, in the words of the problem (check labels are worded as the goal).
const FAILED_TITLE = {
  'focusable-elements-present': 'Nothing on the page can be reached with the keyboard',
  'initial-focus-reachable': 'Pressing Tab doesn’t move focus onto the page',
  'tab-navigation-progresses': 'Tab gets stuck on the same few elements',
  'focus-indicator-visible': 'You can’t see which element has keyboard focus',
};

function computeScore(checks) {
  if (!checks?.length) return 0;
  return Math.round((checks.filter((c) => c.passed).length / checks.length) * 100);
}

export default function KeyboardNavigationModule({ result }) {
  // result.metadata is the raw API response from /api/assisted/keyboard
  const raw = result?.metadata ?? result;

  const checks      = raw?.checks ?? [];
  const failed      = raw?.failedChecks ?? checks.filter((c) => !c.passed);
  const focusPath   = raw?.focusPathSample ?? [];
  const pageTitle   = raw?.title ?? '';
  const errors      = raw?.errors ?? [];
  const score       = computeScore(checks);
  const passedCount = checks.filter((c) => c.passed).length;

  // Playwright error — show clearly
  if (errors.length > 0 && checks.length === 0) return <ErrorCard message={errors[0]} />;

  return (
    <div className="space-y-3">
      <ResultSummary
        title="Keyboard health"
        subtitle={pageTitle}
        score={score}
        stats={[
          { label: 'Checks run', value: checks.length || '—', tone: 'teal' },
          { label: 'Passed', value: checks.length > 0 ? passedCount : '—', tone: passedCount === checks.length && checks.length > 0 ? 'sage' : 'amber' },
          { label: 'Failed', value: failed.length, tone: failed.length === 0 ? 'sage' : 'coral' },
        ]}
      />
      <ResultLayout
        main={<>
          {failed.length > 0 && (
            <IssueList
              testType="keyboard"
              url={result?.url}
              issues={failed.map((c) => ({
                type: c.id, severity: 'error', wcag: c.wcag,
                message: FAILED_TITLE[c.id] ?? c.label, detail: c.details,
              }))}
            />
          )}
          {checks.length > 0 && <ChecksList checks={checks} />}
          {checks.length > 0 && failed.length === 0 && (
            <AllClear title="All keyboard checks passed" text="This page passed every automated keyboard accessibility check." />
          )}
        </>}
        side={focusPath.length > 0 && (
          <Section title="Tab order" hint={`First ${focusPath.length} stop${focusPath.length !== 1 ? 's' : ''}`}>
            <ol className={SIDE_LIST}>
              {focusPath.map((selector, i) => (
                <li key={i} className={SIDE_ROW}>
                  <span className="w-6 h-6 rounded-full bg-teal text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0 tabular-nums">
                    {i + 1}
                  </span>
                  <code className="text-xs font-mono text-ink truncate" title={selector}>{selector}</code>
                </li>
              ))}
            </ol>
          </Section>
        )}
      />
    </div>
  );
}
