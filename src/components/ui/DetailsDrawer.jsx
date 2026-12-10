import { useEffect, useRef, useState } from 'react';
import { X, Loader2, AlertCircle, Copy, Check } from 'lucide-react';
import ScoreGauge from './ScoreGauge';
import StatusBadge from './StatusBadge';
import IssueCard from './IssueCard';
import { getRuleTitle } from '../../config/axeFixGuidance';
import { MODULES } from '../../config/assistiveModules';

// Assistive module results stored with a crawled page ({module: result}):
// pass/fail per module and the names of the checks that failed.
function AssistiveSummary({ assistive }) {
  const entries = Object.entries(assistive || {});
  if (entries.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-body font-medium text-body uppercase tracking-wide mb-1.5">Assistive tests</p>
      <ul className="list-none m-0 p-0 space-y-1.5">
        {entries.map(([id, r]) => {
          const label = MODULES.find((m) => m.id === id)?.label ?? id;
          const failed = (r?.checks ?? []).filter((c) => !c.passed);
          const error = r?.ok === false || (!(r?.checks ?? []).length && r?.errors?.length);
          return (
            <li key={id} className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink">{label}</span>
                {error
                  ? <span className="text-xs font-semibold text-amber-800">Not run</span>
                  : failed.length === 0
                    ? <span className="text-xs font-semibold text-sage-700 inline-flex items-center gap-1"><Check size={12} aria-hidden="true" /> Passed</span>
                    : <span className="text-xs font-semibold text-coral-700">{failed.length} failed check{failed.length !== 1 ? 's' : ''}</span>}
              </div>
              {error && <p className="text-[11.5px] text-body m-0 mt-0.5">{r?.errors?.[0]}</p>}
              {!error && failed.length > 0 && (
                <ul className="list-disc pl-4 m-0 mt-1 text-[11.5px] text-body space-y-0.5">
                  {failed.map((c, i) => <li key={c.id ?? i}>{c.label}{c.details ? ` — ${c.details}` : ''}</li>)}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function wcagTagFrom(tags) {
  if (!Array.isArray(tags)) return null;
  const t = tags.find((t) => typeof t === 'string' && t.toLowerCase().startsWith('wcag'));
  return t ? t.toUpperCase() : null;
}

// Repeated elements (a card grid, a row of icon buttons) usually share one
// root cause. Group a rule's elements by their markup — the same identity
// Auto-Fix uses for an element — and show one representative per group (the
// first in page order) with a count, instead of every instance.
export function groupNodes(nodes) {
  const groups = new Map();
  for (const n of nodes || []) {
    const key = (n.html || '').replace(/\s+/g, ' ').trim();
    const target = Array.isArray(n.target) ? n.target.join(' ') : (n.target || '');
    const g = groups.get(key);
    if (g) g.count += 1;
    else groups.set(key, { html: key, target, count: 1 });
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

function NodeGroups({ nodes }) {
  const groups = groupNodes(nodes);
  if (groups.length === 0) return null;
  const shown = groups.slice(0, 3);
  return (
    <ul className="list-none pl-0 mt-1.5 mb-1 space-y-1.5" aria-label="Affected elements">
      {shown.map((g, i) => (
        <li key={i} className="rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-2">
            <code className="text-[11px] text-ink truncate" title={g.target}>{g.target || 'element'}</code>
            {g.count > 1 && (
              <span className="shrink-0 text-[11px] font-semibold text-teal" title={`${g.count} elements with identical markup`}>
                ×{g.count} identical
              </span>
            )}
          </div>
          {g.html && <code className="block text-[11px] text-body truncate mt-0.5" title={g.html}>{g.html}</code>}
        </li>
      ))}
      {groups.length > shown.length && (
        <li className="text-[11px] text-body">+{groups.length - shown.length} more distinct element{groups.length - shown.length === 1 ? '' : 's'}</li>
      )}
    </ul>
  );
}

function mapViolationToCard(v) {
  return {
    title: getRuleTitle(v.id, v.help || v.description),
    detail: v.description || '',
    severity: v.impact || 'minor',
    wcag: wcagTagFrom(v.tags),
  };
}

// What Auto Fix already did for one issue (row.fixes[rule_id], from the DB).
function FixStatusLine({ fix }) {
  if (!fix) return null;
  const pr = fix.pr_url && (
    <a href={fix.pr_url} target="_blank" rel="noopener noreferrer" className="text-teal font-semibold hover:underline">
      PR #{fix.pr_url.split('/').pop()} ↗
    </a>
  );
  const [tone, text] =
    fix.pr_state === 'merged' ? ['text-sage', <>Fixed — {pr} merged</>]
    : fix.approval_status === 'rejected' ? ['text-coral', <>Fix {pr} rejected by the Approver</>]
    : fix.pr_state === 'closed' ? ['text-body', <>Fix {pr} closed without merging</>]
    : fix.pr_url ? ['text-ink', <>Fix in {pr} · waiting for an Approver</>]
    : ['text-coral', <>Auto Fix failed{fix.error ? `: ${fix.error}` : ''}</>];
  return <p className={`text-[11.5px] m-0 mt-1.5 px-1 ${tone}`}>{text}</p>;
}

export default function DetailsDrawer({ row, onClose, onOpenFullReport }) {
  const [copied, setCopied] = useState(false);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isOpen = !!row;

  // Dialog basics: focus Close on open, Escape closes, focus returns to the opener.
  useEffect(() => {
    if (!isOpen) return undefined;
    const prev = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current?.(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [isOpen]);

  if (!row) return null;

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(row.url || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const {
    url,
    score,
    passRate,
    violationCount,
    violations,
    violationsLoading,
    status,
  } = row;

  // Derive recommendation from score
  const recommendedStep =
    score >= 90
      ? 'Run a full manual keyboard-navigation check to confirm no focus-order issues remain.'
      : score >= 70
      ? 'Address the serious and critical violations first, then re-scan to confirm improvement.'
      : 'Engage an accessibility specialist to perform a comprehensive remediation audit before the next release.';

  const hasViolationDetail = Array.isArray(violations) && violations.length > 0;
  const noScanHistoryId = !violationsLoading && !hasViolationDetail && violationCount > 0 && violations !== null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/20 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer panel */}
      <div
        className="relative h-full w-full max-w-md bg-white flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-labelledby="details-drawer-title"
      >
        {/* Header */}
        <div className="p-5 border-b border-gray-100 flex items-center justify-between shrink-0">
          <h2 id="details-drawer-title" className="font-heading text-lg text-ink">Page Details</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="btn-ghost p-1.5 rounded-xl text-body hover:text-ink transition-colors"
            aria-label="Close drawer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex flex-col gap-5 flex-1">

          {/* URL */}
          <div>
            <p className="text-xs font-body font-medium text-body uppercase tracking-wide mb-1.5">
              URL
            </p>
            <div className="flex items-start gap-2 bg-gray-50 rounded-2xl border border-gray-100 px-3 py-2">
              <code className="flex-1 min-w-0 text-ink text-sm font-mono break-all">
                {url}
              </code>
              <button
                type="button"
                onClick={copyUrl}
                className="btn-ghost shrink-0 p-1 rounded-lg text-body hover:text-ink transition-colors"
                aria-label="Copy URL"
                title="Copy URL"
              >
                {copied ? <Check size={15} className="text-sage" /> : <Copy size={15} />}
              </button>
            </div>
          </div>

          {/* Score + Pass Rate row */}
          <div className="card flex items-center gap-5 p-4">
            <ScoreGauge score={score} size={80} />
            <div className="flex-1 min-w-0 space-y-1">
              <div>
                <p className="text-xs font-body font-medium text-body uppercase tracking-wide mb-0.5">
                  Accessibility Score
                </p>
                <p className="font-heading text-4xl text-ink leading-none">
                  {score}
                  <span className="text-base font-normal text-body ml-1">/100</span>
                </p>
              </div>
              {passRate != null && (
                <p className="text-sm text-body">
                  Pass rate: <span className="font-semibold text-ink">{passRate}%</span>
                </p>
              )}
            </div>
          </div>

          {/* Violations count */}
          <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-sm font-body font-medium text-body">
              Violations Found
            </span>
            <span className={`font-heading text-xl ${(violationCount ?? 0) > 0 ?'text-coral-700':'text-sage-700'}`}>
              {violationCount ?? 0}
            </span>
          </div>

          {/* Status */}
          <div className="flex items-center gap-3">
            <span className="text-sm font-body font-medium text-body">Status</span>
            <StatusBadge status={status} />
          </div>

          {/* Violation list */}
          {(violationCount ?? 0) > 0 && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="text-xs font-body font-medium text-body uppercase tracking-wide m-0">
                  Violations
                </p>
                {row.fixSlot}
              </div>

              {violationsLoading && (
                <div className="flex items-center gap-2 text-body text-sm py-4 justify-center">
                  <Loader2 size={15} className="animate-spin text-teal" />
                  Loading violation details…
                </div>
              )}

              {!violationsLoading && violations === null && (
                <div className="flex items-center gap-2 text-body text-xs py-2">
                  <AlertCircle size={14} className="text-amber-800 flex-shrink-0"/>
                  Violation detail unavailable — database not configured.
                </div>
              )}

              {!violationsLoading && hasViolationDetail && (
                <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
                  {violations.map((v, i) => {
                    const card = mapViolationToCard(v);
                    return (
                      <div key={v.id ? `${v.id}-${i}` : i}>
                        <IssueCard
                          title={card.title}
                          detail={card.detail}
                          severity={card.severity}
                          wcag={card.wcag}
                        />
                        <FixStatusLine fix={row.fixes?.[v.id]} />
                        <NodeGroups nodes={v.nodes} />
                      </div>
                    );
                  })}
                </div>
              )}

              {!violationsLoading && violations !== null && !hasViolationDetail && violationCount > 0 && (
                <p className="text-xs text-body py-2">
                  Violation data not yet available for this page.
                </p>
              )}
            </div>
          )}

          <AssistiveSummary assistive={row.assistive} />

          {/* Recommended Next Step */}
          <div className="rounded-2xl bg-teal/5 border border-teal/20 p-4">
            <p className="text-xs font-body font-medium text-teal uppercase tracking-wide mb-1.5">
              Recommended Next Step
            </p>
            <p className="text-sm font-body text-body leading-relaxed">
              {recommendedStep}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-gray-100 shrink-0">
          <button
            className="btn-primary w-full"
            onClick={onOpenFullReport}
            disabled={!onOpenFullReport}
          >
            Open Full Report
          </button>
        </div>
      </div>
    </div>
  );
}
