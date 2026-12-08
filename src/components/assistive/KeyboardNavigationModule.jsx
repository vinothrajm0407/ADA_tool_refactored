import { ResultSummary, ResultLayout, ChecksList, AllClear, ErrorCard, Section } from './ResultParts';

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
          {checks.length > 0 && <ChecksList checks={checks} />}
          {checks.length > 0 && failed.length === 0 && (
            <AllClear title="All keyboard checks passed" text="This page passed every automated keyboard accessibility check." />
          )}
        </>}
        side={focusPath.length > 0 && (
          <Section title="Tab order" hint={`First ${focusPath.length} stop${focusPath.length !== 1 ? 's' : ''}`}>
            <ol className="list-none m-0 p-0 max-h-72 overflow-y-auto space-y-0.5">
              {focusPath.map((selector, i) => (
                <li key={i} className="flex items-center gap-2 px-1 h-7 rounded-md hover:bg-gray-50">
                  <span className="w-5 h-5 rounded-full bg-teal/10 text-teal-800 text-[11px] font-bold flex items-center justify-center flex-shrink-0 tabular-nums">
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
