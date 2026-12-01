import { useEffect, useRef, useState } from 'react';
import { Shield, Users, Clock, ExternalLink, Sparkles, Wand2, Loader2, CheckCircle2, XCircle, GitBranch, Info } from 'lucide-react';
import {
  getRuleFixTips, getRuleWhyMatters,
  getRuleEffort, getRuleImpactedUsers, getRuleCodePair, getRuleValidationSteps, getRuleTitle, getRuleWho,
} from '../../config/axeFixGuidance';
import { nsWcagTagToMeta, truncateHtml, P4_EFFORT, nsAutoFixKey } from './scanUtils';
import ScreenshotModal from './ScreenshotModal';
import { apiFetch } from '../../utils/api';
import { trackJob } from '../../utils/jobs';
import FixProof from '../ui/FixProof';
import { useAutoFixSupport, autoFixUnavailableReason } from '../../utils/autoFixSupport';
import { useApp } from '../../context/AppContext';

const AUTO_FIX_STEP_NAMES = ['Locate source', 'Generate fix', 'Validate patch', 'Run tests', 'Build', 'Re-scan', 'Proof', 'Push branch', 'Open PR', 'Auto-merge'];

// Self-contained Auto Fix button + progress + result — each instance owns its
// own run, so a per-violation control and several per-element controls on the
// same violation can all run independently. State lives in AppContext (keyed by
// sessionId + a hash of the element's HTML), not local useState, so an in-flight
// fetch's result still lands — and the finished state is still there — even if
// the user navigates away and back while it's running.
function AutoFixControl({ pageUrl, rule, node, sessionId, compact }) {
  const { scanSessions, updateSessionAutoFix } = useApp();
  const fixKey = nsAutoFixKey(rule.id, node?.html);
  const session = scanSessions.find(s => s.id === sessionId);
  const fix = session?.autoFixState?.[fixKey] || { status: 'idle', result: null };
  const unavailable = autoFixUnavailableReason(useAutoFixSupport(), rule.id, Boolean(node?.html));

  if (!pageUrl) return null;

  async function handleAutoFix() {
    updateSessionAutoFix(sessionId, fixKey, { status: 'running', result: null });
    let result;
    try {
      const data = await trackJob(`Fix: ${getRuleTitle(rule.id, rule.help)}`, apiFetch('/api/auto-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page_url: pageUrl, rule, node: node || {} }),
      }).then(r => r.json()));
      result = data.ok ? data : { status: 'failed', error: data.error || 'Auto-Fix failed', steps: [] };
    } catch {
      result = { status: 'failed', error: 'Could not reach the server', steps: [] };
    }
    updateSessionAutoFix(sessionId, fixKey, { status: 'done', result });
  }

  // Compact form: a one-line trigger/status for the collapsed row header, so
  // fixing a single-element violation doesn't require expanding the card and
  // scrolling to the Recommended Fix section first. Shares the same AppContext
  // state as the full control below, so opening the card afterward shows the
  // same in-progress or finished result rather than starting over.
  if (compact) {
    if (fix.status === 'idle' && unavailable) {
      return (
        <span title={unavailable} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-gray-500 bg-gray-100 flex-shrink-0">
          <Info size={11} aria-hidden="true" /> Manual fix
        </span>
      );
    }
    if (fix.status === 'idle') {
      return (
        <button type="button" onClick={(e) => { e.stopPropagation(); handleAutoFix(); }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-teal text-white hover:bg-teal/90 transition-colors flex-shrink-0">
          <Wand2 size={11} /> Fix
        </button>
      );
    }
    if (fix.status === 'running') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal flex-shrink-0">
          <Loader2 size={12} className="animate-spin" /> Fixing…
        </span>
      );
    }
    const result = fix.result;
    return result.status === 'verified' ? (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sage flex-shrink-0">
        <CheckCircle2 size={13} /> {result.merged ? 'Fixed & merged' : 'Fixed'}
      </span>
    ) : result.status === 'already_fixed' ? (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sage flex-shrink-0">
        <CheckCircle2 size={13} /> Already fixed
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-coral flex-shrink-0">
        <XCircle size={13} /> Failed
      </span>
    );
  }

  if (fix.status === 'idle' && unavailable) {
    return (
      <p className="m-0 inline-flex items-start gap-1.5 text-[11.5px] text-body bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-1.5">
        <Info size={13} className="text-gray-400 flex-shrink-0 mt-0.5" aria-hidden="true" /> {unavailable}
      </p>
    );
  }

  if (fix.status === 'idle') {
    return (
      <button type="button" onClick={handleAutoFix}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-teal text-white hover:bg-teal/90 transition-colors">
        <Wand2 size={13} /> Auto Fix
      </button>
    );
  }

  if (fix.status === 'running') {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-teal">
          <Loader2 size={13} className="animate-spin" /> Running Auto Fix…
        </span>
        <div className="flex flex-wrap gap-1.5">
          {AUTO_FIX_STEP_NAMES.map(name => (
            <span key={name} className="text-[10.5px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-400">
              {name}
            </span>
          ))}
        </div>
      </div>
    );
  }

  // done
  const result = fix.result;
  return (
    <div className="flex flex-col gap-2">
      {result.status === 'verified' ? (
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-sage">
          <CheckCircle2 size={14} /> {result.merged ? 'Fix Verified & Merged' : 'Fix Verified'}
        </span>
      ) : result.status === 'already_fixed' ? (
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-sage">
          <CheckCircle2 size={14} /> Already Fixed
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-coral">
          <XCircle size={14} /> Auto Fix Failed
        </span>
      )}
      {(result.steps || []).length > 0 && (
        <div className="flex flex-col gap-1">
          {result.steps.map((s, i) => (
            <div key={i} className="flex items-center gap-1.5 text-[11.5px]">
              {s.ok ? <CheckCircle2 size={11} className="text-sage flex-shrink-0" /> : <XCircle size={11} className="text-coral flex-shrink-0" />}
              <span className="text-body">{s.name}</span>
              {s.detail && <span className="text-gray-400 truncate">— {s.detail}</span>}
            </div>
          ))}
        </div>
      )}
      {result.status === 'verified' && result.pr_url && (
        <a href={result.pr_url} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-teal hover:underline w-fit">
          <GitBranch size={12} /> {result.merged ? 'View merged Pull Request' : 'View Pull Request'}
        </a>
      )}
      {result.status === 'verified' && !result.pr_url && result.branch_url && (
        <a href={result.branch_url} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-teal hover:underline w-fit">
          <GitBranch size={12} /> View branch
        </a>
      )}
      {result.status === 'verified' && <FixProof proof={result.proof} />}
      {result.status !== 'verified' && result.error && (
        <p className="text-[11.5px] text-coral m-0">{result.error}</p>
      )}
      <button type="button" onClick={handleAutoFix}
        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-teal hover:underline w-fit">
        <Wand2 size={11} /> Run again
      </button>
    </div>
  );
}

// Runs Auto-Fix across every affected element in a single clone/build/PR pass
// (see run_auto_fix_batch on the backend) and tracks a per-element result so a
// violation with many nodes doesn't need N separate clicks — or N separate
// PRs. State lives in AppContext (see AutoFixControl above), so progress is
// still there if the user navigates away and back while it's running.
function FixAllControl({ pageUrl, rule, nodes, sessionId, compact }) {
  const { scanSessions, updateSessionAutoFix } = useApp();
  const fixAllKey = `fixall::${rule.id}`;
  const session = scanSessions.find(s => s.id === sessionId);
  const fixAll = session?.autoFixState?.[fixAllKey] || { status: 'idle', results: [] };
  const [expandedIdx, setExpandedIdx] = useState(null);
  const unavailable = autoFixUnavailableReason(useAutoFixSupport(), rule.id, nodes.some(n => n?.html));

  if (!pageUrl || nodes.length < 2) return null;

  // One element flagged as an outlier (retrying just that one) still goes
  // through the single-element endpoint — no need to re-batch every element
  // again just to fix the one that failed.
  async function retryOne(i) {
    const next = [...fixAll.results];
    next[i] = { status: 'running' };
    updateSessionAutoFix(sessionId, fixAllKey, { status: 'running', results: [...next] });
    try {
      const res = await apiFetch('/api/auto-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page_url: pageUrl, rule, node: nodes[i] || {} }),
      });
      const data = await res.json();
      next[i] = data.ok ? data : { status: 'failed', error: data.error || 'Auto-Fix failed' };
    } catch {
      next[i] = { status: 'failed', error: 'Could not reach the server' };
    }
    updateSessionAutoFix(sessionId, fixAllKey, { status: 'done', results: [...next] });
  }

  async function handleFixAll() {
    updateSessionAutoFix(sessionId, fixAllKey, { status: 'running', results: nodes.map(() => ({ status: 'running' })) });
    let batch;
    try {
      const data = await trackJob(`Fix ${nodes.length}: ${getRuleTitle(rule.id, rule.help)}`, apiFetch('/api/auto-fix-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page_url: pageUrl, rule, nodes }),
      }).then(r => r.json()));
      batch = data.ok ? data : { status: 'failed', error: data.error || 'Auto-Fix failed', results: [] };
    } catch {
      batch = { status: 'failed', error: 'Could not reach the server', results: [] };
    }
    // Per-element rows share the one PR/branch/steps the batch produced —
    // only status/file/line/error differ per element (see run_auto_fix_batch).
    const shared = { steps: batch.steps, pr_url: batch.pr_url, branch_url: batch.branch_url, merged: batch.merged };
    const next = nodes.map((_, i) => {
      const r = (batch.results || [])[i] || { status: 'failed', error: batch.error || 'Auto-Fix failed' };
      if (r.status === 'patched') return { ...shared, status: 'verified', file_path: r.file_path, line_no: r.line_no, proof: r.proof };
      if (r.status === 'already_fixed') return { ...shared, status: 'already_fixed', file_path: r.file_path, line_no: r.line_no };
      return { status: 'failed', error: r.error };
    });
    updateSessionAutoFix(sessionId, fixAllKey, { status: 'done', results: next });
  }

  // Compact form for the collapsed row header — see AutoFixControl's compact
  // branch above for why this shares state with the full control instead of
  // tracking its own.
  if (compact) {
    if (fixAll.status === 'idle' && unavailable) {
      return (
        <span title={unavailable} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-gray-500 bg-gray-100 flex-shrink-0">
          <Info size={11} aria-hidden="true" /> Manual fix
        </span>
      );
    }
    if (fixAll.status === 'idle') {
      return (
        <button type="button" onClick={(e) => { e.stopPropagation(); handleFixAll(); }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-teal text-white hover:bg-teal/90 transition-colors flex-shrink-0">
          <Wand2 size={11} /> Auto Fix
        </button>
      );
    }
    const results = fixAll.results;
    const verifiedCount = results.filter(r => r.status === 'verified' || r.status === 'already_fixed').length;
    return fixAll.status === 'running' ? (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal flex-shrink-0">
        <Loader2 size={12} className="animate-spin" /> Fixing…
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sage flex-shrink-0">
        <CheckCircle2 size={13} /> {verifiedCount}/{nodes.length} fixed
      </span>
    );
  }

  if (fixAll.status === 'idle' && unavailable) {
    return (
      <p className="m-0 inline-flex items-start gap-1.5 text-[11.5px] text-body bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-1.5">
        <Info size={13} className="text-gray-400 flex-shrink-0 mt-0.5" aria-hidden="true" /> {unavailable}
      </p>
    );
  }

  if (fixAll.status === 'idle') {
    return (
      <button type="button" onClick={handleFixAll}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-teal text-white hover:bg-teal/90 transition-colors w-fit">
        <Wand2 size={13} /> Auto Fix
      </button>
    );
  }

  const results = fixAll.results;
  const verifiedCount = results.filter(r => r.status === 'verified' || r.status === 'already_fixed').length;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] font-semibold text-teal">
        {fixAll.status === 'running'
          ? <><Loader2 size={13} className="inline animate-spin mr-1.5" />Fixing elements…</>
          : `${verifiedCount} of ${nodes.length} fixed`}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {results.map((r, i) => {
          const hasDetail = r.status === 'verified' || r.status === 'already_fixed' || r.status === 'failed';
          return (
            <button
              key={i}
              type="button"
              disabled={!hasDetail}
              onClick={() => setExpandedIdx(prev => prev === i ? null : i)}
              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full transition-colors ${
                hasDetail ? 'cursor-pointer' : 'cursor-default'
              } ${
                r.status === 'verified' || r.status === 'already_fixed'
                  ? `bg-sage/10 text-sage ${expandedIdx === i ? 'ring-1 ring-sage/40' : ''}`
                  : r.status === 'failed'
                  ? `bg-coral/10 text-coral ${expandedIdx === i ? 'ring-1 ring-coral/40' : ''}`
                  : 'bg-gray-100 text-gray-400'
              }`}
            >
              {r.status === 'running' && <Loader2 size={10} className="animate-spin" />}
              {(r.status === 'verified' || r.status === 'already_fixed') && <CheckCircle2 size={10} />}
              {r.status === 'failed' && <XCircle size={10} />}
              #{i + 1}
            </button>
          );
        })}
      </div>
      {fixAll.status === 'done' && (() => {
        // Summary for the whole batch — same PR/steps a single-element fix shows,
        // without having to click an element first. Retried elements may have
        // their own PR, hence the de-dupe.
        const ok = results.filter(r => r.status === 'verified' || r.status === 'already_fixed');
        const prs = [...new Set(ok.map(r => r.pr_url).filter(Boolean))];
        const branches = prs.length ? [] : [...new Set(ok.map(r => r.branch_url).filter(Boolean))];
        const steps = (ok.find(r => (r.steps || []).length) || {}).steps || [];
        const proofIdx = results.map((r, i) => (r.proof ? `#${i + 1}` : null)).filter(Boolean);
        const proofCount = proofIdx.length;
        if (!ok.length) return null;
        return (
          <div className="flex flex-col gap-1.5 bg-gray-50 border border-gray-100 rounded-lg px-3 py-2.5">
            <p className="text-[11.5px] font-semibold text-ink m-0">
              {ok.some(r => r.merged) ? 'Fix Verified & Merged' : 'Fix Verified'} — {ok.length} element{ok.length === 1 ? '' : 's'} in {prs.length > 1 ? `${prs.length} pull requests` : 'one pull request'}
            </p>
            {steps.length > 0 && (
              <div className="flex flex-col gap-1">
                {steps.map((s, j) => (
                  <div key={j} className="flex items-center gap-1.5 text-[11px]">
                    {s.ok ? <CheckCircle2 size={10} className="text-sage flex-shrink-0" /> : <XCircle size={10} className="text-coral flex-shrink-0" />}
                    <span className="text-body">{s.name}</span>
                    {s.detail && <span className="text-gray-400 truncate">— {s.detail}</span>}
                  </div>
                ))}
              </div>
            )}
            {prs.map(url => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-teal hover:underline w-fit">
                <GitBranch size={11} /> {ok.some(r => r.merged && r.pr_url === url) ? 'View merged Pull Request' : 'View Pull Request'}
              </a>
            ))}
            {branches.map(url => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-teal hover:underline w-fit">
                <GitBranch size={11} /> View branch
              </a>
            ))}
            {!prs.length && !branches.length && (
              <p className="text-[11px] text-body m-0">No new pull request — these elements were already fixed by an open PR or by the source.</p>
            )}
            <p className="text-[11px] text-gray-400 m-0">
              {proofCount
                ? `Before/after screenshots + screen-reader proof: click ${proofIdx.join(', ')} above.`
                : 'Click an element # above for its file and line.'}
            </p>
          </div>
        );
      })()}
      {expandedIdx !== null && results[expandedIdx] && (
        <div className="flex flex-col gap-1.5 bg-gray-50 border border-gray-100 rounded-lg px-3 py-2.5">
          <p className="text-[11.5px] font-semibold text-ink m-0">
            #{expandedIdx + 1} — {results[expandedIdx].status === 'already_fixed' ? 'Already Fixed' : results[expandedIdx].status === 'verified' ? (results[expandedIdx].merged ? 'Fix Verified & Merged' : 'Fix Verified') : 'Failed'}
          </p>
          {results[expandedIdx].file_path && (
            <p className="text-[11px] text-body m-0">
              File: <code className="font-mono bg-white px-1 rounded">{results[expandedIdx].file_path}{results[expandedIdx].line_no ? `:${results[expandedIdx].line_no}` : ''}</code>
            </p>
          )}
          {(results[expandedIdx].steps || []).length > 0 && (
            <div className="flex flex-col gap-1">
              {results[expandedIdx].steps.map((s, j) => (
                <div key={j} className="flex items-center gap-1.5 text-[11px]">
                  {s.ok ? <CheckCircle2 size={10} className="text-sage flex-shrink-0" /> : <XCircle size={10} className="text-coral flex-shrink-0" />}
                  <span className="text-body">{s.name}</span>
                  {s.detail && <span className="text-gray-400 truncate">— {s.detail}</span>}
                </div>
              ))}
            </div>
          )}
          {results[expandedIdx].status === 'verified' && results[expandedIdx].pr_url && (
            <a href={results[expandedIdx].pr_url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-teal hover:underline w-fit">
              <GitBranch size={11} /> {results[expandedIdx].merged ? 'View merged Pull Request' : 'View Pull Request'}
            </a>
          )}
          {results[expandedIdx].status === 'verified' && !results[expandedIdx].pr_url && results[expandedIdx].branch_url && (
            <a href={results[expandedIdx].branch_url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-teal hover:underline w-fit">
              <GitBranch size={11} /> View branch
            </a>
          )}
          {results[expandedIdx].status === 'verified' && <FixProof proof={results[expandedIdx].proof} />}
          {results[expandedIdx].status === 'failed' && results[expandedIdx].error && (
            <p className="text-[11px] text-coral m-0">{results[expandedIdx].error}</p>
          )}
        </div>
      )}
      {fixAll.status === 'done' && results.some(r => r.status === 'failed') && (
        <div className="flex flex-col gap-1 mt-1">
          {results.map((r, i) => r.status === 'failed' && (
            <div key={i} className="flex items-center justify-between gap-3 text-[11.5px] bg-coral/[0.06] border border-coral/20 rounded-lg px-2.5 py-1.5">
              <span className="text-coral min-w-0">
                <strong>#{i + 1}</strong> — {r.error || 'Auto-Fix failed'}
              </span>
              <button type="button" onClick={() => retryOne(i)}
                className="inline-flex items-center gap-1 text-teal font-medium hover:underline flex-shrink-0">
                <Wand2 size={10} /> Retry
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const copyBtnBase = 'border rounded font-semibold whitespace-nowrap flex-shrink-0 cursor-pointer transition-colors';
const copyBtnIdle ='border-gray-200 bg-white text-body hover:border-teal hover:text-ink';
const copyBtnDone = 'text-sage border-sage bg-transparent';

const EFFORT_META = {
  quick:       { label: 'Quick Fix',   desc: '< 30 min',  cls: 'text-sage bg-sage/10 border border-sage/20' },
  moderate:    { label: 'Moderate',    desc: '1–4 hours', cls: 'text-amber bg-amber/10 border border-amber/20' },
  significant: { label: 'Significant', desc: '1–2 days',  cls: 'text-coral bg-coral/10 border border-coral/20' },
};

function RecommendedFixCard({ violation, wcagMeta, pageUrl, sessionId }) {
  const [checkedSteps, setCheckedSteps] = useState(new Set());
  const [copied, setCopied] = useState({});

  const ruleId = violation.id || '';
  const tips = getRuleFixTips(ruleId);
  const codePair = getRuleCodePair(ruleId);
  const effort = getRuleEffort(ruleId);
  const impactedUsers = getRuleImpactedUsers(ruleId, violation.impact);
  const validationSteps = getRuleValidationSteps(ruleId);
  const whyMatters = getRuleWhyMatters(ruleId, violation.impact);
  const effortInfo = EFFORT_META[effort] || EFFORT_META.quick;

  const copyText = (key, text) => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(prev => ({ ...prev, [key]: true }));
      setTimeout(() => setCopied(prev => { const n = { ...prev }; delete n[key]; return n; }), 2000);
    });
  };

  const toggleStep = (i) =>
    setCheckedSteps(prev => { const n = new Set(prev); n.has(i) ? n.delete(i) : n.add(i); return n; });

  return (
    <div className="rounded-xl border border-teal/20 bg-white overflow-hidden shadow-[0_1px_6px_rgba(0,0,0,0.06)]">

      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-teal/10 bg-teal/[0.03]">
        <div className="flex items-center gap-1.5">
          <Sparkles size={13} className="text-teal flex-shrink-0" />
          <span className="text-[12.5px] font-semibold text-ink">Recommended Fix</span>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap justify-end">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${effortInfo.cls}`}>
            <Clock size={9} />
            {effortInfo.label} · {effortInfo.desc}
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sage whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-sage inline-block flex-shrink-0" />
            High confidence
          </span>
        </div>
      </div>

      {/* ── Compliance + Impact row ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-gray-100 border-b border-gray-100">
        <div className="flex items-center gap-2 px-4 py-2">
          <Shield size={12} className="text-teal flex-shrink-0" />
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            {wcagMeta ? (
              <>
                <span className="text-[11.5px] font-semibold text-teal whitespace-nowrap">WCAG {wcagMeta.criterion}</span>
                {wcagMeta.name && <span className="text-[11px] text-body truncate">· {wcagMeta.name}</span>}
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full whitespace-nowrap ${wcagMeta.level === 'AA' ? 'bg-teal/10 text-teal' : 'bg-sage/10 text-sage'}`}>
                  Level {wcagMeta.level}
                </span>
              </>
            ) : (
              <span className="text-[11px] text-body">WCAG 2.2 AA</span>
            )}
          </div>
        </div>
        <div className="flex items-start gap-2 px-4 py-2">
          <Users size={12} className="text-body flex-shrink-0 mt-0.5"/>
          <div className="flex flex-wrap gap-1">
            {impactedUsers.map(u => (
              <span key={u} className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-gray-100 text-body whitespace-nowrap">
                {u}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* ── Root cause ── */}
      <div className="px-4 py-3 border-b border-gray-100">
        <p className="text-[12.5px] text-body leading-relaxed m-0">{whyMatters}</p>
      </div>

      {/* ── Before / After code ── */}
      {codePair ? (
        <div className="px-4 py-3 border-b border-gray-100">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-coral/70 flex-shrink-0" />
                <span className="text-[10px] font-bold uppercase tracking-widest text-coral/80">Before</span>
              </div>
              <pre className="m-0 text-[11px] px-3 py-2.5 bg-coral/[0.05] border border-coral/15 rounded-lg text-ink overflow-x-auto whitespace-pre leading-relaxed font-mono">
                {codePair.before}
              </pre>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal flex-shrink-0" />
                  <span className="text-[10px] font-bold uppercase tracking-widest text-teal">After</span>
                </div>
                <button type="button"
                  onClick={() => copyText('code', codePair.after)}
                  className={`${copyBtnBase} px-2 py-0.5 text-[10px] ${copied['code'] ? copyBtnDone : copyBtnIdle}`}>
                  {copied['code'] ? '✓ Copied' : '⧉ Copy'}
                </button>
              </div>
              <pre className="m-0 text-[11px] px-3 py-2.5 bg-teal/[0.05] border border-teal/15 rounded-lg text-ink overflow-x-auto whitespace-pre leading-relaxed font-mono">
                {codePair.after}
              </pre>
            </div>
          </div>
          {tips.length > 0 && (
            <ul className="mt-2.5 mb-0 pl-3.5 space-y-1 text-[11.5px] text-body leading-snug">
              {tips.map(tip => <li key={tip}>{tip}</li>)}
            </ul>
          )}
        </div>
      ) : tips.length > 0 && (
        <div className="px-4 py-3 border-b border-gray-100">
          <ul className="m-0 pl-3.5 space-y-1.5 text-[12.5px] text-body leading-snug">
            {tips.map(tip => <li key={tip}>{tip}</li>)}
          </ul>
        </div>
      )}

      {/* ── Validation checklist ── */}
      {validationSteps.length > 0 && (
        <div className="px-4 py-3 border-b border-gray-100">
          <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-2 mt-0">
            Validation Checklist
          </p>
          <div className="flex flex-col gap-2">
            {validationSteps.map((step, i) => (
              <button key={i} type="button" onClick={() => toggleStep(i)}
                className="flex items-center gap-2.5 text-left cursor-pointer bg-transparent border-0 p-0 font-[inherit] group">
                <span className={`w-4 h-4 rounded flex-shrink-0 border-2 flex items-center justify-center transition-colors ${
                  checkedSteps.has(i)
                    ? 'bg-teal border-teal'
                    :'border-gray-300 group-hover:border-teal/60'
                }`}>
                  {checkedSteps.has(i) && (
                    <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 10 10" fill="none">
                      <path d="M1.5 5l2.5 2.5L8.5 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                <span className={`text-[12px] leading-snug transition-colors ${
                  checkedSteps.has(i) ?'line-through text-gray-400':'text-body'
                }`}>
                  {step}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Auto Fix — one control regardless of how many elements this
          violation has. FixAllControl batches every element into a single
          PR (see run_auto_fix_batch) and returns null itself when there's
          fewer than 2, so exactly one of these two ever renders. ── */}
      {pageUrl && (violation.nodes?.length ?? 0) >= 2 ? (
        <div className="px-4 py-3 border-b border-gray-100">
          <FixAllControl pageUrl={pageUrl} rule={violation} nodes={violation.nodes} sessionId={sessionId} />
        </div>
      ) : pageUrl && (
        <div className="px-4 py-3 border-b border-gray-100">
          <AutoFixControl pageUrl={pageUrl} rule={violation} node={violation.nodes?.[0]} sessionId={sessionId} />
        </div>
      )}

      {/* ── Action row ── */}
      <div className="flex items-center gap-3 px-4 py-2 bg-gray-50/70">
        {tips.length > 0 && (
          <button type="button"
            onClick={() => copyText('fix', tips.join('\n'))}
            className={`${copyBtnBase} px-2.5 py-1 text-[11px] ${copied['fix'] ? copyBtnDone : copyBtnIdle}`}>
            {copied['fix'] ? '✓ Copied' : '⧉ Copy Guidance'}
          </button>
        )}
        {violation.helpUrl && (
          <a href={violation.helpUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-teal hover:underline whitespace-nowrap">
            <ExternalLink size={10} />
            WCAG Reference
          </a>
        )}
      </div>

    </div>
  );
}

export default function ViolationRow({ violation, pageUrl, sessionId }) {
  const [expanded, setExpanded] = useState(false);
  const [copiedNode, setCopiedNode] = useState(null);
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  const [showAllNodes, setShowAllNodes] = useState(false);
  const rowRef = useRef(null);

  // "How to fix" in the Fix all bar: open this issue and bring it into view.
  useEffect(() => {
    const open = e => {
      if (e.detail !== violation.id) return;
      setExpanded(true);
      setTimeout(() => rowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    };
    window.addEventListener('ns-open-rule', open);
    return () => window.removeEventListener('ns-open-rule', open);
  }, [violation.id]);

  const impact = (violation.impact ?? 'minor').toLowerCase();
  const impactConfig = {
    critical: { badge: 'bg-coral/10 text-coral border border-coral/20',               dot: 'bg-coral',       sublabel: 'High Risk',   sublabelCls: 'text-coral/60' },
    serious:  { badge: 'bg-terracotta/10 text-terracotta border border-terracotta/20', dot: 'bg-terracotta',  sublabel: 'Medium Risk', sublabelCls: 'text-terracotta/60' },
    moderate: { badge: 'bg-amber/10 text-amber border border-amber/20',                dot: 'bg-amber',       sublabel: 'Low Risk',    sublabelCls: 'text-amber/60' },
    minor:    { badge: 'bg-sage/10 text-sage border border-sage/20',                   dot: 'bg-sage',        sublabel: 'Info',        sublabelCls: 'text-sage/60' },
  }[impact] ?? { badge: 'bg-gray-100 text-gray-600 border border-gray-200', dot: 'bg-gray-400', sublabel: '', sublabelCls: '' };

  const wcag = nsWcagTagToMeta(violation.tags);
  const nodes = violation.nodes ?? [];
  const hasScreenshot = typeof violation.screenshot === 'string' && violation.screenshot.trim().length > 0;
  const screenshotType = (typeof violation.screenshotType === 'string' && violation.screenshotType.trim()) || 'image/jpeg';

  const copyNode = (text, ni) => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedNode(ni);
      setTimeout(() => setCopiedNode(null), 2000);
    });
  };

  return (
    <div ref={rowRef} className="border border-solid border-gray-200 rounded-xl overflow-hidden bg-white hover:border-teal/40 hover:shadow-soft transition-all">

      {/* Header (always visible) — two sibling buttons, not nested: the left
          one toggles expand, the right one (when collapsed) is the compact
          Fix/Fix All trigger so a single-element or multi-element violation
          can be fixed in one click without expanding the card first. */}
      <div className="w-full flex items-center gap-3 px-4 py-2.5 bg-white hover:bg-gray-50/80 transition-colors">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          className="flex-1 min-w-0 flex items-start gap-3 text-left"
        >
          <span className={`mt-[16px] w-2 h-2 rounded-full flex-shrink-0 ${impactConfig.dot}`} />
          <div className="flex-1 min-w-0 py-0.5">
            <div className="flex items-center gap-1.5 flex-wrap mb-1">
              <span className={`inline-flex items-center text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${impactConfig.badge}`}>
                {impact.charAt(0).toUpperCase() + impact.slice(1)}
                {impactConfig.sublabel && (
                  <span className={`ml-1 font-normal normal-case ${impactConfig.sublabelCls}`}>· {impactConfig.sublabel}</span>
                )}
              </span>
              {wcag && (
                <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-teal/10 text-teal border border-teal/20">
                  WCAG {wcag.criterion} {wcag.level}
                </span>
              )}
              {P4_EFFORT[violation.id] && (
                <span className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full border ${
                  P4_EFFORT[violation.id] === 'Quick'    ? 'bg-sage/10 text-sage border-sage/20' :
                  P4_EFFORT[violation.id] === 'Moderate' ? 'bg-amber/10 text-amber border-amber/20' :
                  'bg-coral/10 text-coral border-coral/20'
                }`}>{P4_EFFORT[violation.id]} Fix</span>
              )}
            </div>
            <p className="text-sm font-semibold text-ink leading-snug">{getRuleTitle(violation.id, violation.help || violation.description)}</p>
            {getRuleWho(violation.id) && <p className="text-[12px] text-body mt-0.5 mb-0">{getRuleWho(violation.id)}</p>}
            <p className="text-[11px] font-mono text-body mt-0.5" title={violation.help}>{violation.id}</p>
          </div>
        </button>
        <div className="flex items-center gap-2.5 flex-shrink-0">
          {!expanded && pageUrl && (
            nodes.length > 1 ? (
              <FixAllControl pageUrl={pageUrl} rule={violation} nodes={nodes} sessionId={sessionId} compact />
            ) : (
              <AutoFixControl pageUrl={pageUrl} rule={violation} node={nodes[0]} sessionId={sessionId} compact />
            )
          )}
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse details' : 'Expand details'}
            className="flex items-center gap-2 text-body hover:text-ink"
          >
            <span className="text-xs whitespace-nowrap">
              {nodes.length} element{nodes.length !== 1 ? 's' : ''}
            </span>
            <span className={`text-xs transition-transform duration-200 ${expanded ?'rotate-180':''}`}>▼</span>
          </button>
        </div>
      </div>

      {/* Expanded body */}
      {expanded && (
        <div className="border-t border-gray-100 bg-gray-50/50 px-4 pb-5 pt-4 space-y-4">

          {hasScreenshot && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setScreenshotOpen(true); }}
              className="px-3.5 py-2 bg-coral/[0.12] text-[#b91c1c] border border-coral/30 rounded-lg text-[13px] font-medium cursor-pointer hover:bg-coral/[0.18] transition-colors"
            >
              View screenshot
            </button>
          )}

          <RecommendedFixCard violation={violation} wcagMeta={wcag} pageUrl={pageUrl} sessionId={sessionId} />

          {/* Affected elements */}
          {nodes.length > 0 && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-body m-0 mb-2">
                Affected Elements <span className="font-normal normal-case tracking-normal">({nodes.length})</span>
              </p>
              <div className="space-y-2">
                {nodes.slice(0, showAllNodes ? nodes.length : 3).map((node, ni) => (
                  <div key={ni}>
                    {node.failureSummary && (
                      <p className="text-[11px] text-amber mb-1">
                        {node.failureSummary.replace(/^Fix (?:all|any|one) of the following:\s*/i, '').trim()}
                      </p>
                    )}
                    <div className="relative group">
                      <pre className="text-xs bg-gray-900 text-emerald-300 rounded-lg px-3 py-2.5 overflow-x-auto whitespace-pre-wrap break-all font-mono leading-relaxed max-h-24 m-0">
                        {truncateHtml(node.html)}
                      </pre>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); copyNode(node.html || '', ni); }}
                        className="absolute top-1.5 right-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/10 text-gray-300 hover:bg-white/20 transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                      >
                        {copiedNode === ni ? '✓ Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                ))}
                {nodes.length > 3 && (
                  <button type="button" onClick={() => setShowAllNodes(v => !v)}
                    className="text-xs font-medium text-teal hover:underline">
                    {showAllNodes ? 'Show fewer elements' : `Show ${nodes.length - 3} more element${nodes.length - 3 !== 1 ? 's' : ''}`}
                  </button>
                )}
              </div>
            </div>
          )}

        </div>
      )}

      {screenshotOpen && hasScreenshot && (
        <ScreenshotModal
          src={`data:${screenshotType};base64,${violation.screenshot.trim()}`}
          title={`${violation.id || 'Violation'} – screenshot`}
          onClose={() => setScreenshotOpen(false)}
        />
      )}
    </div>
  );
}
