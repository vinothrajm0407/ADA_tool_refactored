import { CheckCircle2, XCircle, Tag } from 'lucide-react';
import { buildAssistiveViolation } from '../../utils/assistiveFixAdapter';
import AssistiveAutoFixControl from './AssistiveAutoFixControl';
import { ResultSummary, ResultLayout, Section, Pill, IssueList, ChecksList, AllClear, ErrorCard } from './ResultParts';

// ─── Label method badge ───────────────────────────────────────────────────────

const METHOD_STYLE = {
  'label-for':       'bg-teal/10 text-teal-800',
  'aria-label':      'bg-teal/10 text-teal-800',
  'aria-labelledby': 'bg-teal/10 text-teal-800',
  'wrapping-label':  'bg-teal/10 text-teal-800',
  'title':           'bg-amber/10 text-amber-800',
  'placeholder-only':'bg-amber/10 text-amber-800',
  'none':            'bg-coral/10 text-coral-700',
};

const METHOD_LABEL = {
  'label-for':       '<label for>',
  'aria-label':      'aria-label',
  'aria-labelledby': 'aria-labelledby',
  'wrapping-label':  'wrapping label',
  'title':           'title attr',
  'placeholder-only':'placeholder only',
  'none':            'no label',
};

function FieldRow({ field }) {
  const methodStyle = METHOD_STYLE[field.labelMethod] ?? METHOD_STYLE.none;
  const methodLabel = METHOD_LABEL[field.labelMethod] ?? field.labelMethod;

  return (
    <li className="flex items-start gap-2 px-1 py-1.5 border-b border-gray-100 last:border-0">
      {field.hasLabel
        ? <CheckCircle2 size={14} className="text-sage mt-0.5 flex-shrink-0" aria-label="Labelled" />
        : <XCircle size={14} className="text-coral-700 mt-0.5 flex-shrink-0" aria-label="Not labelled" />}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 m-0 min-w-0">
          <code className="text-xs font-mono text-ink truncate" title={field.selector}>{field.selector}</code>
          <span className="text-[11px] bg-gray-100 text-body px-1.5 rounded font-mono flex-shrink-0">{field.type}</span>
        </p>
        <p className="flex items-center gap-1 flex-wrap m-0 mt-0.5">
          <span className={`text-[11px] font-semibold px-1.5 rounded ${methodStyle}`}>{methodLabel}</span>
          {field.labelText && (
            <span className="text-[11px] text-body truncate max-w-[140px]" title={field.labelText}>“{field.labelText}”</span>
          )}
          {field.hasRequired && <span className="text-[11px] bg-teal/10 text-teal-800 px-1.5 rounded font-medium">required</span>}
          {field.hasAutocomplete && (
            <span className="text-[11px] bg-sage/10 text-sage-700 px-1.5 rounded font-mono">autocomplete="{field.autocompleteValue}"</span>
          )}
          {field.needsAutocomplete && <span className="text-[11px] bg-amber/10 text-amber-800 px-1.5 rounded font-medium">needs autocomplete</span>}
        </p>
      </div>
    </li>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function FormsAccessibilityModule({ result }) {
  const raw = result?.metadata ?? result;
  const testType = result?.testType;
  const url = result?.url;

  const checks                = raw?.checks ?? [];
  const fields                = raw?.fields ?? [];
  const issues                = raw?.issues ?? [];
  const errors                = raw?.errors ?? [];
  const pageTitle             = raw?.title ?? '';
  const score                 = raw?.score ?? 0;
  const totalFields           = raw?.totalFields ?? fields.length;
  const labelledFields        = raw?.labelledFields ?? 0;
  const placeholderOnlyFields = raw?.placeholderOnlyFields ?? 0;

  const errorCount   = issues.filter(i => i.severity === 'error').length;
  const warningCount = issues.filter(i => i.severity === 'warning').length;

  if (errors.length > 0 && checks.length === 0) return <ErrorCard message={errors[0]} />;

  if (totalFields === 0 && checks.length > 0) {
    return <AllClear icon={Tag} title="No form inputs detected" text="This page does not appear to contain any interactive form fields." />;
  }

  const renderAction = (issue) => (
    <AssistiveAutoFixControl
      pageUrl={url}
      rule={buildAssistiveViolation({
        testType, url,
        message: issue.message, detail: issue.detail,
        severity: issue.severity, wcag: issue.wcag, selector: issue.selector,
        html: issue.html,
        // "missing_label" is exactly axe's own `label` rule (a genuinely
        // nameless input) — passing it through as the real rule id
        // qualifies it for the free, deterministic fallback fixer
        // instead of always costing a Gemini call.
        ruleId: issue.type === 'missing_label' ? 'label' : undefined,
      })}
      node={{ html: issue.html || '' }}
    />
  );

  return (
    <div className="space-y-3">
      <ResultSummary
        title="Forms accessibility"
        subtitle={pageTitle}
        score={score}
        note={placeholderOnlyFields > 0
          ? `${placeholderOnlyFields} input${placeholderOnlyFields !== 1 ? 's' : ''} rely on a placeholder, which disappears on focus`
          : undefined}
        stats={[
          { label: 'Fields', value: totalFields, tone: 'teal' },
          { label: 'Labelled', value: labelledFields, tone: labelledFields === totalFields ? 'sage' : 'amber' },
          { label: 'Errors', value: errorCount, tone: errorCount === 0 ? 'sage' : 'coral' },
          { label: 'Warnings', value: warningCount, tone: warningCount === 0 ? 'sage' : 'amber' },
        ]}
      />
      <ResultLayout
        main={<>
          {issues.length > 0 && <IssueList issues={issues} renderAction={renderAction} />}
          {checks.length > 0 && <ChecksList checks={checks} />}
          {checks.length > 0 && issues.length === 0 && totalFields > 0 && (
            <AllClear
              title="All form accessibility checks passed"
              text={`All ${totalFields} input${totalFields !== 1 ? 's' : ''} are correctly labelled and meet WCAG requirements.`}
            />
          )}
        </>}
        side={fields.length > 0 && (
          <Section
            title="Field inventory"
            badge={<Pill>{fields.length} input{fields.length !== 1 ? 's' : ''}</Pill>}
            hint="Label · required · autocomplete"
          >
            <ul className="list-none m-0 p-0 max-h-[420px] overflow-y-auto">
              {fields.map((f, i) => <FieldRow key={i} field={f} />)}
            </ul>
          </Section>
        )}
      />
    </div>
  );
}
