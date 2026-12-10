import { Volume2, CheckCircle2, XCircle } from 'lucide-react';
import { ResultSummary, ResultLayout, Section, IssueList, ChecksList, AllClear, ErrorCard, SIDE_LIST, SIDE_ROW } from './ResultParts';

// Issue types that are a real axe rule with a free deterministic fixer
// (RULES_WITH_FALLBACK in auto_fix_service.py); the rest go to the AI fixer.
function axeRuleFor(issue) {
  if (issue.type === 'unnamed_image') return 'image-alt';
  if (issue.type === 'unnamed_control') return { button: 'button-name', link: 'link-name' }[issue.role];
  return undefined;
}

const DIALOG_CHECKS = [
  ['focusMoved', 'Focus moves in'],
  ['modal', 'Marked modal'],
  ['focusKept', 'Tab stays inside'],
  ['escapeCloses', 'Escape closes'],
  ['focusReturned', 'Focus returns'],
];

function YesNo({ ok }) {
  return ok
    ? <CheckCircle2 size={14} className="text-sage inline" aria-label="Yes" />
    : <XCircle size={14} className="text-coral-700 inline" aria-label="No" />;
}

function DialogTable({ dialogs }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <caption className="sr-only">Dialog keyboard and screen reader results</caption>
        <thead>
          <tr>
            <th scope="col" className="text-left font-semibold text-body py-1 pr-2">Opened by</th>
            {DIALOG_CHECKS.map(([, label]) => (
              <th key={label} scope="col" className="font-semibold text-body py-1 px-1 text-center">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dialogs.map((d, i) => (
            <tr key={i} className="border-0 border-t border-solid border-gray-100">
              <th scope="row" className="text-left font-medium text-ink py-1.5 pr-2 max-w-[140px] truncate" title={d.trigger}>
                {d.trigger}
                {d.name && <span className="block text-[11px] font-normal text-body truncate">Announced as “{d.name}”</span>}
              </th>
              {DIALOG_CHECKS.map(([key]) => (
                <td key={key} className="text-center py-1.5 px-1"><YesNo ok={d[key]} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Only these must have a name; a nameless landmark (banner, main…) is normal.
const NEEDS_NAME = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch',
  'slider', 'spinbutton', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'listbox', 'option', 'treeitem', 'image', 'img']);

function ReadingList({ items }) {
  return (
    <ol className={`${SIDE_LIST} text-sm`}>
      {items.map((it, i) => (
        <li key={i} className={`${SIDE_ROW} !py-1.5`}>
          <span className="shrink-0 w-24 truncate text-[11px] font-semibold text-body bg-gray-100 rounded px-1.5 py-0.5 capitalize">
            {it.role}{it.level ? ` ${it.level}` : ''}
          </span>
          {it.name
            ? <span className="text-ink truncate" title={it.name}>{it.name}</span>
            : NEEDS_NAME.has(it.role)
              ? <em className="text-coral-700">(no name)</em>
              : <span className="text-body" aria-label="no name">—</span>}
        </li>
      ))}
    </ol>
  );
}

export default function ScreenReaderModule({ result }) {
  const raw = result?.metadata ?? result;
  const testType = result?.testType;
  const url = result?.url;

  const checks = raw?.checks ?? [];
  const issues = raw?.issues ?? [];
  const dialogs = raw?.dialogs ?? [];
  const readingList = raw?.readingList ?? [];
  const errors = raw?.errors ?? [];

  if (errors.length > 0 && checks.length === 0) return <ErrorCard message={errors[0]} />;

  const errorCount = issues.filter(i => i.severity === 'error').length;
  const warningCount = issues.length - errorCount;

  return (
    <div className="space-y-3">
      <ResultSummary
        title="Screen reader"
        subtitle={raw?.title ?? ''}
        icon={Volume2}
        accent={errorCount > 0 ? '#dc2626' : warningCount > 0 ? '#d97706' : '#16a34a'}
        stats={[
          { label: 'Items read out', value: readingList.length, tone: 'teal' },
          { label: 'Dialogs tested', value: dialogs.length, tone: 'teal' },
          { label: 'Errors', value: errorCount, tone: errorCount === 0 ? 'sage' : 'coral' },
          { label: 'Warnings', value: warningCount, tone: warningCount === 0 ? 'sage' : 'amber' },
        ]}
      />
      <ResultLayout
        main={<>
          {issues.length > 0 && <IssueList issues={issues} testType={testType} url={url} ruleIdFor={axeRuleFor} />}
          {checks.length > 0 && <ChecksList checks={checks} />}
          {checks.length > 0 && issues.length === 0 && (
            <AllClear title="Ready for screen readers" text="Every control and image has a meaningful name, and dialogs handle focus correctly." />
          )}
          {dialogs.length > 0 && (
            <Section title="Dialogs tested" hint="Opened with the keyboard, like a screen reader user would">
              <DialogTable dialogs={dialogs} />
            </Section>
          )}
        </>}
        side={readingList.length > 0 && (
          <Section title="What a screen reader reads" hint={`${readingList.length} items, in order`}>
            <ReadingList items={readingList} />
          </Section>
        )}
      />
      <p className="text-xs text-body m-0">
        Automated checks can't judge whether a description is accurate or an announcement makes sense. Confirm with NVDA or VoiceOver.
      </p>
    </div>
  );
}
