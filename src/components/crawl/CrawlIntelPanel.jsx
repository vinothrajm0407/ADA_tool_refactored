import { apiFetch } from '../../utils/api';
import { useState, useEffect } from 'react';
import { AlertCircle } from 'lucide-react';
import { getRuleTitle } from '../../config/axeFixGuidance';

const SEVERITY_CONFIG = [
  { key: 'critical', label: 'Critical', color: '#dc2626' },
  { key: 'serious',  label: 'Serious',  color: '#ea580c' },
  { key: 'moderate', label: 'Moderate', color: '#2563eb' },
  { key: 'minor',    label: 'Minor',    color: '#8792a0' },
];

const PRINCIPLE_COLORS = {
  Perceivable:    '#16705f',
  Operable:       '#15803d',
  Understandable: '#d97706',
  Robust:         '#dc2626',
};

const PRINCIPLE_ORDER = ['Perceivable', 'Operable', 'Understandable', 'Robust'];

const formatRuleId = (id) => getRuleTitle(id);

// Compact AccessZen section: title row with a hint, then the content.
function SectionCard({ title, hint, children, bare }) {
  return (
    <section className={bare ? '' : 'card'}>
      <div className={`flex items-center gap-2 h-8 ${bare ? '' : 'px-3'}`}>
        <h3 className="font-heading font-semibold text-sm text-ink m-0">{title}</h3>
        {hint && <span className="text-xs text-body ml-auto truncate">{hint}</span>}
      </div>
      <div className={bare ? '' : 'px-3 pb-3'}>{children}</div>
    </section>
  );
}

function LoadingSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-2.5 py-1" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-4 rounded bg-gray-100 animate-pulse" />)}
    </div>
  );
}

function BarRow({ label, sub, count, max, color }) {
  const pct = max > 0 ? Math.round((count / max) * 100) : 0;
  return (
    <li className="py-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-ink truncate" title={label}>
          {label}{sub && <span className="font-normal text-body"> · {sub}</span>}
        </span>
        <span className="text-xs font-bold text-ink tabular-nums flex-shrink-0">{count}</span>
      </div>
      <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden mt-1" aria-hidden="true">
        <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
    </li>
  );
}

function EmptyState({ message = 'No data available' }) {
  return <p className="text-xs text-body m-0 py-2">{message}</p>;
}

// `tab` ('severity' | 'wcag' | 'issues') shows one section, for the crawl
// page's insights sidebar; without it all three sections render.
export default function CrawlIntelPanel({ crawlId, isComplete, tab }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!crawlId || !isComplete) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch(`/api/crawl/${crawlId}/intelligence`)
      .then(r => r.json())
      .then(json => {
        if (cancelled) return;
        if (json.ok) setData(json);
        else setError(json.message || json.error || 'Could not load intelligence data');
      })
      .catch(e => { if (!cancelled) setError(e.message || "Can't reach the server. Check your connection and try again."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [crawlId, isComplete]);

  if (!isComplete) return null;

  const severity = data?.severity_breakdown ?? null;
  const principles = data?.wcag_principles ?? null;
  const topIssues = data?.top_issue_types ?? [];
  const wcagCriteria = data?.wcag_breakdown ?? [];
  const hasViolations = severity && Object.values(severity).some(v => v > 0);

  const maxSeverity = severity ? Math.max(...SEVERITY_CONFIG.map(c => severity[c.key] ?? 0), 1) : 1;
  const maxPrinciple = principles ? Math.max(...PRINCIPLE_ORDER.map(p => principles[p] ?? 0), 1) : 1;
  const maxIssue = topIssues[0]?.count ?? 1;
  const show = (id) => !tab || tab === id;

  if (error) {
    return (
      <div className="card p-3 flex items-center gap-2 text-xs text-body">
        <AlertCircle size={14} className="text-amber-800 flex-shrink-0" aria-hidden="true" />
        Accessibility intelligence unavailable: {error}
      </div>
    );
  }

  return (
    <div className={tab ? 'space-y-3' : 'grid lg:grid-cols-3 gap-3 items-start'}>

      {/* Severity Distribution */}
      {show('severity') && (
        <SectionCard bare={!!tab} title="Severity" hint="affected elements">
          {loading ? <LoadingSkeleton rows={4} /> : !hasViolations ? (
            <EmptyState message="No violations found in this crawl." />
          ) : (
            <ul className="list-none m-0 p-0">
              {SEVERITY_CONFIG.map(cfg => (
                <BarRow key={cfg.key} label={cfg.label} count={severity[cfg.key] ?? 0} max={maxSeverity} color={cfg.color} />
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      {/* WCAG Principles */}
      {show('wcag') && (
        <SectionCard bare={!!tab} title="WCAG principles" hint="violations">
          {loading ? <LoadingSkeleton rows={4} /> : !principles || !Object.values(principles).some(v => v > 0) ? (
            <EmptyState message="No WCAG data available." />
          ) : (
            <>
              <ul className="list-none m-0 p-0">
                {PRINCIPLE_ORDER.map(p => (
                  <BarRow key={p} label={p} count={principles[p] ?? 0} max={maxPrinciple} color={PRINCIPLE_COLORS[p]} />
                ))}
              </ul>
              {wcagCriteria.length > 0 && (
                <div className="mt-2 pt-2 border-0 border-t border-solid border-gray-100">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-body m-0 mb-1">Top criteria</p>
                  <ul className="list-none m-0 p-0 space-y-0.5">
                    {wcagCriteria.slice(0, 5).map(c => (
                      <li key={c.criterion} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-ink" title={c.name}>
                          <span className="font-mono text-[11px] text-body mr-1.5">{c.criterion}</span>
                          {c.name}
                        </span>
                        <span className="font-semibold text-coral-700 tabular-nums flex-shrink-0">{c.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </SectionCard>
      )}

      {/* Top Issue Types */}
      {show('issues') && (
        <SectionCard bare={!!tab} title="Top issue types" hint="by occurrences">
          {loading ? <LoadingSkeleton rows={5} /> : topIssues.length === 0 ? (
            <EmptyState message="No violations found." />
          ) : (
            <ul className="list-none m-0 p-0">
              {topIssues.slice(0, 7).map(item => (
                <BarRow
                  key={item.rule_id}
                  label={formatRuleId(item.rule_id)}
                  sub={`${item.affected_pages} page${item.affected_pages !== 1 ? 's' : ''}`}
                  count={item.count}
                  max={maxIssue}
                  color="#e0766a"
                />
              ))}
            </ul>
          )}
        </SectionCard>
      )}

    </div>
  );
}
