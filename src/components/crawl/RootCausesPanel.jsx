import { useCallback, useEffect, useState } from 'react';
import { Layers, Wrench, ExternalLink, ChevronDown, ChevronUp, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../../utils/api';
import { useAutoFixSupport, autoFixUnavailableReason } from '../../utils/autoFixSupport';
import { getRuleTitle, getRuleWho } from '../../config/axeFixGuidance';
import { trackJob } from '../../utils/jobs';

const IMPACT = { critical: 'text-coral-700 bg-coral/10', serious: 'text-amber-800 bg-amber/10', moderate: 'text-blue-700 bg-blue-50', minor: 'text-body bg-gray-100' };

function pathOf(url) {
  try { const u = new URL(url); return u.pathname === '/' ? u.hostname : u.pathname; } catch { return url; }
}

function FixState({ fix }) {
  if (!fix) return null;
  const [label, cls] = fix.pr_state === 'merged' && fix.still_live ? ['Merged, but still on the live site', 'text-amber-800 bg-amber/10']
    : fix.pr_state === 'merged' ? ['Fixed — merged', 'text-sage-700 bg-sage/10']
    : fix.pr_state === 'open' ? [fix.approval_status === 'changes_requested' ? 'Changes requested' : 'PR awaiting approval', 'text-amber-800 bg-amber/10']
    : fix.pr_state === 'closed' ? ['PR closed', 'text-body bg-gray-100']
    : fix.status === 'failed' ? ['Last fix failed', 'text-coral-700 bg-coral/10'] : [null, null];
  if (!label) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${cls}`}
      title={fix.still_live ? 'This crawl ran after the merge and still found the problem — the fix was merged into a branch the live site is not built from yet (for example a QA branch), or it is not deployed.' : undefined}>
      {label}
      {fix.pr_url && <a href={fix.pr_url} target="_blank" rel="noopener noreferrer" className="hover:underline inline-flex items-center gap-0.5"
        onClick={e => e.stopPropagation()}>#{fix.pr_url.split('/').pop()}<ExternalLink size={9} /></a>}
    </span>
  );
}

function Outcome({ result }) {
  if (result.error && !result.pr_url) {
    return <p className="text-xs text-coral-700 flex items-start gap-1.5 m-0" role="alert"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{result.error}</p>;
  }
  const checked = (result.pages_checked || []).filter(p => p.fixed !== null);
  const clean = checked.filter(p => p.fixed).length;
  return (
    <div className="text-xs space-y-1" role="status">
      <p className="text-sage-700 font-semibold flex items-center gap-1.5 m-0"><CheckCircle2 size={13} aria-hidden="true" />
        {result.duplicate ? 'A pull request for this root cause is already open.' : 'Fixed once at the source — one pull request for every affected page.'}
        {result.pr_url && <a href={result.pr_url} target="_blank" rel="noopener noreferrer" className="text-teal hover:underline inline-flex items-center gap-0.5">
          Open PR <ExternalLink size={10} /></a>}
      </p>
      {checked.length > 0 && (
        <p className="text-body">Re-scanned {checked.length} other affected page{checked.length !== 1 ? 's' : ''} against the patched build:
          <b className={clean === checked.length ? ' text-sage-700' : ' text-amber-800'}> {clean} of {checked.length} clean</b>.</p>
      )}
      {!result.duplicate && <p className="text-body">It now waits for an Approver in Fix History.</p>}
    </div>
  );
}

function RootCauseRow({ rc, crawlId, repoConnected, support, onFixed }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const unavailable = autoFixUnavailableReason(support, rc.rule_id, true);
  const hasOpenPr = rc.fix?.pr_state === 'open' || rc.fix?.pr_state === 'merged';

  async function fix() {
    setBusy(true); setResult(null);
    try {
      const data = await trackJob(`Fix at the source: ${getRuleTitle(rc.rule_id, rc.help)} (${rc.page_count} pages)`,
        apiFetch(`/api/crawl/${crawlId}/root-causes/${rc.id}/fix`, { method: 'POST' }).then(r => r.json()));
      setResult(data.ok ? data : { error: data.error || 'Auto Fix failed' });
      if (data.ok) onFixed();
    } catch (e) { setResult({ error: e.message }); } finally { setBusy(false); }
  }

  return (
    <li className="px-4 py-3 border-0 border-t border-solid border-gray-100">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-ink m-0" title={rc.help}>{getRuleTitle(rc.rule_id, rc.help)}</p>
            {rc.impact && <span className={`text-[11px] font-semibold uppercase px-1.5 py-0.5 rounded ${IMPACT[rc.impact] || IMPACT.minor}`}>{rc.impact}</span>}
            <FixState fix={rc.fix} />
          </div>
          {getRuleWho(rc.rule_id) && <p className="text-xs text-body mt-0.5 mb-0">{getRuleWho(rc.rule_id)}</p>}
          <p className="text-xs text-body mt-0.5 mb-0">
            <b className="text-ink">{rc.page_count} pages</b> · {rc.occurrences} element{rc.occurrences !== 1 ? 's' : ''} ·
            <span className="font-mono"> {rc.rule_id}</span>
          </p>
          <code className="block mt-1.5 text-[11px] bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-1.5 text-ink truncate" title={rc.html}>{rc.html}</code>
          <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
            className="mt-1.5 text-xs font-semibold text-teal hover:underline inline-flex items-center gap-1">
            {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />} {open ? 'Hide' : 'Show'} affected pages
          </button>
          {open && (
            <ul className="mt-1.5 grid sm:grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-body list-none pl-0">
              {rc.pages.map(u => <li key={u} className="truncate" title={u}>{pathOf(u)}</li>)}
              {rc.page_count > rc.pages.length && <li>…and {rc.page_count - rc.pages.length} more</li>}
            </ul>
          )}
        </div>
        <div className="shrink-0 text-right max-w-[260px]">
          {unavailable ? <p className="text-xs text-body m-0">{unavailable}</p>
            : !repoConnected ? <p className="text-xs text-body m-0">Connect this site’s repo under Connected Repos to fix it at the source.</p>
            : (
              <button type="button" onClick={fix} disabled={busy || hasOpenPr}
                className="btn-primary inline-flex items-center gap-1.5 disabled:opacity-50"
                title={hasOpenPr ? 'This root cause already has a pull request' : undefined}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Wrench size={14} />}
                {busy ? 'Fixing…' : `Fix once · ${rc.page_count} pages`}
              </button>
            )}
          {busy && <p className="text-[11px] text-body mt-1.5 mb-0">Finding the source, building, then re-scanning other affected pages — this takes a few minutes. You can leave this page — the bell at the top tells you when it’s done.</p>}
        </div>
      </div>
      {result && <div className="mt-3"><Outcome result={result} /></div>}
    </li>
  );
}

// Fix at the source: problems shared by many crawled pages, each traced to one
// piece of markup (a shared header, footer or component) and fixed with one PR.
// Shown only when markup really repeats across pages; fixing every page at
// once lives on "Fix these first".
export default function RootCausesPanel({ crawlId, isComplete }) {
  const [data, setData] = useState(null); // null = loading
  const [showAll, setShowAll] = useState(false);
  const support = useAutoFixSupport();

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/crawl/${crawlId}/root-causes`);
      const d = await res.json();
      setData(d.ok ? d : { error: d.error || 'Could not load root causes' });
    } catch { setData({ error: 'Could not load root causes' }); }
  }, [crawlId]);

  useEffect(() => { if (crawlId && isComplete) load(); }, [crawlId, isComplete, load]);

  if (!isComplete) return null;
  const list = data?.root_causes || [];
  if (data && !data.error && !list.length) return null; // nothing shared: nothing to fix once
  const shown = showAll ? list : list.slice(0, 5);
  const pagesHit = list.length ? Math.max(...list.map(r => r.page_count)) : 0;

  return (
    <section className="card overflow-hidden" aria-labelledby="root-causes-title">
      <div className="px-4 pt-3 pb-2.5 flex items-start gap-3">
        <span className="w-8 h-8 rounded-lg bg-iris-100 text-iris-700 flex items-center justify-center shrink-0" aria-hidden="true"><Layers size={16} /></span>
        <div>
          <h2 id="root-causes-title" className="font-heading font-semibold text-base text-ink m-0">Fix at the source</h2>
          <p className="text-xs text-body mt-0.5 mb-0">
            {data === null ? 'Tracing problems back to shared components…'
              : data.error ? data.error
              : <>{list.length} problem{list.length !== 1 ? 's' : ''} repeat across pages — up to <b className="text-ink">{pagesHit} of {data.scanned_pages}</b> pages from one piece of shared markup. Fix each once and every page is fixed.</>}
          </p>
        </div>
      </div>
      {data === null && <div className="px-4 pb-3"><div className="h-14 rounded-lg bg-gray-100 animate-pulse" /></div>}
      {list.length > 0 && (
        <ul className="list-none m-0 p-0">
          {shown.map(rc => (
            <RootCauseRow key={rc.id} rc={rc} crawlId={crawlId} repoConnected={rc.repo_connected ?? data.repo_connected} support={support} onFixed={load} />
          ))}
        </ul>
      )}
      {list.length > 5 && (
        <div className="px-4 py-2 border-0 border-t border-solid border-gray-100">
          <button type="button" onClick={() => setShowAll(s => !s)} className="text-xs font-semibold text-teal hover:underline">
            {showAll ? 'Show top 5' : `Show all ${list.length}`}
          </button>
        </div>
      )}
    </section>
  );
}
