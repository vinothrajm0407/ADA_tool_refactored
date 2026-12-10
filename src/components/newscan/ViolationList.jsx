import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Shield, Users, Clock, ExternalLink, Wand2, Loader2, CheckCircle2, XCircle, GitBranch, Info, Check, Copy, X, ChevronDown } from 'lucide-react';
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

const SECTION_LABEL = 'text-[11px] font-bold uppercase tracking-widest text-body m-0 mb-1.5';
const PANEL = 'rounded-lg bg-white border border-solid border-gray-200 p-3';
const SMALL_BTN = 'inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-solid text-xs font-semibold whitespace-nowrap flex-shrink-0 cursor-pointer transition-colors';
const SMALL_BTN_IDLE = 'border-gray-300 bg-white text-ink hover:border-teal hover:text-teal';
const SMALL_BTN_DONE = 'border-sage text-sage-700 bg-sage/10';
const COMPACT_FIX_BTN = 'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-teal text-white hover:bg-teal/90 transition-colors flex-shrink-0';
const MANUAL_CHIP = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-gray-500 bg-gray-100 flex-shrink-0';

// Fix state lives in the scan session (survives navigating away). Cards shown
// outside a scan session (Assistive Testing) keep it in their ViolationRow instead.
const LocalFixState = createContext(null);
function useFixState(sessionId, key, idle) {
  const { scanSessions, updateSessionAutoFix } = useApp();
  const local = useContext(LocalFixState);
  const session = sessionId && scanSessions.find(s => s.id === sessionId);
  if (session || !local) return [session?.autoFixState?.[key] || idle, v => updateSessionAutoFix(sessionId, key, v)];
  return [local.state[key] || idle, v => local.set(prev => ({ ...prev, [key]: v }))];
}

function StepList({ steps }) {
  return (
    <ul className="list-none m-0 p-0 space-y-1">
      {steps.map((s, i) => (
        <li key={i} className="flex items-center gap-1.5 text-xs">
          {s.ok ? <CheckCircle2 size={12} className="text-sage flex-shrink-0" /> : <XCircle size={12} className="text-coral-700 flex-shrink-0" />}
          <span className="text-ink">{s.name}</span>
          {s.detail && <span className="text-body truncate">· {s.detail}</span>}
        </li>
      ))}
    </ul>
  );
}

// Shown while a fix runs. The backend reports no live progress, so the steps
// are listed for orientation only (none is marked as done).
function AutoFixProgress({ label = 'Running Auto Fix…' }) {
  return (
    <div className="w-full rounded-lg border border-solid border-teal/25 bg-teal/[0.05] px-3 py-2" role="status" aria-live="polite">
      <p className="flex items-center gap-2 text-sm font-semibold text-teal m-0">
        <Loader2 size={14} className="animate-spin" /> {label}
      </p>
      <div className="flex flex-wrap gap-1 mt-1.5">
        {AUTO_FIX_STEP_NAMES.map(name => (
          <span key={name} className="text-[11px] px-2 h-5 inline-flex items-center rounded-full bg-gray-100 text-gray-500">{name}</span>
        ))}
      </div>
    </div>
  );
}

// Self-contained Auto Fix button + progress + result — each instance owns its
// own run, so a per-violation control and several per-element controls on the
// same violation can all run independently. State lives in AppContext (keyed by
// sessionId + a hash of the element's HTML), not local useState, so an in-flight
// fetch's result still lands — and the finished state is still there — even if
// the user navigates away and back while it's running.
function AutoFixControl({ pageUrl, rule, node, sessionId, compact }) {
  const fixKey = nsAutoFixKey(rule.id, node?.html);
  const [fix, setFix] = useFixState(sessionId, fixKey, { status: 'idle', result: null });
  const unavailable = autoFixUnavailableReason(useAutoFixSupport(), rule.id, Boolean(node?.html));

  if (!pageUrl) return null;

  async function handleAutoFix() {
    setFix({ status: 'running', result: null });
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
    setFix({ status: 'done', result });
  }

  // Compact form: a one-line trigger/status for the collapsed row header, so
  // fixing a single-element violation doesn't require expanding the card first.
  // Shares the same AppContext state as the full control below.
  if (compact) {
    if (fix.status === 'idle' && unavailable) {
      return <span title={unavailable} className={MANUAL_CHIP}><Info size={11} aria-hidden="true" /> Manual fix</span>;
    }
    if (fix.status === 'idle') {
      return (
        <button type="button" onClick={(e) => { e.stopPropagation(); handleAutoFix(); }} className={COMPACT_FIX_BTN}>
          <Wand2 size={11} /> Auto Fix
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
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sage-700 flex-shrink-0">
        <CheckCircle2 size={13} /> {result.merged ? 'Fixed & merged' : 'Fixed'}
      </span>
    ) : result.status === 'already_fixed' ? (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sage-700 flex-shrink-0">
        <CheckCircle2 size={13} /> Already fixed
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-coral-700 flex-shrink-0">
        <XCircle size={13} /> Failed
      </span>
    );
  }

  if (fix.status === 'idle' && unavailable) {
    return (
      <p className="m-0 inline-flex items-start gap-1.5 text-xs text-body bg-gray-50 border border-solid border-gray-200 rounded-lg px-2.5 py-1.5">
        <Info size={13} className="text-gray-500 flex-shrink-0 mt-0.5" aria-hidden="true" /> {unavailable}
      </p>
    );
  }

  if (fix.status === 'idle') {
    return (
      <button type="button" onClick={handleAutoFix} className="btn-primary !h-7 text-xs">
        <Wand2 size={13} /> Auto Fix
      </button>
    );
  }

  if (fix.status === 'running') return <AutoFixProgress />;

  // done
  const result = fix.result;
  const ok = result.status === 'verified' || result.status === 'already_fixed';
  const title = result.status === 'verified' ? (result.merged ? 'Fix verified and merged' : 'Fix verified')
    : result.status === 'already_fixed' ? 'Already fixed' : 'Auto Fix failed';
  const link = result.status === 'verified' && (result.pr_url
    ? { href: result.pr_url, label: result.merged ? 'View merged pull request' : 'View pull request' }
    : result.branch_url ? { href: result.branch_url, label: 'View branch' } : null);
  const steps = result.steps || [];
  return (
    <div className={`w-full rounded-lg border border-solid px-3 py-2 animate-[pop_.2s_ease-out] ${ok ? 'border-sage/30 bg-sage/[0.06]' : 'border-coral/25 bg-coral/[0.05]'}`}>
      <div className="flex items-center gap-2 flex-wrap">
        {ok ? <CheckCircle2 size={16} className="text-sage-700 flex-shrink-0" /> : <XCircle size={16} className="text-coral-700 flex-shrink-0" />}
        <span className={`text-sm font-semibold ${ok ? 'text-sage-700' : 'text-coral-700'}`}>{title}</span>
        {result.status === 'verified' && !result.merged && result.pr_url && (
          <span className="text-xs text-body">A pull request is open and awaiting review</span>
        )}
        <span className="ml-auto flex items-center gap-2">
          {link && (
            <a href={link.href} target="_blank" rel="noopener noreferrer" className="btn-secondary !h-7 !px-2.5 text-xs no-underline">
              <GitBranch size={13} /> {link.label}
            </a>
          )}
          <button type="button" onClick={handleAutoFix} className="inline-flex items-center gap-1 h-7 text-xs font-semibold text-teal hover:underline">
            <Wand2 size={12} /> Run again
          </button>
        </span>
      </div>
      {!ok && result.error && <p className="text-xs text-coral-700 mt-1 mb-0">{result.error}</p>}
      {result.status === 'verified' && <div className="mt-2"><FixProof proof={result.proof} /></div>}
      {steps.length > 0 && (
        <details className="mt-1.5">
          <summary className="text-xs font-medium text-body cursor-pointer select-none hover:text-ink">Show steps ({steps.length})</summary>
          <div className="mt-1.5"><StepList steps={steps} /></div>
        </details>
      )}
    </div>
  );
}

// Runs Auto-Fix across every affected element in a single clone/build/PR pass
// (see run_auto_fix_batch on the backend) and tracks a per-element result so a
// violation with many nodes doesn't need N separate clicks — or N separate
// PRs. State lives in AppContext (see AutoFixControl above), so progress is
// still there if the user navigates away and back while it's running.
// Result of "Fix all elements": green only when every element was fixed.
function FixAllOutcome({ fixed, total, className = '' }) {
  const [tone, Icon, text] = fixed === 0
    ? ['text-coral-700', XCircle, total === 1 ? 'Fix failed' : `Fix failed (0/${total})`]
    : fixed < total
      ? ['text-amber-800', Info, `${fixed}/${total} fixed, ${total - fixed} failed`]
      : ['text-sage-700', CheckCircle2, `${fixed}/${total} fixed`];
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${tone} ${className}`}>
      <Icon size={13} aria-hidden="true" /> {text}
    </span>
  );
}

function FixAllControl({ pageUrl, rule, nodes, sessionId, compact }) {
  const [fixAll, setFixAll] = useFixState(sessionId, `fixall::${rule.id}`, { status: 'idle', results: [] });
  const [expandedIdx, setExpandedIdx] = useState(null);
  const unavailable = autoFixUnavailableReason(useAutoFixSupport(), rule.id, nodes.some(n => n?.html));

  if (!pageUrl || nodes.length < 2) return null;

  // One element flagged as an outlier (retrying just that one) still goes
  // through the single-element endpoint — no need to re-batch every element
  // again just to fix the one that failed.
  async function retryOne(i) {
    const next = [...fixAll.results];
    next[i] = { status: 'running' };
    setFixAll({ status: 'running', results: [...next] });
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
    setFixAll({ status: 'done', results: [...next] });
  }

  async function handleFixAll() {
    setFixAll({ status: 'running', results: nodes.map(() => ({ status: 'running' })) });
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
    setFixAll({ status: 'done', results: next });
  }

  // Compact form for the collapsed row header — see AutoFixControl's compact
  // branch above for why this shares state with the full control.
  if (compact) {
    if (fixAll.status === 'idle' && unavailable) {
      return <span title={unavailable} className={MANUAL_CHIP}><Info size={11} aria-hidden="true" /> Manual fix</span>;
    }
    if (fixAll.status === 'idle') {
      return (
        <button type="button" onClick={(e) => { e.stopPropagation(); handleFixAll(); }} className={COMPACT_FIX_BTN}>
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
      <FixAllOutcome fixed={verifiedCount} total={nodes.length} className="text-[11px] flex-shrink-0" />
    );
  }

  if (fixAll.status === 'idle' && unavailable) {
    return (
      <p className="m-0 inline-flex items-start gap-1.5 text-xs text-body bg-gray-50 border border-solid border-gray-200 rounded-lg px-2.5 py-1.5">
        <Info size={13} className="text-gray-500 flex-shrink-0 mt-0.5" aria-hidden="true" /> {unavailable}
      </p>
    );
  }

  if (fixAll.status === 'idle') {
    return (
      <button type="button" onClick={handleFixAll} className="btn-primary !h-7 text-xs w-fit">
        <Wand2 size={13} /> Auto Fix
      </button>
    );
  }

  const results = fixAll.results;
  const verifiedCount = results.filter(r => r.status === 'verified' || r.status === 'already_fixed').length;
  const sel = expandedIdx !== null ? results[expandedIdx] : null;
  return (
    <div className="flex flex-col gap-1.5 w-full">
      {fixAll.status === 'running'
        ? <AutoFixProgress label={`Fixing ${nodes.length} elements…`} />
        : <FixAllOutcome fixed={verifiedCount} total={nodes.length} className="text-xs" />}
      <div className="flex flex-wrap gap-1.5">
        {results.map((r, i) => {
          const hasDetail = r.status === 'verified' || r.status === 'already_fixed' || r.status === 'failed';
          return (
            <button
              key={i}
              type="button"
              disabled={!hasDetail}
              onClick={() => setExpandedIdx(prev => prev === i ? null : i)}
              aria-pressed={expandedIdx === i}
              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full transition-colors ${
                hasDetail ? 'cursor-pointer' : 'cursor-default'
              } ${
                r.status === 'verified' || r.status === 'already_fixed'
                  ? `bg-sage/10 text-sage-700 ${expandedIdx === i ? 'ring-1 ring-sage/40' : ''}`
                  : r.status === 'failed'
                  ? `bg-coral/10 text-coral-700 ${expandedIdx === i ? 'ring-1 ring-coral/40' : ''}`
                  : 'bg-gray-100 text-gray-500'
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
        if (!ok.length) return null;
        return (
          <div className="flex flex-col gap-1.5 rounded-lg border border-solid border-sage/30 bg-sage/[0.06] px-3 py-2">
            <div className="flex items-center gap-2 flex-wrap">
              <CheckCircle2 size={16} className="text-sage-700 flex-shrink-0" />
              <span className="text-sm font-semibold text-sage-700">
                {ok.some(r => r.merged) ? 'Fix verified and merged' : 'Fix verified'}
              </span>
              <span className="text-xs text-body">
                {ok.length} element{ok.length === 1 ? '' : 's'} in {prs.length > 1 ? `${prs.length} pull requests` : 'one pull request'}
              </span>
              <span className="ml-auto flex items-center gap-2 flex-wrap">
                {prs.map(url => (
                  <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="btn-secondary !h-7 !px-2.5 text-xs no-underline">
                    <GitBranch size={13} /> {ok.some(r => r.merged && r.pr_url === url) ? 'View merged pull request' : 'View pull request'}
                  </a>
                ))}
                {branches.map(url => (
                  <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="btn-secondary !h-7 !px-2.5 text-xs no-underline">
                    <GitBranch size={13} /> View branch
                  </a>
                ))}
              </span>
            </div>
            {!prs.length && !branches.length && (
              <p className="text-xs text-body m-0">No new pull request — these elements were already fixed by an open PR or by the source.</p>
            )}
            <p className="text-xs text-body m-0">
              {proofIdx.length
                ? `Before/after screenshots + screen-reader proof: click ${proofIdx.join(', ')} above.`
                : 'Click an element # above for its file and line.'}
            </p>
            {steps.length > 0 && (
              <details>
                <summary className="text-xs font-medium text-body cursor-pointer select-none hover:text-ink">Show steps ({steps.length})</summary>
                <div className="mt-1.5"><StepList steps={steps} /></div>
              </details>
            )}
          </div>
        );
      })()}
      {sel && (
        <div className="flex flex-col gap-1.5 bg-gray-50 border border-solid border-gray-200 rounded-lg px-3 py-2">
          <p className="text-xs font-semibold text-ink m-0">
            #{expandedIdx + 1} — {sel.status === 'already_fixed' ? 'Already fixed' : sel.status === 'verified' ? (sel.merged ? 'Fix verified and merged' : 'Fix verified') : 'Failed'}
          </p>
          {sel.file_path && (
            <p className="text-xs text-body m-0">
              File: <code className="font-mono bg-white px-1 rounded">{sel.file_path}{sel.line_no ? `:${sel.line_no}` : ''}</code>
            </p>
          )}
          {(sel.steps || []).length > 0 && <StepList steps={sel.steps} />}
          {sel.status === 'verified' && sel.pr_url && (
            <a href={sel.pr_url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal hover:underline w-fit">
              <GitBranch size={11} /> {sel.merged ? 'View merged pull request' : 'View pull request'}
            </a>
          )}
          {sel.status === 'verified' && !sel.pr_url && sel.branch_url && (
            <a href={sel.branch_url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal hover:underline w-fit">
              <GitBranch size={11} /> View branch
            </a>
          )}
          {sel.status === 'verified' && <FixProof proof={sel.proof} />}
          {sel.status === 'failed' && sel.error && <p className="text-xs text-coral-700 m-0">{sel.error}</p>}
        </div>
      )}
      {fixAll.status === 'done' && results.some(r => r.status === 'failed') && (
        <div className="flex flex-col gap-1 mt-1">
          {results.map((r, i) => r.status === 'failed' && (
            <div key={i} className="flex items-center justify-between gap-3 text-xs bg-coral/[0.06] border border-solid border-coral/20 rounded-lg px-2.5 py-1.5">
              <span className="text-coral-700 min-w-0">
                <strong>#{i + 1}</strong> — {r.error || 'Auto-Fix failed'}
              </span>
              <button type="button" onClick={() => retryOne(i)}
                className="inline-flex items-center gap-1 text-teal font-semibold hover:underline flex-shrink-0">
                <Wand2 size={10} /> Retry
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const EFFORT_META = {
  quick:       { label: 'Quick fix',   desc: 'under 30 min', cls: 'text-sage-700 bg-sage/10' },
  moderate:    { label: 'Moderate',    desc: '1–4 hours',    cls: 'text-amber-800 bg-amber/10' },
  significant: { label: 'Significant', desc: '1–2 days',     cls: 'text-coral-700 bg-coral/10' },
};

function useCopy() {
  const [copied, setCopied] = useState(null);
  const copy = (key, text) => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(c => (c === key ? null : c)), 2000);
    });
  };
  return [copied, copy];
}

function CopyButton({ id, copied, onCopy, text, label = 'Copy' }) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onCopy(id, text); }}
      className={`${SMALL_BTN} ${copied === id ? SMALL_BTN_DONE : SMALL_BTN_IDLE}`}>
      {copied === id ? <><Check size={12} /> Copied</> : <><Copy size={12} /> {label}</>}
    </button>
  );
}

// One line of facts above the tabs: WCAG criterion, effort, who it affects.
function IssueMeta({ violation, wcagMeta }) {
  const ruleId = violation.id || '';
  const effort = EFFORT_META[getRuleEffort(ruleId)] || EFFORT_META.quick;
  const users = getRuleImpactedUsers(ruleId, violation.impact);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
      <span className="inline-flex items-center gap-1.5 text-ink font-medium">
        <Shield size={12} className="text-teal" aria-hidden="true" />
        {wcagMeta ? (
          <>WCAG {wcagMeta.criterion}{wcagMeta.name && <span className="text-body font-normal">· {wcagMeta.name}</span>}</>
        ) : 'WCAG 2.2 AA'}
        {wcagMeta && <span className="px-1.5 rounded bg-teal/10 text-teal-800 font-bold text-[11px]">Level {wcagMeta.level}</span>}
      </span>
      <span className={`inline-flex items-center gap-1 px-2 h-5 rounded-full font-semibold ${effort.cls}`}>
        <Clock size={11} aria-hidden="true" /> {effort.label} · {effort.desc}
      </span>
      {users.length > 0 && (
        <span className="inline-flex items-center gap-1.5 text-body">
          <Users size={12} aria-hidden="true" /> Affects {users.join(', ').toLowerCase()}
        </span>
      )}
    </div>
  );
}

function HowToFix({ violation, pageUrl, sessionId }) {
  const [copied, copy] = useCopy();
  const ruleId = violation.id || '';
  const tips = getRuleFixTips(ruleId);
  const codePair = getRuleCodePair(ruleId);
  const whyMatters = getRuleWhyMatters(ruleId, violation.impact);
  // Auto Fix — one control regardless of how many elements this violation has.
  // FixAllControl batches every element into a single PR (see run_auto_fix_batch).
  const many = (violation.nodes?.length ?? 0) >= 2;

  return (
    <div className={`${PANEL} space-y-3`}>
      <div>
        <p className={SECTION_LABEL}>Why it matters</p>
        <p className="text-sm text-ink leading-relaxed m-0">{whyMatters}</p>
      </div>
      {tips.length > 0 && (
        <div>
          <p className={SECTION_LABEL}>What to change</p>
          <ol className="m-0 p-0 list-none space-y-1">
            {tips.map((tip, i) => (
              <li key={tip} className="flex items-start gap-2 text-sm text-ink leading-snug">
                <span className="w-5 h-5 rounded-full bg-teal/10 text-teal-800 text-[11px] font-bold flex items-center justify-center flex-shrink-0 mt-px">{i + 1}</span>
                <span>{tip}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {codePair && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div className="min-w-0">
            <div className="flex items-center h-7 mb-1">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-coral-700 m-0">
                <X size={12} aria-hidden="true" /> Before
              </p>
            </div>
            <pre tabIndex={0} className="m-0 text-xs px-3 py-2 bg-coral/[0.06] border border-solid border-coral/20 rounded-lg text-ink overflow-x-auto whitespace-pre leading-relaxed font-mono">{codePair.before}</pre>
          </div>
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 h-7 mb-1">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-sage-700 m-0">
                <Check size={12} aria-hidden="true" /> After
              </p>
              <CopyButton id="code" copied={copied} onCopy={copy} text={codePair.after} />
            </div>
            <pre tabIndex={0} className="m-0 text-xs px-3 py-2 bg-sage/[0.07] border border-solid border-sage/25 rounded-lg text-ink overflow-x-auto whitespace-pre leading-relaxed font-mono">{codePair.after}</pre>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2 pt-3 border-0 border-t border-solid border-gray-100">
        {pageUrl && (many
          ? <FixAllControl pageUrl={pageUrl} rule={violation} nodes={violation.nodes} sessionId={sessionId} />
          : <AutoFixControl pageUrl={pageUrl} rule={violation} node={violation.nodes?.[0]} sessionId={sessionId} />)}
        <div className="flex items-center gap-2 ml-auto">
          {tips.length > 0 && <CopyButton id="fix" copied={copied} onCopy={copy} text={tips.join('\n')} label="Copy steps" />}
          {violation.helpUrl && (
            <a href={violation.helpUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 h-7 text-xs font-semibold text-teal hover:underline whitespace-nowrap">
              <ExternalLink size={12} /> WCAG reference
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function AffectedElements({ nodes, onViewScreenshot }) {
  const [copied, copy] = useCopy();
  const [showAll, setShowAll] = useState(false);
  const shown = nodes.slice(0, showAll ? nodes.length : 3);
  return (
    <div className="space-y-2">
      {onViewScreenshot && (
        <button type="button" onClick={onViewScreenshot} className={`${SMALL_BTN} ${SMALL_BTN_IDLE}`}>View screenshot</button>
      )}
      {shown.map((node, i) => (
        <div key={i} className={PANEL}>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <p className={`${SECTION_LABEL} !mb-0`}>Element {i + 1}</p>
            <CopyButton id={i} copied={copied} onCopy={copy} text={node.html || ''} />
          </div>
          {node.failureSummary && (
            <p className="text-xs text-amber-800 bg-amber/10 rounded-md px-2 py-1 mt-0 mb-2 leading-snug">
              {node.failureSummary.replace(/^Fix (?:all|any|one) of the following:\s*/i, '').trim()}
            </p>
          )}
          <pre className="text-xs bg-gray-900 text-emerald-300 rounded-lg px-3 py-2 overflow-x-auto whitespace-pre-wrap break-all font-mono leading-relaxed max-h-24 m-0">
            {truncateHtml(node.html)}
          </pre>
          {node.target?.[0] && (
            <p className="text-[11px] font-mono text-body mt-1.5 mb-0 truncate" title={String(node.target[0])}>{String(node.target[0])}</p>
          )}
        </div>
      ))}
      {nodes.length > 3 && (
        <button type="button" onClick={() => setShowAll(v => !v)} className="text-xs font-semibold text-teal hover:underline">
          {showAll ? 'Show fewer elements' : `Show ${nodes.length - 3} more element${nodes.length - 3 !== 1 ? 's' : ''}`}
        </button>
      )}
    </div>
  );
}

function VerifyChecklist({ ruleId }) {
  const steps = getRuleValidationSteps(ruleId);
  const [checked, setChecked] = useState(new Set());
  const toggle = (i) => setChecked(prev => { const n = new Set(prev); n.has(i) ? n.delete(i) : n.add(i); return n; });
  return (
    <div className={PANEL}>
      <p className={SECTION_LABEL}>After you fix it, check that</p>
      <div className="flex flex-col gap-1.5">
        {steps.map((step, i) => (
          <label key={step} className="flex items-start gap-2.5 cursor-pointer text-sm leading-snug">
            <input type="checkbox" checked={checked.has(i)} onChange={() => toggle(i)} className="mt-0.5 accent-teal" />
            <span className={checked.has(i) ? 'line-through text-gray-500' : 'text-ink'}>{step}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function IssueDetails({ violation, wcagMeta, pageUrl, sessionId, onViewScreenshot }) {
  const nodes = violation.nodes ?? [];
  const verifyCount = getRuleValidationSteps(violation.id || '').length;
  const tabs = [
    { id: 'fix', label: 'How to fix' },
    { id: 'elements', label: 'Affected elements', count: nodes.length },
    ...(verifyCount > 0 ? [{ id: 'verify', label: 'Verify', count: verifyCount }] : []),
  ];
  const [tab, setTab] = useState('fix');
  return (
    <div className="border-0 border-t border-solid border-gray-200 bg-gray-50 p-3 space-y-2.5 reveal-down">
      <IssueMeta violation={violation} wcagMeta={wcagMeta} />
      <div role="tablist" aria-label="Issue details" className="inline-flex max-w-full overflow-x-auto items-center gap-0.5 p-0.5 h-8 rounded-lg bg-white border border-solid border-gray-300">
        {tabs.map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 h-[26px] px-3 rounded-md text-xs whitespace-nowrap flex-shrink-0 cursor-pointer transition-colors ${tab === t.id ? 'bg-teal text-white font-semibold' : 'text-ink font-medium hover:bg-gray-100'}`}>
            {t.label}
            {t.count != null && <span className={`tabular-nums ${tab === t.id ? 'text-white/80' : 'text-body'}`}>{t.count}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" key={tab}>
        {tab === 'fix' && <HowToFix violation={violation} pageUrl={pageUrl} sessionId={sessionId} />}
        {tab === 'elements' && <AffectedElements nodes={nodes} onViewScreenshot={onViewScreenshot} />}
        {tab === 'verify' && <VerifyChecklist ruleId={violation.id || ''} />}
      </div>
    </div>
  );
}

const IMPACT_CONFIG = {
  critical: { badge: 'bg-coral/10 text-coral-700 border border-coral/20',           dot: 'bg-coral' },
  serious:  { badge: 'bg-terracotta/10 text-terracotta border border-terracotta/20', dot: 'bg-terracotta' },
  moderate: { badge: 'bg-amber/10 text-amber-800 border border-amber/20',           dot: 'bg-amber' },
  minor:    { badge: 'bg-sage/10 text-sage-700 border border-sage/20',               dot: 'bg-sage' },
};

export default function ViolationRow({ violation, pageUrl, sessionId }) {
  const [expanded, setExpanded] = useState(false);
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  const [localFix, setLocalFix] = useState({});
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
  const impactConfig = IMPACT_CONFIG[impact] ?? { badge: 'bg-gray-100 text-gray-600 border border-gray-200', dot: 'bg-gray-400' };
  const wcag = nsWcagTagToMeta(violation.tags);
  const nodes = violation.nodes ?? [];
  const hasScreenshot = typeof violation.screenshot === 'string' && violation.screenshot.trim().length > 0;
  const screenshotType = (typeof violation.screenshotType === 'string' && violation.screenshotType.trim()) || 'image/jpeg';
  const effort = P4_EFFORT[violation.id];
  const who = getRuleWho(violation.id);

  return (
    <LocalFixState.Provider value={{ state: localFix, set: setLocalFix }}>
    <div ref={rowRef} className="border border-solid border-gray-200 rounded-xl overflow-hidden bg-white hover:border-teal/40 hover:shadow-soft transition-all">

      {/* Header (always visible) — two sibling buttons, not nested: the left
          one toggles expand, the right one (when collapsed) is the compact
          Fix/Auto Fix trigger so an issue can be fixed in one click. */}
      <div className="w-full flex items-center gap-3 px-3 py-2 bg-white hover:bg-gray-50/80 transition-colors">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          className="flex-1 min-w-0 flex items-start gap-2.5 text-left"
        >
          <span className={`mt-[7px] w-2 h-2 rounded-full flex-shrink-0 ${impactConfig.dot}`} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-ink leading-snug m-0">{violation.title || getRuleTitle(violation.id, violation.help || violation.description)}</p>
            {violation.detail && <p className="text-xs text-body mt-0.5 mb-0 break-words">{violation.detail}</p>}
            {who && !violation.detail && <p className="text-xs text-body mt-0.5 mb-0">{who}</p>}
            <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap mt-1">
              <span className={`inline-flex items-center text-[11px] font-semibold uppercase tracking-wide px-1.5 rounded ${impactConfig.badge}`}>{impact}</span>
              {wcag && (
                <span className="text-[11px] font-semibold px-1.5 rounded bg-teal/10 text-teal-800">WCAG {wcag.criterion} {wcag.level}</span>
              )}
              {effort && (
                <span className={`text-[11px] font-semibold px-1.5 rounded ${
                  effort === 'Quick' ? 'bg-sage/10 text-sage-700' : effort === 'Moderate' ? 'bg-amber/10 text-amber-800' : 'bg-coral/10 text-coral-700'
                }`}>{effort} fix</span>
              )}
              {!violation.title && <span className="text-[11px] font-mono text-body" title={violation.help}>{violation.id}</span>}
            </div>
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
            className="flex items-center gap-1.5 text-body hover:text-ink"
          >
            <span className="text-xs whitespace-nowrap">
              {nodes.length ? `${nodes.length} element${nodes.length !== 1 ? 's' : ''}` : 'How to fix'}
            </span>
            <ChevronDown size={14} aria-hidden="true" className={`transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {expanded && (
        <IssueDetails
          violation={violation}
          wcagMeta={wcag}
          pageUrl={pageUrl}
          sessionId={sessionId}
          onViewScreenshot={hasScreenshot ? () => setScreenshotOpen(true) : undefined}
        />
      )}

      {screenshotOpen && hasScreenshot && (
        <ScreenshotModal
          src={`data:${screenshotType};base64,${violation.screenshot.trim()}`}
          title={`${violation.title || violation.id || 'Violation'} – screenshot`}
          onClose={() => setScreenshotOpen(false)}
        />
      )}
    </div>
    </LocalFixState.Provider>
  );
}
