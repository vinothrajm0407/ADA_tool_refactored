import { apiFetch } from '../../utils/api';
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  CheckCircle, AlertTriangle, RotateCcw, Monitor, Search, History, Loader2, AlertCircle, X, ChevronDown,
  ArrowRight, Flame, TrendingUp, TrendingDown, Minus, Layers,
} from 'lucide-react';
import ViolationRow from './ViolationList';
import FixPageBar from './FixPageBar';
import IncompleteList from './IncompleteList';
import ScreenshotModal from './ScreenshotModal';
import AssistiveTestDropdown from './AssistiveTestDropdown';
import AssistiveResultView, { MODULE_LABELS } from '../assistive/AssistiveResultView';
import {
  nsComputeScore, nsScoreGradeInfo, nsScoreMessage,
  nsBuildSeverityBreakdown, nsBuildTopIssues, nsTotalElementCount,
  NS_SEVERITY_ROWS, NS_IMPACT_FILTER, SEV_COLORS,
  nsGroupByArea,
  loadPrevScan, saveScanSummary,
  p4riskLevel, p4wcagLabel, p4wcagLevel,
  p4loadVpResults, p4saveVpResults, P4_VIEWPORTS,
} from './scanUtils';
import { useApp } from '../../context/AppContext';
import ScoreRing from '../ui/ScoreRing';
import { getRuleTitle } from '../../config/axeFixGuidance';

const scoreColor = (s) => (s >= 70 ? '#16a34a' : s >= 50 ? '#d97706' : '#dc2626');

const SEV_CHIP = 'inline-flex items-center h-7 px-2.5 rounded-full border border-solid text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors';
const SEV_CHIP_STYLE = {
  critical: { on: 'bg-coral text-white border-coral',             off: 'text-coral-700 border-coral/30 hover:border-coral' },
  serious:  { on: 'bg-terracotta text-white border-terracotta',   off: 'text-terracotta border-terracotta/30 hover:border-terracotta' },
  moderate: { on: 'bg-amber text-white border-amber',             off: 'text-amber-800 border-amber/40 hover:border-amber' },
  minor:    { on: 'bg-sage text-white border-sage',               off: 'text-sage-700 border-sage/30 hover:border-sage' },
};
const SEV_HINT = {
  critical: 'Blocks people from using the page. Fix first.',
  serious: 'Major barriers for many users',
  moderate: 'Causes difficulty',
  minor: 'Small annoyances',
};

// Inline results for tests started from AssistiveTestDropdown — one collapsible
// card per module that's running/finished/errored, right on the scan results view.
function AssistiveResultsPanel({ sessionId }) {
  const { scanSessions, updateSessionAssistive } = useApp();
  const session = scanSessions.find(s => s.id === sessionId);
  const assistiveState = session?.assistiveState ?? {};
  const entries = Object.entries(assistiveState);
  if (entries.length === 0) return null;

  return (
    <div className="space-y-3">
      {entries.map(([moduleId, state]) => (
        <div key={moduleId} className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-3 h-9 border-0 border-b border-solid border-gray-100">
            <span className="font-heading font-semibold text-sm text-ink">
              {MODULE_LABELS[moduleId] ?? moduleId}
            </span>
            <div className="flex items-center gap-3">
              {state.status === 'running' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal">
                  <Loader2 size={13} className="animate-spin" /> Running…
                </span>
              )}
              {state.status === 'error' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-coral-700">
                  <AlertCircle size={13} /> {state.error}
                </span>
              )}
              <button type="button" onClick={() => updateSessionAssistive(sessionId, moduleId, undefined)}
                aria-label={`Close ${MODULE_LABELS[moduleId] ?? moduleId} results`}
                className="text-gray-500 hover:text-ink">
                <X size={14} />
              </button>
            </div>
          </div>
          {state.status === 'done' && (
            <div className="p-4">
              <AssistiveResultView result={state.result} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function StatTile({ value, label, tone, onClick, ...rest }) {
  const cls = 'min-w-[84px] rounded-lg border border-solid border-gray-200 bg-white px-3 py-1.5 text-left';
  const inner = (
    <>
      <p className={`font-heading font-bold text-xl leading-none m-0 tabular-nums ${tone}`}>{value}</p>
      <p className="text-xs text-body mt-1 mb-0">{label}</p>
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} {...rest} className={`${cls} cursor-pointer hover:border-gray-300 hover:shadow-soft transition-[box-shadow,border-color]`}>{inner}</button>
    : <div className={cls}>{inner}</div>;
}

// Small titled card for the right-hand helper column; optionally collapsible.
function HelperCard({ icon: Icon, title, hint, children, collapsible = false, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  const head = (
    <>
      {Icon && <Icon size={14} className="text-teal flex-shrink-0" aria-hidden="true" />}
      <span className="font-heading font-semibold text-sm text-ink flex-1">{title}</span>
      {hint && <span className="text-xs text-body">{hint}</span>}
      {collapsible && <ChevronDown size={14} aria-hidden="true" className={`text-gray-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />}
    </>
  );
  return (
    <section className="card">
      {collapsible ? (
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
          className="w-full flex items-center gap-2 px-3 h-9 text-left cursor-pointer hover:bg-gray-50 rounded-xl">
          {head}
        </button>
      ) : (
        <h2 className="m-0 flex items-center gap-2 px-3 h-9">{head}</h2>
      )}
      {open && <div className="px-3 pb-3 reveal-down">{children}</div>}
    </section>
  );
}

// ─── Count-up animation hook ─────────────────────────────────────────────────

function useCountUp(target, duration = 550) {
  const [count, setCount] = useState(0);
  const rafRef = useRef(null);
  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || target === 0) { setCount(target); return; }
    setCount(0);
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      setCount(Math.round(eased * target));
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [target, duration]);
  return count;
}

// ─── Since last scan ─────────────────────────────────────────────────────────

function ScanComparison({ currentScore, currentTotal, scanUrl, prevScan }) {
  if (!prevScan) {
    return (
      <p className="text-xs text-body m-0 leading-snug">
        No earlier scan of this page yet. Fix a few issues, scan again, and the change shows up here.
      </p>
    );
  }
  const violDiff  = currentTotal - prevScan.totalViolations;
  const scoreDiff = currentScore - prevScan.score;
  const better = violDiff < 0 || scoreDiff > 0;
  const worse  = violDiff > 0 || scoreDiff < 0;
  const Icon = better ? TrendingDown : worse ? TrendingUp : Minus;
  const tone = better ? 'bg-sage/10 text-sage-700' : worse ? 'bg-coral/10 text-coral-700' : 'bg-gray-100 text-body';
  return (
    <div>
      <div className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${tone}`}>
        <Icon size={14} aria-hidden="true" />
        {violDiff === 0 && scoreDiff === 0 ? 'No change since the last scan' : (
          <>
            {violDiff === 0 ? 'Same failed rules' : `${Math.abs(violDiff)} ${violDiff < 0 ? 'fewer' : 'more'} failed rule${Math.abs(violDiff) === 1 ? '' : 's'}`}
            {scoreDiff !== 0 && ` · score ${scoreDiff > 0 ? '+' : ''}${scoreDiff}`}
          </>
        )}
      </div>
      <p className="text-xs text-body mt-1.5 mb-0 tabular-nums">
        Before: {prevScan.totalViolations} rules failed · {prevScan.score}/100
        {prevScan.url && prevScan.url !== scanUrl && (
          <span className="block truncate font-mono text-[11px]" title={prevScan.url}>{prevScan.url}</span>
        )}
      </p>
      {violDiff > 0 && <p className="text-xs text-coral-700 mt-1 mb-0">Review recent changes.</p>}
    </div>
  );
}

// ─── Other screen sizes ──────────────────────────────────────────────────────

function ViewportComparisonPanel({ scanUrl, currentViolations }) {
  const currentScore = nsComputeScore(currentViolations);
  const currentTotal = currentViolations.length;

  const [vpResults, setVpResults] = useState(() => p4loadVpResults(scanUrl));
  const [scanning, setScanning]   = useState(null);

  const pollJob = (jobId) => new Promise((resolve) => {
    const iv = setInterval(async () => {
      try {
        const r = await apiFetch(`/api/scan/${jobId}`);
        const d = await r.json();
        const s = d.job?.status;
        if (s === 'completed' || s === 'failed') {
          clearInterval(iv);
          resolve(s === 'completed' ? (d.job?.result ?? null) : null);
        }
      } catch { clearInterval(iv); resolve(null); }
    }, 2500);
  });

  const runScan = async (vp) => {
    if (!scanUrl) return;
    setScanning(vp.id);
    try {
      const res  = await apiFetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: scanUrl, includeBestPractices: false }),
      });
      const data = await res.json();
      if (!data.ok) { setScanning(null); return; }
      const result = await pollJob(data.jobId);
      if (result) {
        const viol    = result?.axeResult?.violations ?? [];
        const updated = { ...(vpResults || {}), [vp.id]: { violations: viol.length, score: nsComputeScore(viol) } };
        setVpResults(updated);
        p4saveVpResults(scanUrl, updated);
      }
    } catch {}
    setScanning(null);
  };

  const rows = P4_VIEWPORTS.map(vp => ({
    ...vp,
    isBase: vp.id === 'desktop',
    data:   vp.id === 'desktop' ? { violations: currentTotal, score: currentScore } : (vpResults?.[vp.id] ?? null),
  }));

  return (
    <div>
      <p className="text-xs text-body mt-0 mb-2 leading-snug">
        Scan the same page at other screen sizes to catch layout-specific problems.
      </p>
      <ul className="m-0 p-0 list-none space-y-1">
        {rows.map(vp => (
          <li key={vp.id} className="flex items-center gap-2 h-8 px-2 rounded-lg bg-gray-50 text-xs">
            <span className="w-[84px] flex-shrink-0 font-semibold text-ink">
              {vp.label} <span className="font-normal text-body">{vp.width}</span>
            </span>
            {vp.data ? (
              <>
                <span className="text-body tabular-nums truncate">{vp.data.violations} violations · {vp.data.score}/100</span>
                {vp.isBase ? (
                  <span className="ml-auto text-[11px] font-semibold text-teal">This scan</span>
                ) : vp.data.violations !== currentTotal ? (
                  <span className={`ml-auto text-[11px] font-bold ${vp.data.violations > currentTotal ? 'text-coral-700' : 'text-sage-700'}`}>
                    {vp.data.violations > currentTotal ? '+' : ''}{vp.data.violations - currentTotal}
                  </span>
                ) : (
                  <span className="ml-auto text-[11px] text-body">No diff</span>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => runScan(vp)}
                disabled={!!scanning}
                className="ml-auto inline-flex items-center gap-1.5 font-semibold text-teal hover:underline disabled:opacity-50 disabled:no-underline"
              >
                {scanning === vp.id ? <><Loader2 size={12} className="animate-spin" /> Scanning…</> : `Scan ${vp.label}`}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Main scan results view ──────────────────────────────────────────────────

export default function ScanResults({ violations, passes, incomplete = [], scanRan, scanUrl, onReset, screenshot, screenshotType, sessionId }) {
  const { navigate } = useApp();
  const [filterImpact, setFilterImpact] = useState('all');
  const [pageScreenshotOpen, setPageScreenshotOpen] = useState(false);
  const hasPageScreenshot = typeof screenshot === 'string' && screenshot.trim().length > 0;
  const pageScreenshotType = (typeof screenshotType === 'string' && screenshotType.trim()) || 'image/jpeg';
  const [groupMode, setGroupMode]       = useState('rule');
  const [searchQuery, setSearchQuery]   = useState('');
  const [wcagFilter, setWcagFilter]     = useState('all');
  const savedRef = useRef(false);
  const [highlightSection, setHighlight]  = useState(null);
  const hlTimerRef                        = useRef(null);
  // Which severity groups are open (null = only the worst one).
  const [openGroups, setOpenGroups] = useState(null);

  // Element count (one per affected node), not rule count — matches how axe
  // DevTools' own "Total Issues" tallies (a single rule violated by 7
  // elements reads as 7, not 1).
  const violCount       = useCountUp(nsTotalElementCount(violations));
  const passCount       = useCountUp(passes.length);

  const score     = nsComputeScore(violations);
  const gradeInfo = nsScoreGradeInfo(score);
  const sevBreak  = nsBuildSeverityBreakdown(violations);
  const risk      = p4riskLevel(score, sevBreak);
  const wcagLabel = p4wcagLabel(violations);
  const topIssues = nsBuildTopIssues(violations).slice(0, 5);
  const maxCount  = topIssues.length > 0 ? topIssues[0].count : 1;

  const [prevScan, setPrevScan] = useState(null);

  // Load previous scan: localStorage fast path, DB fallback for first-session visits
  useEffect(() => {
    if (!scanUrl) return;
    const cached = loadPrevScan(scanUrl);
    if (cached) { setPrevScan(cached); return; }
    apiFetch(`/api/history/prev-scan?url=${encodeURIComponent(scanUrl)}`)
      .then(r => r.json())
      .then(d => { if (d.ok && d.scan) setPrevScan(d.scan); })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!savedRef.current && scanRan) {
      savedRef.current = true;
      saveScanSummary(scanUrl, { url: scanUrl, score, totalViolations: violations.length, sevBreak });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredViolations = filterImpact === 'all'
    ? violations
    : violations.filter(v => (v.impact || 'minor').toLowerCase() === filterImpact);

  const searchFiltered = searchQuery.trim()
    ? filteredViolations.filter(v => {
        const q = searchQuery.toLowerCase();
        return (
          (v.help        || '').toLowerCase().includes(q) ||
          (v.id          || '').toLowerCase().includes(q) ||
          getRuleTitle(v.id).toLowerCase().includes(q) ||
          (v.description || '').toLowerCase().includes(q)
        );
      })
    : filteredViolations;

  // Worst first, then by how many elements are affected — so the top of the list is what to fix first.
  const SEV_ORDER = { critical: 0, serious: 1, moderate: 2, minor: 3 };
  const impactOf = (v) => (v.impact || 'minor').toLowerCase();
  const finalViolations = [...(wcagFilter === 'all'
    ? searchFiltered
    : searchFiltered.filter(v => p4wcagLevel(v) === wcagFilter))]
    .sort((a, b) =>
      (SEV_ORDER[impactOf(a)] ?? 3) - (SEV_ORDER[impactOf(b)] ?? 3)
      || (b.nodes?.length ?? 0) - (a.nodes?.length ?? 0));

  const impactCount = (imp) => violations.filter(v => impactOf(v) === imp).length;
  const worstImpact = NS_IMPACT_FILTER.find(imp => impactCount(imp) > 0) ?? 'critical';

  const flash = useCallback(() => {
    if (hlTimerRef.current) clearTimeout(hlTimerRef.current);
    setHighlight('violations');
    hlTimerRef.current = setTimeout(() => setHighlight(null), 1600);
  }, []);

  const scrollToList = () => {
    setTimeout(() => document.getElementById('ns-violations-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
    flash();
  };

  const scrollToViolation = (ruleId) => {
    setFilterImpact('all');
    setSearchQuery('');
    setWcagFilter('all');
    const imp = impactOf(violations.find(v => v.id === ruleId) || {});
    setOpenGroups(prev => new Set([...(prev ?? [worstImpact]), imp]));
    setTimeout(() => {
      document.getElementById(`nsvi-${ruleId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const areaGroups = groupMode === 'area' ? nsGroupByArea(finalViolations) : [];
  const hasActiveFilter = filterImpact !== 'all' || searchQuery.trim() || wcagFilter !== 'all';
  const clearFilters = () => { setFilterImpact('all'); setSearchQuery(''); setWcagFilter('all'); };
  // Long unfiltered lists are grouped by severity, worst group open.
  const sevGroups = NS_IMPACT_FILTER.map(key => ({ key, items: finalViolations.filter(v => impactOf(v) === key) })).filter(g => g.items.length);
  const useSevGroups = groupMode === 'rule' && !hasActiveFilter && finalViolations.length > 5;
  const groupOpen = (k) => (openGroups ? openGroups.has(k) : k === worstImpact);
  const toggleGroup = (k) => setOpenGroups(prev => {
    const n = new Set(prev ?? [worstImpact]);
    n.has(k) ? n.delete(k) : n.add(k);
    return n;
  });

  const row = (v, i) => (
    <div key={v.id ?? i} id={`nsvi-${v.id ?? i}`}>
      <ViolationRow violation={v} pageUrl={scanUrl} sessionId={sessionId} />
    </div>
  );

  return (
    <div className="space-y-3 stagger">

      {/* Summary: where the scan stands at a glance */}
      <section
        aria-label="Scan summary"
        className="card accent-top px-4 py-3.5 shadow-pop border-teal/25 bg-gradient-to-br from-white via-white to-teal/[0.07]"
        style={scanRan ? { '--accent': scoreColor(score) } : undefined}
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {scanRan ? (
            <>
              <ScoreRing light value={score} color={scoreColor(score)} className="w-20 h-20" />
              <div className="min-w-0 flex-1 basis-[260px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-sage-700 bg-sage/10 rounded-full px-2 py-0.5 flex-shrink-0">
                    <CheckCircle size={12} aria-hidden="true" /> Scan complete
                  </span>
                  <a href={scanUrl} target="_blank" rel="noreferrer" className="text-xs text-body hover:text-teal hover:underline truncate min-w-0" title={scanUrl}>
                    {scanUrl}
                  </a>
                </div>
                <p className="font-heading font-semibold text-lg text-ink m-0 mt-1 leading-tight">
                  Grade {gradeInfo.grade} <span className="font-normal text-body text-sm">· {nsScoreMessage(score)}</span>
                </p>
                <p className="m-0 mt-1 inline-flex flex-wrap items-center gap-1.5 text-xs text-ink">
                  <span className={`inline-flex items-center px-1.5 h-5 rounded font-semibold border border-solid ${risk.badgeCls}`}>{risk.level} risk</span>
                  <ArrowRight size={12} className="text-gray-500" aria-hidden="true" />
                  <span><span className="text-body">Start here:</span> {risk.action}</span>
                  <span className="text-body hidden sm:inline">· {wcagLabel}</span>
                </p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <StatTile
                  value={violCount} label="Violations" tone="text-coral-700"
                  onClick={violations.length > 0 ? scrollToList : undefined}
                  aria-label={`${nsTotalElementCount(violations)} violations. Jump to the list`}
                />
                <StatTile value={passCount} label="Rules passed" tone="text-sage-700" />
                {incomplete.length > 0 && <StatTile value={incomplete.length} label="To review" tone="text-amber-800" />}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-start gap-2.5 text-amber-800 bg-amber/10 px-3 py-2.5 rounded-lg">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs leading-relaxed m-0">
                No data came back. The page may have blocked the scanner (bot protection, a security policy, or a login wall).
              </p>
            </div>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setPageScreenshotOpen(true)}
              disabled={!hasPageScreenshot}
              title={hasPageScreenshot ? 'See the page as it was tested' : 'No screenshot was captured for this scan'}
              className="btn-secondary"
            >
              <Monitor size={14} /> View screenshot
            </button>
            <button type="button" onClick={() => navigate('scan-history')} className="btn-secondary">
              <History size={14} /> History
            </button>
            <button type="button" onClick={onReset} className="btn-primary">
              <RotateCcw size={14} /> Scan another
            </button>
          </div>
        </div>
        {scanRan && sevBreak && NS_SEVERITY_ROWS.some(({ key }) => sevBreak[key]) && (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-body" aria-label="Elements by severity">
            {NS_SEVERITY_ROWS.map(({ key, label }) => (sevBreak[key] || 0) > 0 && (
              <span key={key} className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: SEV_COLORS[key] }} aria-hidden="true" />
                {label} <strong className="font-semibold text-ink tabular-nums">{sevBreak[key]}</strong>
              </span>
            ))}
          </div>
        )}
      </section>

      {scanRan && (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-3 items-start">
          <div className="min-w-0 space-y-3">
            {violations.length > 0 ? (
              <section
                id="ns-violations-section"
                aria-label="Violations"
                className={`card transition-[border-color,box-shadow] duration-500 ${highlightSection === 'violations' ? '!border-teal/50 ring-2 ring-teal/20' : ''}`}
              >
                <div className="px-3 py-2.5 border-0 border-b border-solid border-gray-100 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-heading font-semibold text-base text-ink m-0 mr-auto">
                      Violations <span className="text-sm font-normal text-body">({finalViolations.length}{hasActiveFilter ? ` of ${violations.length}` : ''})</span>
                    </h2>
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500 pointer-events-none" aria-hidden="true" />
                      <label className="sr-only" htmlFor="ns-search">Search violations</label>
                      <input
                        id="ns-search"
                        type="search"
                        placeholder="Search violations…"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        className="field-sm !pl-8 !w-44"
                      />
                    </div>
                    <label className="sr-only" htmlFor="ns-level">WCAG level</label>
                    <select id="ns-level" value={wcagFilter} onChange={e => setWcagFilter(e.target.value)} className="field-sm !w-auto cursor-pointer">
                      <option value="all">All levels</option>
                      <option value="A">WCAG A</option>
                      <option value="AA">WCAG AA</option>
                      <option value="BP">Best practice</option>
                    </select>
                    <div role="group" aria-label="Group issues" className="inline-flex items-center gap-0.5 p-0.5 h-8 rounded-lg bg-white border border-solid border-gray-300">
                      {[['rule', 'By rule'], ['area', 'By area']].map(([id, label]) => (
                        <button key={id} type="button" onClick={() => setGroupMode(id)} aria-pressed={groupMode === id}
                          className={`px-2.5 h-[26px] rounded-md text-xs font-medium transition-colors ${groupMode === id ? 'bg-teal text-white font-semibold' : 'text-ink hover:bg-gray-100'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filter by severity">
                    <button type="button" onClick={() => setFilterImpact('all')} aria-pressed={filterImpact === 'all'}
                      className={`${SEV_CHIP} px-3 ${filterImpact === 'all' ? 'bg-ink text-white border-ink' : 'bg-white text-ink border-gray-300 hover:border-gray-400'}`}>
                      All · {violations.length}
                    </button>
                    {NS_IMPACT_FILTER.map((imp) => {
                      const count = impactCount(imp);
                      if (count === 0) return null;
                      const on = filterImpact === imp;
                      return (
                        <button key={imp} type="button" onClick={() => setFilterImpact(on ? 'all' : imp)} aria-pressed={on}
                          className={`${SEV_CHIP} gap-1.5 ${on ? SEV_CHIP_STYLE[imp].on : SEV_CHIP_STYLE[imp].off}`}>
                          <span className="w-1.5 h-1.5 rounded-full" style={{ background: on ? '#fff' : SEV_COLORS[imp] }} aria-hidden="true" />
                          {imp.charAt(0).toUpperCase() + imp.slice(1)} · {count}
                        </button>
                      );
                    })}
                    {hasActiveFilter && (
                      <button type="button" onClick={clearFilters} className="ml-1 inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline">
                        <X size={12} /> Clear filters
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-3 space-y-3">
                  {/* Fix all: every auto-fixable issue on this page in one PR */}
                  <FixPageBar violations={violations} pageUrl={scanUrl} sessionId={sessionId} />

                  {finalViolations.length === 0 ? (
                    <div className="text-center py-5">
                      <p className="text-sm text-body m-0">No violations match your filters.</p>
                      <button type="button" onClick={clearFilters} className="mt-2 text-xs font-semibold text-teal hover:underline">Clear all filters</button>
                    </div>
                  ) : groupMode === 'area' ? (
                    <div className="space-y-4">
                      {areaGroups.map(({ area, violations: aViolations }) => (
                        <div key={area}>
                          <div className="flex items-center gap-2 mb-1.5 px-1">
                            <p className="text-[11px] font-bold uppercase tracking-widest text-body m-0">{area}</p>
                            <span className="text-[11px] font-semibold text-body bg-gray-100 px-1.5 rounded-full">{aViolations.length}</span>
                          </div>
                          <div className="space-y-1.5">{aViolations.map(row)}</div>
                        </div>
                      ))}
                    </div>
                  ) : useSevGroups ? (
                    <div className="space-y-2">
                      {sevGroups.map(({ key, items }) => {
                        const open = groupOpen(key);
                        const els = items.reduce((n, v) => n + (v.nodes?.length ?? 1), 0);
                        return (
                          <div key={key}>
                            <button type="button" onClick={() => toggleGroup(key)} aria-expanded={open}
                              className="w-full flex items-center gap-2 h-10 px-2.5 rounded-lg bg-gray-50 border border-solid border-gray-200 text-left cursor-pointer hover:bg-gray-100 transition-colors">
                              <ChevronDown size={14} aria-hidden="true" className={`text-gray-500 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
                              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: SEV_COLORS[key] }} aria-hidden="true" />
                              <span className="font-heading font-semibold text-sm text-ink">{key.charAt(0).toUpperCase() + key.slice(1)}</span>
                              <span className="text-xs text-body truncate">{SEV_HINT[key]}</span>
                              <span className="ml-auto text-xs text-body tabular-nums flex-shrink-0">
                                {items.length} {items.length === 1 ? 'rule' : 'rules'} · {els} elements
                              </span>
                            </button>
                            {open && <div className="space-y-1.5 mt-1.5">{items.map(row)}</div>}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-1.5">{finalViolations.map(row)}</div>
                  )}
                </div>
              </section>
            ) : (
              <section className="card px-6 py-8 text-center">
                <div className="w-12 h-12 rounded-xl bg-teal/10 flex items-center justify-center mx-auto mb-3">
                  <CheckCircle className="w-6 h-6 text-teal" aria-hidden="true" />
                </div>
                <p className="font-heading font-bold text-xl text-ink m-0 mb-1">Excellent accessibility</p>
                <div className={`inline-flex items-baseline gap-1.5 rounded-full px-3 py-0.5 mb-2 ${gradeInfo.badgeCls}`}>
                  <span className="font-heading font-bold text-lg">{score}</span>
                  <span className="text-xs opacity-80">/ 100 · Grade {gradeInfo.grade}</span>
                </div>
                <p className="text-sm text-body max-w-md mx-auto m-0 leading-relaxed">
                  No accessibility violations detected.{passes.length > 0 ? ` ${passes.length} rules passed.` : ''}{' '}
                  Automated tools catch roughly a third of WCAG issues, so a manual check with a keyboard and screen reader is still worth doing.
                </p>
              </section>
            )}

            {/* Needs manual review — axe's "incomplete" results: not a confirmed
                violation, but axe couldn't automatically tell pass from fail
                (e.g. a contrast check it can't resolve), so a human needs to look. */}
            {incomplete.length > 0 && (
              <div id="ns-incomplete-section">
                <HelperCard icon={AlertTriangle} title={`Needs manual review (${incomplete.length})`} hint="Couldn't confirm pass or fail" collapsible defaultOpen={false}>
                  <p className="text-xs text-body m-0">Axe couldn&apos;t automatically confirm these pass or fail — a quick manual check is needed.</p>
                  <IncompleteList incomplete={incomplete} />
                </HelperCard>
              </div>
            )}
          </div>

          <div role="group" aria-label="Report helpers" className="space-y-3 lg:sticky lg:top-3 min-w-0">
            {topIssues.length > 0 && (
              <HelperCard icon={Flame} title="Fix these first" hint="by elements">
                <ul className="m-0 p-0 list-none space-y-0.5">
                  {topIssues.map(issue => (
                    <li key={issue.id}>
                      <button type="button" onClick={() => scrollToViolation(issue.id)} title={issue.title}
                        className="w-full flex items-center gap-2 px-1.5 h-8 rounded-md text-left cursor-pointer hover:bg-teal/5 transition-colors">
                        <span className="flex-1 min-w-0 text-xs font-medium text-ink truncate">{issue.title}</span>
                        <span className="w-10 h-1 bg-gray-100 rounded-full overflow-hidden flex-shrink-0">
                          <span className="block h-full bg-teal rounded-full" style={{ width: `${Math.round((issue.count / maxCount) * 100)}%` }} />
                        </span>
                        <span className="text-xs font-bold text-coral-700 tabular-nums w-5 text-right flex-shrink-0">{issue.count}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </HelperCard>
            )}
            <HelperCard icon={History} title="Since last scan">
              <ScanComparison currentScore={score} currentTotal={violations.length} scanUrl={scanUrl} prevScan={prevScan} />
            </HelperCard>
            <HelperCard icon={Monitor} title="Other screen sizes" hint="Beta" collapsible defaultOpen={false}>
              <ViewportComparisonPanel scanUrl={scanUrl} currentViolations={violations} />
            </HelperCard>
            {scanUrl && (
              <HelperCard icon={Layers} title="Go deeper">
                <p className="text-xs text-body mt-0 mb-2 leading-snug">Keyboard navigation, color contrast, focus order and more with Assistive Testing.</p>
                <AssistiveTestDropdown scanUrl={scanUrl} sessionId={sessionId} />
              </HelperCard>
            )}
          </div>
        </div>
      )}

      {scanRan && scanUrl && <AssistiveResultsPanel sessionId={sessionId} />}

      {pageScreenshotOpen && hasPageScreenshot && (
        <ScreenshotModal
          src={`data:${pageScreenshotType};base64,${screenshot.trim()}`}
          title="Page as tested"
          onClose={() => setPageScreenshotOpen(false)}
        />
      )}
    </div>
  );
}
