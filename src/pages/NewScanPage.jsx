import { apiFetch } from '../utils/api';
import { useState, useCallback, useRef, useEffect } from 'react';
import { Globe, Network, FileCode, Plus, X, Loader2, GitCompare, Check, BarChart3, Pencil, ArrowRight, ShieldCheck, Clock, Wrench, Lock, Upload, AlertTriangle, SlidersHorizontal, Lightbulb } from 'lucide-react';
import { useApp } from '../context/AppContext';
import './NewScanPage.css';
import SingleScanForm from '../components/newscan/SingleScanForm';
import CrawlForm from '../components/newscan/CrawlForm';
import ScanProgress from '../components/newscan/ScanProgress';
import ScanResults from '../components/newscan/ScanResults';
import ScanComparisonView from '../components/newscan/ScanComparisonView';
import ADAResultsView from '../components/ADAResultsView/ADAResultsView';
import CrawlResultsPage from './CrawlResultsPage';
import { nsFriendlyScanError } from '../components/newscan/scanUtils';
import { MODULES, buildAssistiveResult } from '../config/assistiveModules';

const TABS = [
  {
    id: 'single', label: 'Page audit', icon: Globe,
    description: 'Scan a single page at the URL you provide.',
  },
  {
    id: 'crawl', label: 'Site crawl', icon: Network,
    description: 'Scan multiple pages starting from a URL, up to a page and depth limit you set.',
  },
  {
    id: 'html', label: 'HTML validation', icon: FileCode, disabled: true,
    description: 'Validate raw HTML against accessibility standards.',
  },
];

const HOW_IT_WORKS = [
  { icon: Globe, title: 'Enter your website', body: 'Paste the full URL, including https://.' },
  { icon: SlidersHorizontal, title: 'Pick the audit type', body: 'One page for a quick check, or crawl the whole site.' },
  { icon: BarChart3, title: 'Review and fix', body: 'Get a clear list of issues, with guidance and Auto-Fix to resolve them.' },
];

const STANDARDS = ['WCAG 2.0 A/AA', 'WCAG 2.1 A/AA', 'WCAG 2.2 AA', 'ARIA', 'Color contrast', 'Forms & labels', 'Keyboard access'];

const HINT_KEY = 'accesszen.hint.run-audit-types';

// Dismissible tip; remembered per browser (best effort — private windows just show it again).
function Hint({ children }) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return false; }
  });
  if (hidden) return null;
  return (
    <div role="note" className="flex items-start gap-2 rounded-lg border border-solid border-iris-200 bg-iris-50 px-3 py-2 text-sm text-iris-800">
      <Lightbulb size={14} className="mt-0.5 flex-shrink-0 text-iris-600" aria-hidden="true" />
      <p className="m-0 flex-1 min-w-0">{children}</p>
      <button
        type="button"
        onClick={() => { setHidden(true); try { localStorage.setItem(HINT_KEY, '1'); } catch { /* ignore */ } }}
        className="flex-shrink-0 rounded p-0.5 text-iris-800/70 hover:bg-iris-100 hover:text-iris-800 transition-colors"
        aria-label="Dismiss tip"
      >
        <X size={13} />
      </button>
    </div>
  );
}

function ScanOptionCards({ activeId, onSelect }) {
  const enabled = TABS.filter(t => !t.disabled);
  // Radio-group arrow keys: move selection and focus together.
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = enabled.findIndex(t => t.id === activeId);
    const next = enabled[(i + step + enabled.length) % enabled.length];
    onSelect(next.id);
    document.getElementById(`audit-type-${next.id}`)?.focus();
  };
  return (
    <div role="radiogroup" aria-label="Audit type" onKeyDown={onKeyDown} className="grid sm:grid-cols-3 gap-2 [&>*]:min-w-0">
      {TABS.map(({ id, label, description, icon: Icon, disabled }) => {
        const isActive = activeId === id;
        return (
          <button
            key={id}
            id={`audit-type-${id}`}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-disabled={disabled || undefined}
            disabled={disabled}
            tabIndex={isActive ? 0 : -1}
            onClick={() => !disabled && onSelect(id)}
            className={[
              'relative flex items-center gap-3 text-left rounded-xl px-3 py-2.5 border border-solid transition-[border-color,background-color,box-shadow] duration-200 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40',
              disabled
                ? 'border-gray-200 bg-gray-50 cursor-not-allowed opacity-60'
                : isActive
                  ? 'border-teal bg-teal/5 ring-1 ring-teal'
                  : 'border-gray-200 bg-white hover:border-teal/50',
            ].join(' ')}
          >
            <span className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${isActive ? 'bg-teal text-white' : 'bg-teal/10 text-teal'}`}>
              <Icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-heading font-semibold text-sm text-ink">{label}</span>
              <span className="block text-xs text-body truncate" title={description}>{description}</span>
            </span>
            {disabled ? (
              <span className="flex-shrink-0 text-[11px] font-semibold text-body bg-gray-200/70 px-2 py-0.5 rounded-full">
                Coming soon
              </span>
            ) : isActive ? (
              <span aria-hidden="true" className="flex-shrink-0 w-5 h-5 bg-teal rounded-full flex items-center justify-center">
                <Check size={12} className="text-white" strokeWidth={3} />
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function HowItWorks() {
  return (
    <div className="space-y-2">
      <div className="card px-4 py-3">
        <h2 className="font-heading font-semibold text-sm text-ink mt-0 mb-2">How it works</h2>
        <ol className="grid sm:grid-cols-3 gap-3 list-none p-0 m-0">
          {HOW_IT_WORKS.map((step, i) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="flex gap-2.5 min-w-0">
                <span className="flex-shrink-0 w-7 h-7 rounded-full bg-teal/10 text-teal flex items-center justify-center">
                  <Icon size={13} />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink m-0">{i + 1}. {step.title}</p>
                  <p className="text-xs text-body mt-0.5 mb-0">{step.body}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <div
        className="flex flex-wrap items-center gap-1.5"
        title="Powered by axe-core, the same engine as axe DevTools, so results match what your team sees in the browser."
      >
        <span className="text-xs font-semibold text-ink mr-1">What we check</span>
        {STANDARDS.map(s => (
          <span key={s} className="text-[11px] font-medium text-teal-800 bg-teal/10 rounded-full px-2 py-0.5">{s}</span>
        ))}
      </div>
    </div>
  );
}

// Prefer the last path segment (distinguishes multiple scans on the same host,
// e.g. two GitHub Pages projects) and fall back to the hostname for root URLs.
function sessionLabel(url) {
  if (!url) return 'Scan';
  try {
    const u = new URL(url);
    const segment = u.pathname.replace(/\/$/, '').split('/').filter(Boolean).pop();
    return segment || u.hostname || url;
  } catch { return url; }
}

// Browser-style tabs across the top of Single Page Scan — one per scan
// you've started — switching to another sidebar section and back, or between
// tabs, doesn't lose results or an Auto-Fix run in progress; a tab only
// disappears when explicitly closed. The active tab's white background sits
// flush against the panel below it (no bottom border, pulled down 1px over
// the shelf line) so it reads as one continuous surface, the way browser
// tabs attach to their page.
function ScanTabStrip({ tabs, activeId, onSelect, onClose, onNew, onCompare, onRename, compareEnabled }) {
  const [editingId, setEditingId] = useState(null);
  const [draftName, setDraftName] = useState('');
  const editInputRef = useRef(null);

  useEffect(() => {
    if (editingId) editInputRef.current?.select();
  }, [editingId]);

  const startEditing = (t, e) => {
    e.stopPropagation();
    setEditingId(t.id);
    setDraftName(t.name || sessionLabel(t.url));
  };

  const commitEdit = () => {
    const name = draftName.trim();
    if (name && editingId) onRename(editingId, name);
    setEditingId(null);
  };

  return (
    <div role="group" aria-label="Open scans" className="flex items-center gap-1 border-b border-gray-200 mb-0 overflow-x-auto">
      {tabs.map(t => {
        const isActive = t.id === activeId;
        const label = t.name || (t.url ? sessionLabel(t.url) : 'New scan');
        const isEditing = editingId === t.id;
        const hasIssues = (t.violationsCount ?? t.result?.axeResult?.violations?.length ?? 0) > 0;
        return (
          <div
            key={t.id}
            className={`group relative flex items-center flex-shrink-0 border-0 border-b-2 border-solid -mb-px ${isActive ? 'border-teal' : 'border-transparent'}`}
          >
            {isEditing ? (
              <div className="flex items-center gap-2 pl-3 pr-1.5 py-1.5">
                <input
                  ref={editInputRef}
                  type="text"
                  aria-label="Tab name"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
                    if (e.key === 'Escape') { e.preventDefault(); setEditingId(null); }
                  }}
                  className="max-w-[180px] w-32 bg-teal/5 border border-teal/30 rounded px-1 text-sm font-medium text-ink focus:outline-none focus:ring-1 focus:ring-teal/40"
                />
              </div>
            ) : (
              <button
                type="button"
                aria-current={isActive ? 'true' : undefined}
                title={t.url}
                onClick={() => onSelect(t.id)}
                className={`flex items-center gap-2 pl-3 pr-1.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${isActive ? 'text-teal-800 font-semibold' : 'text-gray-500 hover:text-ink'}`}
              >
                {t.phase === 'scanning' ? (
                  <Loader2 size={13} className="animate-spin text-teal flex-shrink-0" aria-label="Scanning" />
                ) : (
                  <span
                    role="img"
                    aria-label={t.phase === 'failed' ? 'Failed' : hasIssues ? 'Has issues' : 'No issues'}
                    className={`w-2 h-2 rounded-full flex-shrink-0 ${t.phase === 'failed' ? 'bg-coral' : hasIssues ? 'bg-amber' : 'bg-sage'}`}
                  />
                )}
                {t.kind === 'crawl' && (
                  <Network size={12} className="text-gray-500 flex-shrink-0" aria-hidden="true" />
                )}
                <span className="max-w-[180px] truncate">{label}</span>
              </button>
            )}
            {isActive && !isEditing && (
              <button
                type="button"
                onClick={(e) => startEditing(t, e)}
                className="w-6 h-6 inline-flex items-center justify-center rounded-full text-gray-500 hover:text-teal hover:bg-teal/10 flex-shrink-0 transition-colors"
                aria-label={`Rename ${label} tab`}
                title="Rename"
              >
                <Pencil size={13} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onClose(t.id); }}
              className="w-6 h-6 mr-1 inline-flex items-center justify-center rounded-full text-gray-500 hover:text-coral-700 hover:bg-coral/10 flex-shrink-0 transition-colors"
              aria-label={`Close ${label} tab`}
              title="Close"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={onNew}
        aria-label="New scan tab"
        title="New scan"
        className="flex items-center gap-1.5 px-3 h-7 my-1 rounded-full text-sm font-medium text-teal bg-teal/10 hover:bg-teal/15 transition-colors flex-shrink-0"
      >
        <Plus size={14} /> New scan
      </button>
      <div className="flex-1" />
      {compareEnabled && (
        <button
          type="button"
          onClick={onCompare}
          className="flex items-center gap-1.5 px-3 h-7 my-1 rounded-full border border-gray-200 text-sm font-medium text-body hover:text-ink hover:border-teal/40 hover:bg-teal/5 transition-colors flex-shrink-0"
        >
          <GitCompare size={15} /> Compare Scans
        </button>
      )}
    </div>
  );
}

// Outlives the page component, like the sessions in AppContext.
let lastFocusedTab = null;

export default function NewScanPage() {
  const {
    scanSessions, createScanSession, updateScanSession, closeScanSession,
    crawlSessions, createCrawlSession, updateCrawlSession, retargetCrawlSession, closeCrawlSession,
    updateSessionAssistive,
  } = useApp();

  // Which single tab (scan or crawl) is currently shown. null means "no tab
  // selected" — the blank compose form below is shown instead. This is the
  // one thing that decides what's on screen; it replaces the old page-wide
  // Page-audit/Site-crawl mode switch, which hid a whole type's tabs whenever
  // you were looking at the other type.
  // Reopens the tab you left: leaving the page unmounts it, and starting on the
  // blank form made a running audit/crawl look restarted (2026-12-09).
  const [focusedTab, setFocusedTab] = useState(() => (
    [...scanSessions, ...crawlSessions].some(s => s.id === lastFocusedTab?.id) ? lastFocusedTab : null
  )); // { kind: 'single'|'crawl', id } | null
  useEffect(() => { lastFocusedTab = focusedTab; }, [focusedTab]);
  // Which form the blank compose card shows — only matters while focusedTab is null.
  const [activeTab, setActiveTab] = useState('single');
  const [showUploadView, setShowUploadView] = useState(false);

  // Blank compose form fields — local until Start Scan/Crawl turns them into
  // a real tab in AppContext.
  const [formUrl, setFormUrl] = useState('');
  const [formIncludeBestPractices, setFormIncludeBestPractices] = useState(false);

  const [compareOpen, setCompareOpen] = useState(false);
  const [compareAId, setCompareAId] = useState(null);
  const [compareBId, setCompareBId] = useState(null);

  const [crawlUrl, setCrawlUrl]         = useState('');
  const [maxPages, setMaxPages]         = useState(50);
  const [maxDepth, setMaxDepth]         = useState(3);
  const [fullSite, setFullSite]         = useState(false);
  const [crawlAssisted, setCrawlAssisted] = useState(false);
  const [notifyEmail, setNotifyEmail]   = useState('');
  const [crawlLoading, setCrawlLoading] = useState(false);
  const [crawlError, setCrawlError]     = useState('');

  // One combined, chronologically-ordered tab strip across both scan and crawl tabs.
  const combinedTabs = [
    ...scanSessions.map(s => ({ ...s, kind: 'single' })),
    ...crawlSessions.map(s => ({ ...s, kind: 'crawl' })),
  ].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));

  const activeSession = focusedTab?.kind === 'single' ? scanSessions.find(s => s.id === focusedTab.id) ?? null : null;
  const activeCrawlSession = focusedTab?.kind === 'crawl' ? crawlSessions.find(s => s.id === focusedTab.id) ?? null : null;
  const doneSessions  = scanSessions.filter(s => s.phase === 'done');
  const showCompare   = compareOpen && doneSessions.length >= 2;

  const composeUrl = formUrl;
  const composeBestPractices = formIncludeBestPractices;
  const setComposeUrl = setFormUrl;
  const setComposeBestPractices = setFormIncludeBestPractices;
  const [composeAssisted, setComposeAssisted] = useState(false);

  const startNewTab = useCallback(() => {
    setCompareOpen(false);
    setFocusedTab(null);
    setActiveTab('single');
  }, []);

  const selectTab = useCallback((t) => {
    setCompareOpen(false);
    setFocusedTab({ kind: t.kind, id: t.id });
  }, []);

  // Closing a tab falls back to the next-most-recent remaining tab (of either
  // kind), or the blank compose form if it was the last one left.
  const closeTab = useCallback((t) => {
    if (t.kind === 'single') closeScanSession(t.id);
    else {
      // Closing a crawl's tab stops it too, so the next queued crawl can start;
      // the server ignores this for a crawl that already finished.
      apiFetch(`/api/crawl/${t.id}/stop`, { method: 'POST' }).catch(() => {});
      closeCrawlSession(t.id);
    }
    setFocusedTab(prev => {
      if (!prev || prev.id !== t.id) return prev;
      const remaining = combinedTabs.filter(x => x.id !== t.id);
      const next = remaining[remaining.length - 1];
      return next ? { kind: next.kind, id: next.id } : null;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combinedTabs, closeScanSession, closeCrawlSession]);

  const openCompare = useCallback(() => {
    const [first, second] = doneSessions.slice(-2);
    setCompareAId(first?.id ?? null);
    setCompareBId(second?.id ?? first?.id ?? null);
    setCompareOpen(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanSessions]);

  // Every page scan also runs all assistive modules (keyboard, contrast, forms,
  // page structure, screen reader) in one call on one page load; results fill
  // the assistive panel on the scan results. They use the saved site sign-in too.
  const runAllAssistive = useCallback(async (sessionId, url, assisted) => {
    const mods = MODULES.filter(m => m.status === 'active');
    mods.forEach(m => updateSessionAssistive(sessionId, m.id, { status: 'running' }));
    try {
      const res = await apiFetch('/api/assisted/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The audit itself is the history record; 5 extra "Assistive test" rows per audit was noise.
        body: JSON.stringify({ url, modules: mods.map(m => m.id), assisted, saveHistory: false }),
      });
      const data = await res.json();
      mods.forEach(m => {
        const r = data.ok ? data.results?.[m.id] : null;
        updateSessionAssistive(sessionId, m.id, r && r.ok !== false
          ? { status: 'done', result: buildAssistiveResult(r, m.id, url) }
          : { status: 'error', error: r?.errors?.[0] || data.error || 'Test failed.' });
      });
    } catch {
      mods.forEach(m => updateSessionAssistive(sessionId, m.id, { status: 'error', error: 'Network error. Please try again.' }));
    }
  }, [updateSessionAssistive]);

  const pollScan = useCallback((sessionId, jobId, url, assisted) => {
    const iv = setInterval(async () => {
      try {
        const res  = await apiFetch(`/api/scan/${jobId}`);
        const data = await res.json();
        if (!data.ok) { clearInterval(iv); updateScanSession(sessionId, { phase: 'failed', error: 'Could not retrieve scan status.' }); return; }
        const s = data.job?.status;
        if (s === 'completed') {
          clearInterval(iv);
          updateScanSession(sessionId, { phase: 'done', result: data.job?.result ?? null });
        }
        else if (s === 'failed') { clearInterval(iv); updateScanSession(sessionId, { phase: 'failed', error: nsFriendlyScanError(data.job?.failure_reason) }); }
      } catch { clearInterval(iv); updateScanSession(sessionId, { phase: 'failed', error: 'Network error while polling scan status.' }); }
    }, 1000);
  }, [updateScanSession]);

  const runScan = useCallback(async (sessionId, url, includeBestPractices, assisted = false) => {
    updateScanSession(sessionId, { startedAt: Date.now() }); // the progress timer counts from here, across page visits
    try {
      const res  = await apiFetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, includeBestPractices, assisted }),
      });
      const data = await res.json();
      if (!data.ok) { updateScanSession(sessionId, { phase: 'failed', error: data.error ?? 'Failed to start scan.' }); return; }
      pollScan(sessionId, data.jobId, url, assisted);
      // Alongside the scan, not after it: each takes ~7 s on its own browser,
      // so running them one after the other doubled the wait (2026-12-09).
      runAllAssistive(sessionId, url, assisted);
    } catch { updateScanSession(sessionId, { phase: 'failed', error: 'Network error. Please try again.' }); }
  }, [updateScanSession, pollScan, runAllAssistive]);

  const handleStartScan = useCallback(() => {
    const url = composeUrl.trim();
    if (!url) return;
    const sessionId = createScanSession(url, composeBestPractices);
    // Kept with the tab (in memory only) so Retry can sign in again.
    updateScanSession(sessionId, { assisted: composeAssisted });
    setFormUrl('');
    setFocusedTab({ kind: 'single', id: sessionId });
    runScan(sessionId, url, composeBestPractices, composeAssisted);
  }, [composeUrl, composeBestPractices, composeAssisted, createScanSession, updateScanSession, runScan]);

  const retryScan = useCallback((session) => {
    updateScanSession(session.id, { phase: 'scanning', error: '' });
    runScan(session.id, session.url, session.includeBestPractices, !!session.assisted);
  }, [updateScanSession, runScan]);

  const handleStartCrawl = useCallback(async () => {
    const url = crawlUrl.trim();
    if (!url) return;
    setCrawlLoading(true);
    setCrawlError('');
    try {
      const res  = await apiFetch('/api/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, maxPages, maxDepth, fullSite, assisted: crawlAssisted, notifyEmail: notifyEmail.trim() || undefined }),
      });
      const data = await res.json();
      if (!data.ok) { setCrawlLoading(false); setCrawlError(data.error || 'Failed to start crawl.'); return; }
      createCrawlSession(data.crawl_id, url);
      setCrawlLoading(false);
      setCrawlUrl('');
      setFocusedTab({ kind: 'crawl', id: data.crawl_id });
    } catch { setCrawlLoading(false); setCrawlError('Network error. Please try again.'); }
  }, [crawlUrl, maxPages, maxDepth, fullSite, crawlAssisted, notifyEmail, createCrawlSession]);

  const result     = activeSession?.result ?? null;
  const violations = result?.axeResult?.violations ?? [];
  const incomplete = result?.axeResult?.incomplete  ?? [];
  const passes     = result?.axeResult?.passes      ?? [];
  const scanRan    = passes.length > 0 || violations.length > 0 || incomplete.length > 0;

  // The upload view is a full page of its own (header, h1, actions).
  if (showUploadView) return <ADAResultsView onClearResult={() => setShowUploadView(false)} />;

  return (
    <div className="flex-1 overflow-auto bg-ivory">
      <div className="px-5 pb-5">

        <div className="sticky top-0 z-20 -mx-5 mb-3 px-5 pt-5 pb-3 bg-ivory/95 backdrop-blur">
          {combinedTabs.length > 0 && (
            <div className="mb-2">
              <ScanTabStrip
                tabs={combinedTabs}
                activeId={focusedTab?.id ?? null}
                onSelect={(id) => selectTab(combinedTabs.find(t => t.id === id))}
                onClose={(id) => closeTab(combinedTabs.find(t => t.id === id))}
                onNew={startNewTab}
                onCompare={openCompare}
                onRename={(id, name) => {
                  const t = combinedTabs.find(x => x.id === id);
                  if (!t) return;
                  if (t.kind === 'single') updateScanSession(id, { name });
                  else updateCrawlSession(id, { name });
                }}
                compareEnabled={doneSessions.length >= 2}
              />
            </div>
          )}

          {(focusedTab || showCompare) ? (
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h1 className="font-heading font-bold text-2xl text-ink m-0">Accessibility audit</h1>
              <p className="text-sm text-body m-0">Review your results below, or start a new audit from the tab bar.</p>
            </div>
          ) : (
            <div>
              <h1 className="font-heading font-bold text-2xl text-ink m-0">Run audit</h1>
              <p className="text-sm text-body mt-1 mb-0">
                Choose what to check, then enter the address. We&apos;ll test it against WCAG and show you what to fix.
              </p>
            </div>
          )}
        </div>

        {!focusedTab && !showCompare && (
          <section aria-label="Run audit" className="max-w-[1600px] mx-auto space-y-3">
            <Hint>
              Not sure which to pick? Start with <strong>Page audit</strong>: one URL, about a minute.
              Choose <strong>Site crawl</strong> to follow links and score every page.
            </Hint>

            <ScanOptionCards activeId={activeTab} onSelect={setActiveTab} />

            <div className="card bg-gray-50/70 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0 flex items-center gap-2 h-10 bg-white rounded-lg border border-solid border-[#a9b4bf] px-3 shadow-sm focus-within:border-teal focus-within:ring-2 focus-within:ring-teal/25 transition-[border-color,box-shadow] duration-150">
                  <Globe size={15} className="text-teal flex-shrink-0" aria-hidden="true" />
                  <input
                    id="scan-url"
                    type="url"
                    aria-label={activeTab === 'crawl' ? 'Root URL' : 'Website URL'}
                    value={activeTab === 'crawl' ? crawlUrl : composeUrl}
                    onChange={e => {
                      if (activeTab === 'crawl') { setCrawlUrl(e.target.value); setCrawlError(''); }
                      else setComposeUrl(e.target.value);
                    }}
                    onKeyDown={e => {
                      if (e.key !== 'Enter') return;
                      if (activeTab === 'crawl') { if (!crawlLoading && crawlUrl.trim()) handleStartCrawl(); }
                      else if (composeUrl.trim()) handleStartScan();
                    }}
                    placeholder="https://example.com"
                    disabled={activeTab === 'crawl' && crawlLoading}
                    className="flex-1 min-w-0 h-full bg-transparent border-0 outline-none focus:outline-none focus:ring-0 focus:shadow-none focus:border-0 text-sm text-ink placeholder-gray-500 disabled:opacity-60"
                  />
                </div>
                <button
                  type="button"
                  onClick={activeTab === 'crawl' ? handleStartCrawl : handleStartScan}
                  disabled={activeTab === 'crawl' ? (crawlLoading || !crawlUrl.trim()) : !composeUrl.trim()}
                  className="btn-primary !h-10 !px-4 text-sm flex-shrink-0"
                >
                  {activeTab === 'crawl' && crawlLoading
                    ? <><span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Starting…</>
                    : <>{activeTab === 'crawl' ? 'Start crawl' : 'Run audit'} <ArrowRight size={15} /></>}
                </button>
              </div>

              {activeTab === 'crawl' && crawlError && (
                <p role="alert" className="flex items-center gap-2 bg-coral/10 text-coral-700 text-xs font-medium px-3 py-2 rounded-lg m-0">
                  <AlertTriangle size={14} className="flex-shrink-0" /> {crawlError}
                </p>
              )}

              {activeTab === 'single' ? (
                <SingleScanForm
                  scanUrl={composeUrl}
                  onUrlChange={setComposeUrl}
                  includeBestPractices={composeBestPractices}
                  onBestPracticesChange={setComposeBestPractices}
                  assisted={composeAssisted}
                  scanPhase="idle"
                  scanError=""
                  onStartScan={handleStartScan}
                  hideUrlField
                  hideActions
                />
              ) : (
                <CrawlForm
                  crawlUrl={crawlUrl}
                  onUrlChange={setCrawlUrl}
                  maxPages={maxPages}
                  onMaxPagesChange={setMaxPages}
                  maxDepth={maxDepth}
                  onMaxDepthChange={setMaxDepth}
                  fullSite={fullSite}
                  onFullSiteChange={setFullSite}
                  assisted={crawlAssisted}
                  notifyEmail={notifyEmail}
                  onNotifyEmailChange={setNotifyEmail}
                  crawlLoading={crawlLoading}
                  crawlError={crawlError}
                  onStartCrawl={handleStartCrawl}
                  hideUrlField
                  hideActions
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-body">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck size={13} /> WCAG 2.0, 2.1 &amp; 2.2</span>
              <span className="inline-flex items-center gap-1.5"><Clock size={13} /> Usually 1–2 minutes</span>
              <span className="inline-flex items-center gap-1.5"><Wrench size={13} /> Auto-Fix ready</span>
              <span className="inline-flex items-center gap-1.5"><Lock size={13} /> Your data is never shared</span>
              {activeTab === 'single' && (
                <button
                  type="button"
                  onClick={() => setShowUploadView(true)}
                  className="inline-flex items-center gap-1.5 ml-auto rounded-md px-2 py-1 font-medium text-teal-800 transition-colors hover:bg-teal/10"
                >
                  <Upload size={13} /> Upload JSON results
                </button>
              )}
            </div>

            <HowItWorks />
          </section>
        )}

        {(focusedTab || showCompare) && (
        <div className="max-w-[1600px] mx-auto">

        {/* Single Page Scan */}
        {(activeSession || showCompare) && (
          <>
            {showCompare && (
              <ScanComparisonView
                sessions={doneSessions}
                sessionA={doneSessions.find(s => s.id === compareAId) ?? doneSessions[0]}
                sessionB={doneSessions.find(s => s.id === compareBId) ?? doneSessions[1] ?? doneSessions[0]}
                onChangeA={setCompareAId}
                onChangeB={setCompareBId}
                onClose={() => setCompareOpen(false)}
              />
            )}

            {!showCompare && activeSession?.phase === 'scanning' && (
              <div className="card">
                <ScanProgress bare url={activeSession.url} startedAt={activeSession.startedAt} />
              </div>
            )}

            {!showCompare && activeSession?.phase === 'failed' && (
              <div className="card p-4">
                <SingleScanForm
                  scanUrl={activeSession.url}
                  onUrlChange={(val) => updateScanSession(activeSession.id, { url: val })}
                  includeBestPractices={activeSession.includeBestPractices}
                  onBestPracticesChange={(val) => updateScanSession(activeSession.id, { includeBestPractices: val })}
                  assisted={activeSession.assisted}
                  scanPhase="failed"
                  scanError={activeSession.error}
                  onStartScan={() => retryScan(activeSession)}
                />
              </div>
            )}

            {!showCompare && activeSession?.phase === 'done' && (
              <ScanResults
                violations={violations}
                incomplete={incomplete}
                passes={passes}
                scanRan={scanRan}
                scanUrl={activeSession.url}
                onReset={startNewTab}
                screenshot={result?.axeResult?.screenshot}
                screenshotType={result?.axeResult?.screenshotType}
                sessionId={activeSession.id}
              />
            )}
          </>
        )}

        {activeCrawlSession && (
          <CrawlResultsPage
            crawlId={activeCrawlSession.id}
            onStatusChange={(j) => updateCrawlSession(activeCrawlSession.id, {
              phase: j?.status === 'failed' ? 'failed' : (j?.status === 'running' || j?.status === 'pending' ? 'scanning' : 'done'),
            })}
            onRecrawl={(newId) => {
              retargetCrawlSession(activeCrawlSession.id, newId);
              setFocusedTab({ kind: 'crawl', id: newId });
            }}
          />
        )}

        </div>
        )}

      </div>
    </div>
  );
}
