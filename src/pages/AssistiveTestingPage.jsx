import { useState, useCallback, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../utils/api';
import { Play, AlertCircle, Link2, CheckCircle2, CircleMinus, Info, ArrowRight, ExternalLink, Check, SlidersHorizontal } from 'lucide-react';
import ScanProgress from '../components/newscan/ScanProgress';
import ScoreGauge from '../components/ui/ScoreGauge';
import AssistiveResultView, { MODULE_LABELS } from '../components/assistive/AssistiveResultView';
import { resultIssueCount } from '../components/assistive/ResultParts';
import { MODULES, buildAssistiveResult } from '../config/assistiveModules';
import './NewScanPage.css'; // ScanProgress loader styles

// axe rule tag each module roughly corresponds to, so "needs review" history
// items can be attributed to the module that most likely flagged them —
// approximate, but grounded in each module's real endpoint/description.
const SCAN_TYPE_TO_MODULE_ID = { keyboard: 'keyboard', contrast: 'color-contrast', 'page-structure': 'page-structure', forms: 'forms', 'screen-reader': 'screen-reader' };

function timeAgo(ts) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

// ─── Module card: a checkbox that includes the module in the next run ───────
function ModuleCard({ mod, checked, onToggle, disabled }) {
  const Icon = mod.icon;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onToggle(mod.id, !checked)}
      title={`Include ${mod.label} in the next test run`}
      className={`group relative flex items-start gap-3 p-3 rounded-xl border text-left transition-[border-color,background-color,box-shadow,transform] duration-150 active:scale-[0.99] disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 ${
        checked ? 'border-teal bg-teal/[0.05] shadow-soft' : 'border-gray-200 bg-white hover:border-teal/40 hover:bg-gray-50'
      }`}
    >
      <span className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${checked ? 'bg-teal text-white' : 'bg-iris-100 text-iris-700'}`}>
        <Icon size={15} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 pr-6">
        <span className="block text-sm font-semibold text-ink">{mod.label}</span>
        <span className="block text-xs text-body leading-snug">{mod.description}</span>
      </span>
      <span
        aria-hidden="true"
        className={`absolute top-3 right-3 w-4 h-4 rounded-full border flex items-center justify-center transition-[background-color,border-color] duration-150 ${
          checked ? 'bg-teal border-teal' : 'border-gray-300 bg-white group-hover:border-teal/50'
        }`}
      >
        {checked && <Check size={10} className="text-white" strokeWidth={3} />}
      </span>
    </button>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────
export default function AssistiveTestingPage() {
  const {
    pendingAssistiveUrl, setPendingAssistiveUrl,
    pendingAssistiveModule, setPendingAssistiveModule,
    setAssistiveResult, navigate, setPendingScanHistoryTab,
  } = useApp();
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const assisted = false; // the backend opens a visible window by itself when a site wants a person
  const [autoRun, setAutoRun] = useState(false);
  const [history, setHistory] = useState([]);
  const [selectedModuleIds, setSelectedModuleIds] = useState(() => new Set(['keyboard']));
  // Results from the most recent multi-module run, shown on this page as
  // report tabs since there's no single results page for more than one module.
  const [multiResults, setMultiResults] = useState([]);
  const [view, setView] = useState('pick'); // 'pick' | 'results'
  const [activeReportId, setActiveReportId] = useState(null);
  // Coverage reflects real history, but only once a test has actually run in
  // this visit — otherwise a URL that happens to have old history looks like
  // it was already tested before the user has clicked "Start test".
  const [hasTestedThisSession, setHasTestedThisSession] = useState(false);

  const toggleModuleSelected = useCallback((id, isChecked) => {
    setSelectedModuleIds((prev) => {
      const next = new Set(prev);
      if (isChecked) next.add(id); else next.delete(id);
      return next;
    });
  }, []);

  useEffect(() => {
    if (pendingAssistiveUrl) {
      setUrl(pendingAssistiveUrl);
      setPendingAssistiveUrl('');
    }
    if (pendingAssistiveModule) {
      setSelectedModuleIds(new Set([pendingAssistiveModule]));
      setPendingAssistiveModule(null);
      setAutoRun(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (autoRun && url.trim()) {
      setAutoRun(false);
      handleRunTest();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, url]);

  // Powers the coverage gauge and recent tests — real history, not fabricated data.
  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/assistive-history')
      .then(res => res.json())
      .then(data => { if (!cancelled && data.ok && Array.isArray(data.items)) setHistory(data.items); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const activeModules = MODULES.filter((m) => m.status === 'active');
  const plannedModules = MODULES.filter((m) => m.status !== 'active');
  const selectedCount = activeModules.filter((m) => selectedModuleIds.has(m.id)).length;
  const allSelected = selectedCount === activeModules.length;

  // Most recent history record per active module, matched against the
  // current URL — 'passed' -> Completed, failed -> Needs review, none -> Not tested.
  const moduleStatus = useMemo(() => {
    const trimmed = url.trim();
    const status = {};
    for (const mod of activeModules) {
      const scanTypeKeys = Object.entries(SCAN_TYPE_TO_MODULE_ID).filter(([, v]) => v === mod.id).map(([k]) => k);
      const matches = history.filter(h => h.url === trimmed && scanTypeKeys.includes(h.scan_type));
      const latest = matches.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0];
      status[mod.id] = !latest ? 'not-tested' : latest.passed ? 'passed' : 'needs-review';
    }
    return status;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, url]);

  const coverage = useMemo(() => {
    const values = Object.values(moduleStatus);
    const passed = values.filter(v => v === 'passed').length;
    const needsReview = values.filter(v => v === 'needs-review').length;
    const notTested = values.length - passed - needsReview + plannedModules.length;
    const totalModules = activeModules.length + plannedModules.length;
    const percentComplete = totalModules > 0 ? Math.round(((passed + needsReview) / totalModules) * 100) : 0;
    return { passed, needsReview, notTested, percentComplete };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleStatus]);

  const recent = useMemo(() => {
    const label = (scanType) => MODULES.find((m) => m.id === SCAN_TYPE_TO_MODULE_ID[scanType])?.label ?? scanType;
    return [...history]
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, 5)
      .map((h) => ({ id: h.id ?? `${h.url}-${h.timestamp}`, url: h.url, module: label(h.scan_type), passed: !!h.passed, label: h.timestamp ? timeAgo(h.timestamp) : '' }));
  }, [history]);

  // Runs every checked module. They all run on one page load (one request);
  // when exactly one ran, its full results page opens — with several, there's
  // no single result to navigate to, so each module's real result is shown
  // here as a report tab instead (see multiResults / the JSX further down).
  const handleRunTest = useCallback(async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Please enter a URL to test.');
      return;
    }
    const idsToRun = activeModules.filter((m) => selectedModuleIds.has(m.id)).map((m) => m.id);
    if (idsToRun.length === 0) {
      setError('Select at least one test module.');
      return;
    }

    setLoading(true);
    setError('');
    setMultiResults([]);
    setView('pick');

    const okResults = []; // [{ id, built }]
    let firstError = '';

    // One request for every selected module: the server loads the page once and
    // runs them all on it (was one request — and one full page load — per module).
    const mods = idsToRun.map((id) => MODULES.find((m) => m.id === id)).filter((m) => m && m.status === 'active');
    try {
      const res = await apiFetch('/api/assisted/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed, modules: mods.map((m) => m.id), assisted }),
      });
      const data = await res.json();
      if (!data.ok) {
        firstError = data.error || 'Test failed.';
      } else {
        for (const mod of mods) {
          const result = data.results?.[mod.id];
          // A module that hit a bot-protection page reports it in result.errors —
          // show that instead of results from the verification page.
          const blocked = (result?.errors || []).find((e) => /bot protection|verification/i.test(e));
          if (!result || result.ok === false || blocked) {
            firstError ||= `${mod.label}: ${blocked || result?.errors?.[0] || 'Test failed.'}`;
          } else {
            okResults.push({ id: mod.id, built: buildAssistiveResult(result, mod.id, trimmed) });
          }
        }
      }
    } catch {
      firstError = 'Network error. Please check your connection and try again.';
    }

    setLoading(false);
    setHasTestedThisSession(true);
    if (firstError) setError(firstError);

    // Refresh coverage / recent tests with whatever just ran.
    apiFetch('/api/assistive-history')
      .then((res) => res.json())
      .then((data) => { if (data.ok && Array.isArray(data.items)) setHistory(data.items); })
      .catch(() => {});

    if (idsToRun.length === 1 && okResults.length === 1) {
      setAssistiveResult(okResults[0].built);
      navigate('assistive-results');
    } else {
      setMultiResults(okResults);
      if (okResults.length > 0) {
        // Open the first report that has something to fix.
        const firstFailing = okResults.find((r) => !resultIssueCount(r.built).passed);
        setActiveReportId((firstFailing ?? okResults[0]).id);
        setView('results');
      }
    }
  }, [url, assisted, selectedModuleIds, activeModules, setAssistiveResult, navigate]);

  const showCoverage = Boolean(url.trim() && hasTestedThisSession);
  const cov = coverage;
  const showResults = !loading && view === 'results' && multiResults.length > 0;
  const activeReport = multiResults.find((r) => r.id === activeReportId) ?? multiResults[0];

  return (
    <div className="flex-1 h-full overflow-y-auto bg-ivory page-enter">

      {/* HEADER: title, URL, run */}
      <div
        className={`sticky top-0 z-20 bg-ivory px-5 pt-4 pb-3 ${showResults ? 'shadow-[0_8px_10px_-8px_rgba(16,24,32,0.22)]' : ''}`}
        style={{ WebkitBackdropFilter: 'blur(8px)', backdropFilter: 'blur(8px)' }}
      >
        <div className="flex items-baseline gap-2 flex-wrap mb-2">
          <h1 className="font-heading font-semibold text-2xl text-ink m-0">Assistive testing</h1>
          <p className="text-sm text-body m-0">Validate real interaction patterns beyond automated scans</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <label htmlFor="assistive-url" className="sr-only">Target URL</label>
            <Link2 className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500 pointer-events-none" aria-hidden="true" />
            <input
              id="assistive-url"
              type="url"
              value={url}
              disabled={loading}
              onChange={(e) => { setUrl(e.target.value); setHasTestedThisSession(false); setError(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') handleRunTest(); }}
              placeholder="https://example.com"
              className="input-base !pl-8 !h-9"
              aria-describedby={error ? 'assistive-url-error' : undefined}
              aria-invalid={error ? 'true' : undefined}
            />
          </div>
          <button
            type="button"
            onClick={() => handleRunTest()}
            disabled={!url.trim() || loading || selectedCount === 0}
            title={selectedCount === 0 ? 'Select at least one test module' : undefined}
            className="btn-primary !h-9 !px-4"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {loading ? 'Running…' : selectedCount > 1 ? `Start test · ${selectedCount} modules` : 'Start test'}
          </button>
        </div>

        {error && (
          <div id="assistive-url-error" className="alert-danger mt-2" role="alert">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Report tabs for a multi-module run */}
        {showResults && (
          <div className="mt-3 pt-3 border-t border-gray-200 flex items-center gap-3">
            <div role="tablist" aria-label="Reports from this run" className="flex gap-1.5 overflow-x-auto flex-1 min-w-0">
              {multiResults.map(({ id, built }) => {
                const mod = MODULES.find((m) => m.id === id);
                const Icon = mod?.icon;
                const { count, passed } = resultIssueCount(built);
                const selected = activeReport?.id === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`assistive-report-tab-${id}`}
                    aria-selected={selected}
                    aria-controls="assistive-report-panel"
                    onClick={() => setActiveReportId(id)}
                    className={`flex items-center gap-2 h-9 pl-3 pr-2.5 rounded-lg border whitespace-nowrap flex-shrink-0 transition-[background-color,border-color,box-shadow] duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 ${
                      selected ? 'bg-white border-teal shadow-soft' : 'bg-white/60 border-gray-200 hover:border-teal/40 hover:bg-white'
                    }`}
                  >
                    {Icon && <Icon size={15} className={selected ? 'text-teal' : 'text-gray-500'} aria-hidden="true" />}
                    <span className={`text-sm ${selected ? 'font-semibold text-ink' : 'font-medium text-body'}`}>{MODULE_LABELS[id] ?? id}</span>
                    <span className={`text-[11px] font-semibold px-2 h-5 inline-flex items-center rounded-full tabular-nums ${passed ? 'bg-sage/10 text-sage-700' : 'bg-coral/10 text-coral-700'}`}>
                      {passed ? 'Passed' : `${count} to fix`}
                    </span>
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setView('pick')} className="btn-secondary flex-shrink-0">
              <SlidersHorizontal size={14} aria-hidden="true" /> Change modules
            </button>
          </div>
        )}
      </div>

      <div className={`grid gap-4 items-start px-5 pb-5 ${showResults ? 'pt-3' : 'pt-5 lg:grid-cols-[1fr_320px]'}`}>
        {/* ── MAIN COLUMN ── */}
        <div className="space-y-4 min-w-0">
          {loading ? (
            <div className="card">
              <ScanProgress bare url={url} />
            </div>
          ) : showResults ? (
            <section aria-label="Test results">
              <div
                key={activeReport?.id}
                id="assistive-report-panel"
                role="tabpanel"
                aria-labelledby={activeReport ? `assistive-report-tab-${activeReport.id}` : undefined}
                className="tab-fade"
              >
                {activeReport && <AssistiveResultView result={activeReport.built} />}
              </div>
            </section>
          ) : (
            <section aria-labelledby="assistive-modules-title">
              <div className="flex items-center justify-between gap-3 mb-2">
                <div>
                  <h2 id="assistive-modules-title" className="font-heading font-semibold text-base text-ink m-0">What to test</h2>
                  <p className="text-xs text-body m-0">Pick one or more modules. They all run on a single page load.</p>
                </div>
                <div className="flex items-center gap-3 text-xs flex-shrink-0">
                  <span className="text-body tabular-nums">{selectedCount} of {activeModules.length} selected</span>
                  <button
                    type="button"
                    onClick={() => setSelectedModuleIds(allSelected ? new Set() : new Set(activeModules.map((m) => m.id)))}
                    className="font-semibold text-teal hover:underline"
                  >
                    {allSelected ? 'Clear' : 'Select all'}
                  </button>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5" role="group" aria-labelledby="assistive-modules-title">
                {activeModules.map((mod) => (
                  <ModuleCard
                    key={mod.id}
                    mod={mod}
                    disabled={loading}
                    checked={selectedModuleIds.has(mod.id)}
                    onToggle={toggleModuleSelected}
                  />
                ))}
              </div>
              {plannedModules.length > 0 && (
                <p className="mt-3 mb-0 text-xs text-body">
                  <span className="font-semibold text-gray-500">Coming soon:</span>{' '}
                  {plannedModules.map((m) => m.label).join(' · ')}
                </p>
              )}
            </section>
          )}

          {!loading && view === 'pick' && multiResults.length > 0 && (
            <button
              type="button"
              onClick={() => setView('results')}
              className="w-full flex items-center gap-2 h-10 px-3 rounded-xl border border-teal/30 bg-teal/[0.05] text-left text-sm hover:bg-teal/10 transition-colors"
            >
              <CheckCircle2 size={15} className="text-teal flex-shrink-0" aria-hidden="true" />
              <span className="font-semibold text-ink">Last run: {multiResults.length} report{multiResults.length !== 1 ? 's' : ''} ready</span>
              <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-teal">View results <ArrowRight size={12} aria-hidden="true" /></span>
            </button>
          )}
        </div>

        {/* ── SIDEBAR ── */}
        {!showResults && (
          <div role="group" aria-label="Coverage and history" className="space-y-3 lg:sticky lg:top-[132px]">
            <div className="card p-4">
              <p className="font-heading font-semibold text-base text-ink m-0 mb-3">
                Test coverage
              </p>
              {showCoverage && <div>
                <div className="flex justify-center mb-3">
                  <ScoreGauge score={cov.percentComplete} label="Complete" color="#0F766E" size={110} />
                </div>
                <div className="space-y-2">
                  {[
                    { n: cov.passed, label: 'Passed', Icon: CheckCircle2, tone: 'bg-sage/15 text-sage-700' },
                    { n: cov.needsReview, label: 'Needs review', Icon: AlertCircle, tone: 'bg-amber/15 text-amber-800' },
                    { n: cov.notTested, label: 'Not tested', Icon: CircleMinus, tone: 'bg-gray-100 text-gray-500' },
                  ].map(({ n, label, Icon, tone }) => (
                    <div key={label} className="flex items-center gap-2.5 text-sm">
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${tone}`}><Icon size={12} /></span>
                      <span className="font-semibold text-ink tabular-nums">{n}</span>
                      <span className="text-body">{label}</span>
                    </div>
                  ))}
                </div>
              </div>}
              {showCoverage ? (
                <button
                  type="button"
                  onClick={() => { setPendingScanHistoryTab('all'); navigate('scan-history'); }}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline"
                >
                  View full results <ArrowRight size={12} aria-hidden="true" />
                </button>
              ) : (
                <p className="text-xs text-body mt-3 mb-0">
                  {url.trim() ? 'Run a test to see coverage for this URL.' : 'Enter a URL and run a test to see your coverage.'}
                </p>
              )}
            </div>

            <div className="card p-4">
              <p className="font-heading font-semibold text-base text-ink m-0 mb-2">
                Recent tests
              </p>
              <ul className="m-0 p-0 list-none">
                {recent.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 py-1.5 border-b border-gray-100 last:border-0">
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${t.passed ? 'bg-sage' : 'bg-amber'}`} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-ink m-0 truncate">{t.module}</p>
                      <p className="text-[11px] text-body m-0 truncate">{(t.url || '').replace(/^https?:\/\//, '')}</p>
                    </div>
                    <span className="text-[11px] text-gray-500 whitespace-nowrap">{t.label}</span>
                  </li>
                ))}
              </ul>
              {recent.length === 0 && <p className="text-xs text-body mt-2 mb-0">Your latest assistive tests will show up here.</p>}
            </div>

            <div className="alert-info">
              <Info size={14} className="flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold m-0 mb-0.5">Human review recommended</p>
                <p className="text-xs m-0 leading-relaxed opacity-90">
                  Review results with keyboard and screen reader users to confirm real world accessibility.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('wcag-reference')}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline"
                >
                  Learn more <ExternalLink size={11} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
