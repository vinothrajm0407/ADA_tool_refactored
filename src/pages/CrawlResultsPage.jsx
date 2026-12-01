import { apiFetch } from '../utils/api';
import { trackJob } from '../utils/jobs';
import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  Download,
  ArrowUpDown,
  ChevronRight,
  Globe,
  AlertTriangle,
  CheckCircle,
  BarChart2,
  RefreshCw,
  ChevronLeft,
  OctagonX,
  Share2,
  Loader2,
  Printer,
  Lock,
  LockOpen,
  Wand2,
  ExternalLink,
} from 'lucide-react';
import { useAutoFixSupport, autoFixUnavailableReason } from '../utils/autoFixSupport';
import { coveredFix, remainingFixable } from '../utils/fixState';
import SendReportModal from '../components/integrations/SendReportModal';
import { useApp } from '../context/AppContext';
import { StatusBadge } from '../components/ui/StatusBadge';
import MetricCard from '../components/ui/MetricCard';
import { ChartCard } from '../components/ui/ChartCard';
import DetailsDrawer from '../components/ui/DetailsDrawer';
import CrawlIntelPanel from '../components/crawl/CrawlIntelPanel';
import RootCausesPanel from '../components/crawl/RootCausesPanel';
import SiteFixButton from '../components/crawl/SiteFixButton';
import CrawlRegressionPanel from '../components/crawl/CrawlRegressionPanel';
import CrawlAISummaryPanel from '../components/crawl/CrawlAISummaryPanel';
import PageTrendsPanel from '../components/crawl/PageTrendsPanel';
import LoginComparePanel from '../components/crawl/LoginComparePanel';
import ScoreRing from '../components/ui/ScoreRing';


const HERO_BTN = 'inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-semibold border border-solid border-white/20 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60';

const FILTERS = [
  { id: 'all',    label: 'All' },
  { id: 'issues', label: 'With issues' },
  { id: 'passed', label: 'Passed' },
  { id: 'failed', label: 'Failed to scan' },
];

// Login crawls tag each page: public, or reachable only after signing in.
const SECTIONS = {
  before_login: { label: 'Public', Icon: LockOpen, hint: 'Anyone can open these, including the login page itself' },
  after_login:  { label: 'Members-only', Icon: Lock, hint: 'Only open after logging in — a visitor is sent away' },
};

function SectionCompare({ pages, active, onPick, finished }) {
  const unsorted = pages.filter((p) => !p.section && p._status === 'Failed').length;
  return (
    <section className="card p-6" aria-labelledby="section-compare-title">
      <h3 id="section-compare-title" className="text-lg font-heading font-bold text-ink leading-snug m-0">Public vs members-only pages</h3>
      <p className="text-sm text-body mt-1 mb-4">This crawl logged in. Every page was checked: can a visitor open it too? Click a side to show only its pages below.</p>
      {finished && !pages.some((p) => p.section === 'after_login') && pages.some((p) => p.section) && (
        <p role="note" className="text-sm text-ink bg-amber/10 rounded-xl px-4 py-3 mb-4">
          The login worked, but no members-only pages were found — every page this crawl reached is public. To scan the
          members area, start the crawl from a page inside it (for example the account or dashboard URL).
        </p>
      )}
      <div className="grid sm:grid-cols-2 gap-4">
        {Object.entries(SECTIONS).map(([id, { label, Icon, hint }]) => {
          const group = pages.filter((p) => p.section === id);
          const violations = group.reduce((n, p) => n + p._violations, 0);
          const avg = group.length ? Math.round(group.reduce((n, p) => n + p._score, 0) / group.length) : null;
          const withIssues = group.filter((p) => p._violations > 0).length;
          return (
            <button key={id} type="button" onClick={() => onPick(active === id ? 'all' : id)} aria-pressed={active === id}
              className={`text-left rounded-2xl border-2 border-solid p-5 transition-colors cursor-pointer bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-teal ${active === id ? 'border-teal' : 'border-gray-100 hover:border-gray-200'}`}>
              <span className="inline-flex items-center gap-2 font-heading font-semibold text-ink"><Icon size={16} aria-hidden="true" /> {label}</span>
              <span className="block text-xs text-body mt-1">{hint}</span>
              <span className="grid grid-cols-4 gap-2 mt-4 text-center">
                {[[group.length, 'Pages'], [avg ?? '—', 'Avg score'], [violations, 'Violations'], [withIssues, 'With issues']].map(([v, l]) => (
                  <span key={l}><span className="block font-heading font-bold text-2xl text-ink tabular-nums">{v}</span><span className="block text-[11px] text-body">{l}</span></span>
                ))}
              </span>
            </button>
          );
        })}
      </div>
      {unsorted > 0 && (
        <p className="text-xs text-body mt-3 mb-0">
          {unsorted} page{unsorted === 1 ? '' : 's'} failed to scan (for example blocked by the site) and {unsorted === 1 ? "isn't" : "aren't"} counted on either side.
        </p>
      )}
    </section>
  );
}

function verdictFor(score) {
  return score >= 80 ? { label: 'Good', text: 'Most pages pass. Keep an eye on new pages.' }
    : score >= 60 ? { label: 'Fair', text: 'Some pages have real barriers — start with the worst ones.' }
    : { label: 'Needs work', text: 'Many pages fail. Start with the pages listed under "Fix these first".' };
}

function StatTile({ value, label, sub }) {
  return (
    <div className="rounded-xl bg-white px-4 py-4 text-center shadow-sm">
      <p className={`font-heading font-bold leading-none m-0 tabular-nums text-ink ${String(value).length > 5 ? 'text-2xl' : 'text-3xl'}`}>{value}</p>
      <p className="text-xs text-body mt-1.5 mb-0 font-medium">{label}</p>
      {sub && <p className="text-[10.5px] text-body/80 mt-0.5 mb-0">{sub}</p>}
    </div>
  );
}

// Page fixes still running, by page URL. Module-level, so leaving the crawl
// page and coming back mid-run shows "Fixing…" instead of a fresh button
// that would start a second run (and a second PR).
const runningPageFixes = new Map();


// Fix all from the crawl page: load the page's stored result, send every
// auto-fixable issue to /api/auto-fix-page, ONE pull request. Same selection
// as the Fix all bar on a single-page scan (FixPageBar). What's already been
// done comes from the DB (summary.fixes), so it survives a reload.
function PageFixButton({ crawlId, page, summary, support, onDone }) {
  const [running, setRunning] = useState(runningPageFixes.has(page.url));
  const [error, setError] = useState('');
  useEffect(() => {
    const p = runningPageFixes.get(page.url);
    if (!p) return;
    let live = true;
    p.then((err) => { if (live) { setRunning(false); setError(err || ''); onDone?.(); } });
    return () => { live = false; };
  }, [page.url]);

  const fixes = summary?.fixes || {};
  const prs = Object.values(fixes).filter((f) => coveredFix(f) && f.pr_state === 'open');
  const remaining = remainingFixable(summary);

  function run() {
    const p = (async () => {
      try {
        const data = await (await apiFetch(`/api/crawl/${crawlId}/pages/${page.id}/result`)).json();
        const withHtml = (v) => (v.nodes || []).filter((n) => (n?.html || '').trim());
        const todo = (data.result?.axeResult?.violations || [])
          .filter((v) => withHtml(v).length && !autoFixUnavailableReason(support, v.id, true) && !coveredFix(fixes[v.id]))
          .map((v) => ({ rule: v, nodes: withHtml(v) }));
        if (!todo.length) return 'Nothing left on this page that Auto Fix can take on';
        const fix = await trackJob(`Fix all on ${(() => { try { return new URL(page.url).pathname; } catch { return page.url; } })()}`,
          apiFetch('/api/auto-fix-page', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ page_url: page.url, violations: todo }),
          }).then(r => r.json()));
        return fix.pr_url || fix.duplicate ? '' : (fix.error || 'Fix all failed');
      } catch {
        return 'Could not reach the server';
      } finally {
        runningPageFixes.delete(page.url);
      }
    })();
    runningPageFixes.set(page.url, p);
    setRunning(true);
    setError('');
    p.then((err) => { setRunning(false); setError(err); onDone?.(); });
  }

  return (
    <span className="flex flex-col items-end gap-0.5 shrink-0">
      {(running || remaining > 0) && (
        <button type="button" onClick={run} disabled={running}
          title="Fix every auto-fixable issue on this page in one pull request (takes a few minutes)"
          className="text-[11.5px] font-semibold text-teal border border-solid border-teal/40 rounded-md px-2 py-1 bg-white hover:bg-teal/5 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-60 cursor-pointer">
          {running ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
          {running ? 'Fixing… (a few minutes)' : `Fix ${remaining}${prs.length ? ' more' : ''}`}
        </button>
      )}
      {error && <span role="alert" className="text-[10.5px] text-coral max-w-[220px] text-right">{error}</span>}
    </span>
  );
}

// A page's path under the crawl's start folder: "/profile.html" instead of
// "/ADA-AutoFix-Test-GitHub-2/profile.html" on every row.
function shortPath(url = '', rootUrl = '') {
  try {
    const path = new URL(url).pathname;
    const base = new URL(rootUrl).pathname.replace(/[^/]*$/, '');
    if (base.length > 1 && path.startsWith(base)) return '/' + path.slice(base.length) || '/';
    if (base.length > 1 && path + '/' === base) return '/';
    return path || '/';
  } catch { return url; }
}

function pathOf(url = '') {
  try { const u = new URL(url); return { host: u.hostname, path: (u.pathname + u.search) || '/' }; }
  catch { return { host: '', path: url }; }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
// "scanned" only means the scan ran — a page that still has violations hasn't passed.
export function normaliseStatus(raw, violations = 0) {
  if (!raw) return 'Needs review';
  const s = raw.toLowerCase();
  if (s === 'passed' || s === 'pass' || s === 'scanned' || s === 'completed') return violations > 0 ? 'Has issues' : 'Passed';
  if (s === 'failed' || s === 'fail' || s === 'error') return 'Failed';
  if (s === 'running') return 'Running';
  if (s === 'pending') return 'Running';
  return 'Needs review';
}

function violationCount(page) {
  if (typeof page.violations === 'number') return page.violations;
  if (Array.isArray(page.violations)) return page.violations.length;
  return page.violation_count ?? 0;
}

function computePageScore(page) {
  if (page.score !== undefined && page.score !== null) return Math.round(page.score);
  const passRate = page.pass_rate;
  if (passRate != null) return Math.round(passRate);
  return Math.max(0, Math.round(100 - violationCount(page) * 5));
}

function exportCSV(pages) {
  const header = ['URL', 'Score', 'Pass Rate', 'Violations', 'Depth', 'Status', 'Section', 'Found on', 'Via button'];
  const rows = pages.map((p) => [
    `"${(p.url || '').replace(/"/g, '""')}"`,
    computePageScore(p),
    p.pass_rate ?? '',
    violationCount(p),
    p.depth ?? '',
    normaliseStatus(p.status),
    SECTIONS[p.section]?.label ?? '',
    `"${(p.parent_url || '').replace(/"/g, '""')}"`,
    `"${(p.via || '').replace(/"/g, '""')}"`,
  ]);
  const csv = [header, ...rows].map((r) => r.join(',')).join('\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'crawl-results.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------
function SortableHeader({ label, sortKey: key, currentSort, currentDir, onSort }) {
  const active = currentSort === key;
  return (
    <th
      className="px-4 py-3 text-left text-xs font-semibold text-body uppercase tracking-wide cursor-pointer select-none whitespace-nowrap"
      onClick={() => onSort(key)}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        <ArrowUpDown
          size={13}
          className={active ?'text-teal':'text-gray-300'}
        />
      </span>
    </th>
  );
}

function ScoreMiniBar({ score }) {
  const colour =
    score >= 80 ? '#0F766E' : score >= 60 ? '#F59E0B' : '#E76F51';
  return (
    <div className="flex items-center gap-2 min-w-[80px]">
      <div className="flex-1 h-1.5 rounded-full bg-gray-200 overflow-hidden">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${score}%`, backgroundColor: colour }}
        />
      </div>
      <span className="text-xs font-semibold text-ink w-7 text-right">
        {score}
      </span>
    </div>
  );
}

// One labelled row of filter buttons; exactly one is selected.
function FilterGroup({ label, options, value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Filter by ${label.toLowerCase()}`}>
      <span className="w-16 text-[11px] font-semibold uppercase tracking-widest text-body">{label}</span>
      {options.map((o) => (
        <FilterPill key={o.id} label={`${o.label} · ${o.count}`} active={value === o.id} onClick={() => onChange(o.id)} />
      ))}
    </div>
  );
}

function FilterPill({ label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
        active
          ? 'bg-teal text-white'
          :'bg-gray-100 text-body hover:bg-gray-200'
      }`}
    >
      {label}
    </button>
  );
}

// Task 5: Top Violating Pages — clickable ranked table replacing the old bar chart
// One page's fix status on its row: merged, waiting for approval, failed.
function RowFixStatus({ fixes }) {
  const all = Object.values(fixes || {});
  const merged = all.filter((f) => f.pr_state === 'merged').length;
  const open = [...new Set(all.filter((f) => coveredFix(f) && f.pr_state === 'open').map((f) => f.pr_url))];
  const failed = all.filter((f) => f.status === 'failed' && !f.pr_url).length;
  if (!merged && !open.length && !failed) return null;
  return (
    <span className="text-[11px] flex flex-wrap gap-x-2.5 justify-end">
      {merged > 0 && <span className="text-sage font-semibold">✓ {merged} merged</span>}
      {open.map((u) => (
        <a key={u} href={u} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
          className="text-amber font-semibold hover:underline inline-flex items-center gap-0.5" title="Waiting for an Approver in Fix History">
          ⏳ PR #{u.split('/').pop()} waiting approval <ExternalLink size={9} />
        </a>
      ))}
      {failed > 0 && <span className="text-coral font-semibold" title="Open the page to see why">✗ {failed} failed</span>}
    </span>
  );
}

// Site-wide progress: issues with a merged fix, and fixes waiting for approval.
function FixProgress({ summary }) {
  const pages = Object.values(summary || {});
  if (!pages.length) return null;
  const total = pages.reduce((n, s) => n + s.critical + s.serious + s.moderate + s.minor, 0);
  const fixes = pages.flatMap((s) => Object.values(s.fixes || {}));
  const merged = fixes.filter((f) => f.pr_state === 'merged').length;
  const waiting = fixes.filter((f) => coveredFix(f) && f.pr_state === 'open').length;
  const pct = total ? Math.round((merged / total) * 100) : 0;
  return (
    <div className="mb-3">
      <div className="flex items-center justify-between text-[12px] mb-1.5">
        <span className="text-ink"><b>{merged} of {total}</b> issues fixed</span>
        <span className="text-body">{waiting} waiting for approval</span>
      </div>
      <div className="flex h-2 rounded-full overflow-hidden bg-gray-100" role="img" aria-label={`${merged} of ${total} issues fixed, ${waiting} waiting for approval`}>
        <div style={{ width: `${pct}%` }} className="bg-sage" />
        <div style={{ width: `${total ? Math.round((waiting / total) * 100) : 0}%` }} className="bg-amber/60" />
      </div>
    </div>
  );
}

function TopViolatingTable({ pages, onRowClick, crawlId, support, onFixed }) {
  if (pages.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-body text-sm">
        No violations found across scanned pages
      </div>
    );
  }
  const max = pages[0]?.violations ?? 1;
  return (
    <div className="divide-y divide-gray-50">
      {pages.map((p, idx) => {
        const pct = max > 0 ? Math.round((p.violations / max) * 100) : 0;
        const scoreColor = p._score >= 80 ? '#0F766E' : p._score >= 60 ? '#F59E0B' : '#E76F51';
        const s = p._summary;
        return (
          <div key={p.url} className="flex items-center gap-3 pr-4 hover:bg-gray-50 transition-colors">
          <button
            type="button"
            onClick={() => onRowClick && onRowClick(p)}
            className="flex-1 min-w-0 flex items-center gap-3 pl-4 py-3 text-left bg-transparent border-0 cursor-pointer"
          >
            <span className="text-[11px] font-mono text-body w-5 flex-shrink-0">
              #{idx + 1}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-ink truncate m-0" title={p.url}>
                {p.name === '/' ? <>/ <span className="text-body font-normal">(start page)</span></> : (p.name || p.url)}
              </p>
              {s && (
                <p className="text-[11px] text-body m-0 mt-0.5 flex flex-wrap gap-x-2">
                  {s.critical > 0 && <span className="font-semibold text-coral">{s.critical} critical</span>}
                  {s.serious > 0 && <span className="font-semibold text-amber">{s.serious} serious</span>}
                  {s.moderate + s.minor > 0 && <span>{s.moderate + s.minor} moderate/minor</span>}
                  <span>· {s.elements} element{s.elements === 1 ? '' : 's'}</span>
                </p>
              )}
              <div className="mt-1 h-1 rounded-full bg-gray-100 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: '#E76F51', opacity: 0.5 }} />
              </div>
            </div>
            {p._score != null && (
              <span className="text-[11px] text-body flex-shrink-0 whitespace-nowrap">
                Score <strong className="font-semibold" style={{ color: scoreColor }}>{p._score}</strong>
              </span>
            )}
            <span className="text-[11px] text-body flex-shrink-0 w-20 text-right whitespace-nowrap">
              <strong className="text-sm font-bold text-coral">{p.violations}</strong> {p.violations === 1 ? 'issue' : 'issues'}
            </span>
            <ChevronRight size={14} className="text-body flex-shrink-0"/>
          </button>
          {/* fixed-width column so status and buttons line up row to row */}
          <div className="w-[230px] shrink-0 flex flex-col items-end gap-1 py-2">
            {s && <RowFixStatus fixes={s.fixes} />}
            {s && p._page?.id != null && (
              <PageFixButton crawlId={crawlId} page={p._page} summary={s} support={support} onDone={onFixed} />
            )}
          </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------
// `crawlId`/`onStatusChange`/`onRecrawl` are only passed when rendered inline
// as a tab's content (see NewScanPage's CrawlTabStrip) — omitting them keeps
// this working exactly as before as the standalone /crawl-results page (deep
// links from Slack/Teams, "View" from Scan History's Crawls tab), driven by
// the single global crawlId in context instead of a per-tab one.
export default function CrawlResultsPage({ crawlId: crawlIdProp, onStatusChange, onRecrawl } = {}) {
  const { crawlId: contextCrawlId, setCrawlId, navigate, setPendingScanHistoryTab } = useApp();
  const crawlId = crawlIdProp ?? contextCrawlId;

  function goToCrawlHistory() {
    setPendingScanHistoryTab('crawls');
    navigate('scan-history');
  }

  const [job, setJob] = useState(null);
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [polling, setPolling] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [drawerViolations, setDrawerViolations] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [reCrawlPassword, setReCrawlPassword] = useState(null); // null = prompt closed
  const [reCrawlError, setReCrawlError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [sortKey, setSortKey] = useState('violations');
  const [sortDir, setSortDir] = useState('desc');
  const [tablePage, setTablePage] = useState(0);
  const [reCrawlLoading, setReCrawlLoading] = useState(false);
  const [stopLoading, setStopLoading] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);

  const [summary, setSummary] = useState({}); // url -> {critical, serious, ..., elements, fixable}
  const support = useAutoFixSupport();

  const pollRef = useRef(null);

  // ---- fetch helpers -------------------------------------------------------
  const fetchJob = useCallback(async () => {
    if (!crawlId) return null;
    try {
      const res = await apiFetch(`/api/crawl/${crawlId}`);
      const data = await res.json();
      if (data.ok && data.job) return data.job;
    } catch {}
    return null;
  }, [crawlId]);

  const fetchPages = useCallback(async () => {
    if (!crawlId) return [];
    try {
      const res = await apiFetch(`/api/crawl/${crawlId}/pages`);
      const data = await res.json();
      if (data.ok && Array.isArray(data.pages)) return data.pages;
    } catch {}
    return [];
  }, [crawlId]);

  // ---- mount / crawlId change ----------------------------------------------
  useEffect(() => {
    if (!crawlId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      const [j, p] = await Promise.all([fetchJob(), fetchPages()]);
      if (cancelled) return;
      setJob(j);
      setPages(p);
      setLoading(false);
      const isActive = j && (j.status === 'running' || j.status === 'pending');
      setPolling(isActive);
      onStatusChange?.(j);
    }
    load();
    return () => { cancelled = true; };
  }, [crawlId, fetchJob, fetchPages]);

  // ---- polling -------------------------------------------------------------
  useEffect(() => {
    if (!polling) {
      clearInterval(pollRef.current);
      return;
    }
    pollRef.current = setInterval(async () => {
      const [j, p] = await Promise.all([fetchJob(), fetchPages()]);
      setJob(j);
      setPages(p);
      const isActive = j && (j.status === 'running' || j.status === 'pending');
      if (!isActive) setPolling(false);
      onStatusChange?.(j);
    }, 2500);
    return () => clearInterval(pollRef.current);
  }, [polling, fetchJob, fetchPages]);

  // ---- per-page severity summary: once the crawl has stopped -------------
  const crawlDone = !!job && job.status !== 'running' && job.status !== 'pending';
  const loadSummary = useCallback(() => {
    if (!crawlId) return;
    apiFetch(`/api/crawl/${crawlId}/page-summary`)
      .then(r => r.json())
      .then(d => { if (d.ok) setSummary(d.pages || {}); })
      .catch(() => {});
  }, [crawlId]);
  useEffect(() => {
    setSummary({});
    if (crawlDone) loadSummary();
  }, [crawlId, crawlDone, loadSummary]);

  // ---- row click + violation fetch ----------------------------------------
  async function handleRowClick(page) {
    setSelectedRow(page);
    setDrawerViolations(null);
    setDrawerLoading(true);

    // Crawled pages keep their own stored result (scan_history_id is empty for them).
    if (page.id != null && crawlId) {
      try {
        const res = await apiFetch(`/api/crawl/${crawlId}/pages/${page.id}/result`);
        const data = await res.json();
        const violations = data.ok && data.result?.axeResult?.violations;
        setDrawerViolations(Array.isArray(violations) ? violations : []);
      } catch {
        setDrawerViolations([]);
      }
    } else {
      setDrawerViolations(null);
    }
    setDrawerLoading(false);
  }

  function handleCloseDrawer() {
    setSelectedRow(null);
    setDrawerViolations(null);
    setDrawerLoading(false);
  }

  // ---- stop crawl ----------------------------------------------------------
  async function handleStop() {
    if (!crawlId || stopLoading) return;
    setStopLoading(true);
    try {
      await apiFetch(`/api/crawl/${crawlId}/stop`, { method: 'POST' });
      setPolling(false);
      const j = await fetchJob();
      setJob(j);
    } catch {}
    setStopLoading(false);
  }

  // ---- re-crawl ------------------------------------------------------------
  function openCrawl(id) {
    // In tab mode, re-target this same tab (see handleReCrawl).
    if (onRecrawl) onRecrawl(id);
    else setCrawlId(id);
    setSelectedRow(null);
    setDrawerViolations(null);
    setPages([]);
    setJob(null);
    setPolling(false);
  }

  async function handleReCrawl(password) {
    if (!job || reCrawlLoading) return;
    // A login crawl needs the password again — it is never saved with the crawl.
    if (job.login && password === undefined) { setReCrawlPassword(''); return; }
    setReCrawlLoading(true);
    setReCrawlError('');
    try {
      const res = await apiFetch('/api/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: job.root_url,
          maxDepth: job.max_depth,
          ...(job.max_pages > 500
            ? { fullSite: true }
            : { maxPages: job.max_pages }),
          ...(job.extra_urls?.length && { extraPages: job.extra_urls }),
          ...(job.login && {
            assisted: job.assisted,
            compareSignedOut: !!job.pair,
            login: {
              url: job.login.url, username: job.login.username, password,
              usernameSelector: job.login.username_selector, passwordSelector: job.login.password_selector,
            },
          }),
        }),
      });
      const data = await res.json();
      if (!data.ok) setReCrawlError(data.error || 'Could not start the crawl.');
      if (data.ok) {
        setReCrawlPassword(null);
        // In tab mode, re-target this same tab at the fresh crawl instead of
        // the single global crawlId (which isn't what this tab is tracking).
        if (onRecrawl) onRecrawl(data.crawl_id);
        else setCrawlId(data.crawl_id);
        setSelectedRow(null);
        setDrawerViolations(null);
        setPages([]);
        setJob(null);
        setPolling(false);
      }
    } catch {}
    setReCrawlLoading(false);
  }

  // ---- sort handler --------------------------------------------------------
  function handleSort(key) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  // ---- derived data --------------------------------------------------------
  const enrichedPages = pages.map((p) => ({
    ...p,
    _score: computePageScore(p),
    _violations: violationCount(p),
    _status: normaliseStatus(p.status, violationCount(p)),
  }));

  const filteredPages = enrichedPages
    .filter((p) => {
      const matchSearch =
        !searchQuery || (p.url && p.url.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'issues' && p._violations > 0) ||
        (statusFilter === 'passed' && p._violations === 0 && p._status !== 'Failed') ||
        (statusFilter === 'failed' && p._status === 'Failed');
      const matchSection = sectionFilter === 'all' || p.section === sectionFilter;
      return matchSearch && matchStatus && matchSection;
    })
    .sort((a, b) => {
      let av, bv;
      if (sortKey === 'url')        { av = a.url ?? '';       bv = b.url ?? ''; }
      else if (sortKey === 'score') { av = a._score;          bv = b._score; }
      else if (sortKey === 'violations') { av = a._violations; bv = b._violations; }
      else if (sortKey === 'status') { av = a._status;        bv = b._status; }
      else { av = ''; bv = ''; }
      if (typeof av === 'string') return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      return sortDir === 'asc' ? av - bv : bv - av;
    });

  // Page the table: 100+ rows in one list is hard to scan. Back to the first
  // page whenever the filter, search or sort changes what is listed.
  const ROWS_PER_PAGE = 25;
  const pageCount = Math.max(1, Math.ceil(filteredPages.length / ROWS_PER_PAGE));
  const currentTablePage = Math.min(tablePage, pageCount - 1);
  const pageRows = filteredPages.slice(currentTablePage * ROWS_PER_PAGE, (currentTablePage + 1) * ROWS_PER_PAGE);
  const listKey = `${statusFilter}|${sectionFilter}|${searchQuery}|${sortKey}|${sortDir}`;
  const lastListKey = useRef(listKey);
  if (lastListKey.current !== listKey) { lastListKey.current = listKey; if (tablePage !== 0) setTablePage(0); }

  const hasSections = enrichedPages.some((p) => p.section);
  const totalPages = enrichedPages.length;
  const totalViolations = enrichedPages.reduce((s, p) => s + p._violations, 0);
  const avgScore = totalPages > 0
    ? Math.round(enrichedPages.reduce((s, p) => s + p._score, 0) / totalPages)
    : 0;
  const passed = enrichedPages.filter((p) => p._violations === 0 && p._status !== 'Failed').length;
  const passRate = totalPages > 0 ? Math.round((passed / totalPages) * 100) : 0;

  const failingPages  = enrichedPages.filter((p) => p._violations > 0).length;
  const passingPages  = enrichedPages.filter((p) => p._violations === 0 && p._status !== 'Failed').length;
  const errorPages    = enrichedPages.filter((p) => p._status === 'Failed').length;
  // Status counts follow the chosen login section, so each number is what clicking it shows.
  const inSection = enrichedPages.filter((p) => sectionFilter === 'all' || p.section === sectionFilter);
  const filterCounts = {
    all: inSection.length,
    issues: inSection.filter((p) => p._violations > 0).length,
    passed: inSection.filter((p) => p._violations === 0 && p._status !== 'Failed').length,
    failed: inSection.filter((p) => p._status === 'Failed').length,
  };
  const filtersOn = statusFilter !== 'all' || sectionFilter !== 'all' || !!searchQuery;
  const clearFilters = () => { setStatusFilter('all'); setSectionFilter('all'); setSearchQuery(''); };
  const statusPieData = [
    passingPages > 0 && { name: 'Passing',    value: passingPages, color: '#6BA368' },
    failingPages > 0 && { name: 'Has Issues', value: failingPages, color: '#E76F51' },
    errorPages   > 0 && { name: 'Error',      value: errorPages,   color: '#9CA3AF' },
  ].filter(Boolean);

  // Fix these first: worst impact first — critical issues, then serious, then
  // the plain count (all a page has before the severity summary loads).
  const sevKey = (p) => { const s = summary[p.url] || {}; return [s.critical || 0, s.serious || 0, p._violations]; };
  const topViolationPages = [...enrichedPages]
    .filter((p) => p._violations > 0)
    .sort((a, b) => { const x = sevKey(a), y = sevKey(b); return (y[0] - x[0]) || (y[1] - x[1]) || (y[2] - x[2]); })
    .slice(0, 10)
    .map((p) => ({
      name: shortPath(p.url, job?.root_url),
      violations: p._violations,
      url: p.url,
      _score: p._score,
      _summary: summary[p.url],
      // keep full page reference for drawer
      _page: p,
    }));
  const summaries = Object.values(summary);
  const siteLeft = summaries.reduce((n, s) => n + remainingFixable(s), 0);
  const totalElements = summaries.length ? summaries.reduce((n, s) => n + s.elements, 0) : null;
  // "3/50" read as a crawl that stopped early; 50 is only the limit.
  const hitLimit = job?.max_pages && totalPages >= job.max_pages;
  const pagesTile = !crawlDone && job?.max_pages && job.max_pages <= 500
    ? { value: `${totalPages}/${job.max_pages}`, label: 'Pages scanned' }
    : { value: totalPages, label: 'Pages scanned', sub: hitLimit ? `page limit (${job.max_pages}) reached` : crawlDone ? 'every page found' : null };

  const maxPagesCount = job?.max_pages ?? job?.total_discovered ?? 1;
  const scanned = job?.total_scanned ?? 0;
  const progressPct = maxPagesCount > 0 ? Math.min(100, Math.round((scanned / maxPagesCount) * 100)) : 0;
  const jobUrl = job?.root_url ?? job?.url ?? job?.start_url ?? '';
  const isActive = job && (job.status === 'running' || job.status === 'pending');
  const isComplete = job && job.status === 'completed';

  // ---- empty state ---------------------------------------------------------
  if (!crawlId) {
    return (
      <div className="flex-1 overflow-auto bg-ivory p-6 flex items-center justify-center">
        <div className="card p-10 max-w-md w-full text-center space-y-4">
          <Globe className="w-12 h-12 text-teal mx-auto" />
          <h2 className="font-heading text-2xl text-ink">No crawl selected</h2>
          <p className="text-body text-sm">
            Select a crawl from history or start a new site crawl.
          </p>
          <div className="flex gap-3 justify-center flex-wrap">
            <button className="btn-secondary" onClick={goToCrawlHistory}>
              Scan History
            </button>
            <button className="btn-primary" onClick={() => navigate('new-scan')}>
              New Crawl
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---- loading skeleton ----------------------------------------------------
  if (loading) {
    return (
      <div className="flex-1 overflow-auto bg-ivory p-6 space-y-6">
        <div className="h-10 w-64 bg-gray-200 rounded-2xl animate-pulse"/>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => <MetricCard key={i} loading />)}
        </div>
        <div className="h-64 bg-gray-200 rounded-2xl animate-pulse"/>
      </div>
    );
  }

  // ---- main render ---------------------------------------------------------
  return (
    <>
      <div className="flex-1 overflow-auto bg-ivory p-6 space-y-6">

        {/* BACK LINK */}
        <button onClick={goToCrawlHistory} className="inline-flex items-center gap-1 text-sm text-body hover:text-teal transition-colors -mb-2">
          <ChevronLeft size={15} /> Crawl history
        </button>

        {/* HERO: where the crawl stands */}
        <section aria-label="Crawl summary" className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-900 via-teal-800 to-teal text-white p-6 lg:p-8 shadow-glow">
          <div aria-hidden="true" className="absolute -top-24 -right-16 w-80 h-80 rounded-full bg-white/10 blur-3xl" />
          <div className="relative">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/15 rounded-full px-3 py-1">
                  {isActive ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Crawling…</>
                    : isComplete ? <><CheckCircle className="w-3.5 h-3.5" /> Crawl complete</>
                    : <><AlertTriangle className="w-3.5 h-3.5" /> Crawl {job?.status ?? 'ended'}</>}
                </span>
                {jobUrl && (
                  <a href={jobUrl} target="_blank" rel="noreferrer" className="block mt-3 text-base lg:text-lg font-heading font-semibold text-white hover:underline break-all max-w-2xl">
                    {jobUrl}
                  </a>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isActive && (
                  <button onClick={handleStop} disabled={stopLoading} title="Stop this crawl — pages already scanned will be saved" className={HERO_BTN}>
                    <OctagonX size={14} /> {stopLoading ? 'Stopping…' : 'Stop crawl'}
                  </button>
                )}
                {isComplete && (
                  <button onClick={() => { setCrawlId(crawlId); navigate('executive-summary'); }} title="Open printable executive summary" className={HERO_BTN}>
                    <Printer size={14} /> Executive report
                  </button>
                )}
                {isComplete && (
                  <button onClick={() => setShowShareModal(true)} title="Send report to Slack or Teams" className={HERO_BTN}>
                    <Share2 size={14} /> Share
                  </button>
                )}
                {job?.root_url && !isActive && (
                  <button onClick={() => handleReCrawl()} disabled={reCrawlLoading} title="Start a new crawl of this site" className={HERO_BTN}>
                    <RefreshCw size={14} className={reCrawlLoading ? 'animate-spin' : ''} /> {reCrawlLoading ? 'Starting…' : 'Re-crawl'}
                  </button>
                )}
              </div>
            </div>

            {reCrawlPassword !== null && job?.login && (
              <form
                className="mt-5 bg-white/10 rounded-xl p-4 flex flex-wrap items-end gap-3"
                onSubmit={(e) => { e.preventDefault(); handleReCrawl(reCrawlPassword); }}
              >
                <div className="flex-1 min-w-[220px]">
                  <label htmlFor="recrawl-password" className="block text-sm font-semibold mb-1">
                    Password for {job.login.username || 'the login'} on {pathOf(job.login.url).host}
                  </label>
                  <input
                    id="recrawl-password" type="password" autoComplete="new-password" autoFocus
                    value={reCrawlPassword} onChange={(e) => setReCrawlPassword(e.target.value)}
                    className="w-full rounded-lg px-3 py-2 text-sm text-ink bg-white border-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                  />
                  <p className="text-xs text-white/80 mt-1 mb-0">
                    Leave empty to sign in yourself in a browser window on this computer. The password isn't saved.
                  </p>
                  {reCrawlError && <p role="alert" className="text-xs font-semibold text-white mt-1 mb-0">{reCrawlError}</p>}
                </div>
                <button type="submit" disabled={reCrawlLoading} className={HERO_BTN}>
                  <RefreshCw size={14} /> {reCrawlLoading ? 'Starting…' : 'Log in & re-crawl'}
                </button>
                <button type="button" onClick={() => { setReCrawlPassword(null); setReCrawlError(''); }} className={HERO_BTN}>Cancel</button>
              </form>
            )}

            {isActive && (
              <div className="mt-6 bg-white/10 rounded-xl p-4">
                <div className="flex items-center justify-between text-sm font-semibold">
                  <span>Crawl in progress</span><span className="tabular-nums">{progressPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-white/20 overflow-hidden mt-2" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-white transition-all duration-500" style={{ width: `${progressPct}%` }} />
                </div>
                <p className="text-xs text-white/80 mt-2 mb-0">
                  Discovered {job?.total_discovered ?? 0} · Scanned {job?.total_scanned ?? 0} · Failed {job?.total_failed ?? 0}. Results below update as pages finish.
                </p>
              </div>
            )}

            {totalPages > 0 && (
              <div className="mt-7 grid lg:grid-cols-[auto_1fr] gap-8 items-center">
                <div className="flex items-center gap-5">
                  <ScoreRing value={avgScore} />
                  <div className="min-w-0 max-w-[220px]">
                    <p className="font-heading text-xl font-bold m-0">{verdictFor(avgScore).label}</p>
                    <p className="text-sm text-white/80 mt-1 mb-0 leading-snug">{verdictFor(avgScore).text}</p>
                    <p className="text-[11px] text-white/60 mt-2 mb-0">Average score across all pages</p>
                  </div>
                </div>
                <div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <StatTile {...pagesTile} />
                    <StatTile value={totalViolations} label="Issue types"
                      sub={totalElements != null ? `${totalElements} elements affected` : null} />
                    <StatTile value={failingPages} label="Pages with issues" />
                    <StatTile value={`${passRate}%`} label="Pages passing" />
                  </div>
                  <div className="mt-4">
                    <div className="flex h-2.5 rounded-full overflow-hidden bg-white/15" role="img"
                      aria-label={`${passingPages} passing, ${failingPages} with issues, ${errorPages} failed to scan`}>
                      {passingPages > 0 && <div style={{ width: `${(passingPages / totalPages) * 100}%`, background: '#6ee7b7' }} />}
                      {failingPages > 0 && <div style={{ width: `${(failingPages / totalPages) * 100}%`, background: '#fca5a5' }} />}
                      {errorPages > 0 && <div style={{ width: `${(errorPages / totalPages) * 100}%`, background: '#d1d5db' }} />}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5 text-xs text-white/90">
                      <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: '#6ee7b7' }} />Passing <strong className="font-semibold">{passingPages}</strong></span>
                      <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: '#fca5a5' }} />With issues <strong className="font-semibold">{failingPages}</strong></span>
                      {errorPages > 0 && <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: '#d1d5db' }} />Failed to scan <strong className="font-semibold">{errorPages}</strong></span>}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {job?.pair
          ? <LoginComparePanel job={job} pages={pages} onOpenCrawl={openCrawl} />
          : hasSections && <SectionCompare pages={enrichedPages} active={sectionFilter} onPick={setSectionFilter} finished={!isActive} />}

        {/* FIX THESE FIRST */}
        {topViolationPages.length > 0 && (
          <ChartCard
            title="Fix these first"
            subtitle="Worst pages first. Fix one page, or every page at once — each in one pull request."
            fit
            action={crawlDone && <SiteFixButton crawlId={crawlId} left={siteLeft} onDone={loadSummary} />}
          >
            <FixProgress summary={summary} />
            <TopViolatingTable
              pages={topViolationPages}
              crawlId={crawlId}
              support={support}
              onFixed={loadSummary}
              onRowClick={(p) => p._page && handleRowClick(p._page)}
            />
          </ChartCard>
        )}

        {/* FIX AT THE SOURCE — one fix per shared component, across every page */}
        {/* a stopped crawl still has scanned pages worth tracing */}
        <RootCausesPanel crawlId={crawlId} isComplete={!!job && !isActive} />

        {/* 5. ACCESSIBILITY INTELLIGENCE — Task 1 */}
        <CrawlIntelPanel crawlId={crawlId} isComplete={isComplete} />

        {/* 6. REGRESSION DETECTION — Task 3 */}
        <CrawlRegressionPanel crawlId={crawlId} isComplete={isComplete} />

        {/* 7. PAGE TRENDS — Feature 6 */}
        <PageTrendsPanel crawlId={crawlId} isComplete={isComplete} />

        {/* 8. AI SUMMARY — Feature 2 */}
        <CrawlAISummaryPanel crawlId={crawlId} isComplete={isComplete} />

        {/* ALL PAGES */}
        <div className="card p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-body pointer-events-none"/>
              <label className="sr-only" htmlFor="crawl-search">Search pages by URL</label>
              <input
                id="crawl-search"
                type="text"
                className="input-base pl-9 py-2 text-sm w-full"
                placeholder="Search pages by URL…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            {filtersOn && (
              <button type="button" className="text-sm font-semibold text-teal hover:underline" onClick={clearFilters}>
                Clear filters
              </button>
            )}
            <button
              className="btn-secondary flex items-center gap-2 text-sm sm:ml-auto"
              onClick={() => exportCSV(enrichedPages)}
            >
              <Download size={14} />
              Export CSV
            </button>
          </div>
          {hasSections && (
            <FilterGroup
              label="Access"
              value={sectionFilter}
              onChange={setSectionFilter}
              options={[
                { id: 'all', label: 'All pages', count: totalPages },
                ...Object.entries(SECTIONS).map(([id, { label }]) => ({ id, label, count: enrichedPages.filter((p) => p.section === id).length })),
              ]}
            />
          )}
          <FilterGroup
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={FILTERS.map(({ id, label }) => ({ id, label, count: filterCounts[id] }))}
          />
        </div>

        {/* 8. PAGES TABLE */}
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-gray-100">
                <tr>
                  <SortableHeader label="URL"        sortKey="url"        currentSort={sortKey} currentDir={sortDir} onSort={handleSort} />
                  <SortableHeader label="Score"      sortKey="score"      currentSort={sortKey} currentDir={sortDir} onSort={handleSort} />
                  <SortableHeader label="Violations" sortKey="violations" currentSort={sortKey} currentDir={sortDir} onSort={handleSort} />
                  <SortableHeader label="Status"     sortKey="status"     currentSort={sortKey} currentDir={sortDir} onSort={handleSort} />
                  <th className="px-4 py-3 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredPages.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-body">
                      {pages.length === 0 ? 'No pages scanned yet.' : (
                        <>No pages match these filters.{' '}
                          <button type="button" className="font-semibold text-teal hover:underline" onClick={clearFilters}>Clear filters</button>
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  pageRows.map((page, idx) => (
                    <tr
                      key={page.url ?? idx}
                      className="hover:bg-gray-50 cursor-pointer transition-colors"
                      onClick={() => handleRowClick(page)}
                    >
                      <td className="px-4 py-3 max-w-sm">
                        <span className="block truncate text-sm font-medium text-ink" title={page.url}>
                          {pathOf(page.url).path}
                        </span>
                        <span className="block truncate text-xs text-body">
                          {pathOf(page.url).host}
                          {page.via && (
                            <span className="ml-2 text-[11px] text-body" title={`Opened by clicking “${page.via}” on ${page.parent_url || ''}`}>
                              via “{page.via}” on {pathOf(page.parent_url || '').path}
                            </span>
                          )}
                          {SECTIONS[page.section] && (
                            <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-ink align-middle">
                              {(() => { const { Icon } = SECTIONS[page.section]; return <Icon size={11} aria-hidden="true" />; })()}
                              {SECTIONS[page.section].label}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3 min-w-[120px]">
                        <ScoreMiniBar score={page._score} />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`font-semibold ${page._violations > 0 ? 'text-coral' : 'text-sage'}`}>
                          {page._violations}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={page._status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ChevronRight size={16} className="text-body inline"/>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {filteredPages.length > 0 && (
            <nav aria-label="Pages table pagination" className="px-4 py-3 border-t border-gray-100 flex flex-wrap items-center gap-3 text-xs text-body">
              <span>
                Showing {currentTablePage * ROWS_PER_PAGE + 1}–{currentTablePage * ROWS_PER_PAGE + pageRows.length} of {filteredPages.length}
                {filteredPages.length < totalPages && <> filtered pages ({totalPages} in total) ·{' '}
                  <button type="button" className="font-semibold text-teal hover:underline" onClick={clearFilters}>Show all</button>
                </>}
                {filteredPages.length === totalPages && ' pages'}
              </span>
              {pageCount > 1 && (
                <span className="flex items-center gap-1 ml-auto">
                  <button type="button" className="px-3 py-1.5 rounded-lg border border-solid border-gray-200 font-semibold text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
                    disabled={currentTablePage === 0} onClick={() => setTablePage(currentTablePage - 1)}>
                    <ChevronLeft size={14} className="inline -mt-0.5" aria-hidden="true" /> Previous
                  </button>
                  {Array.from({ length: pageCount }, (_, i) => i)
                    .filter((i) => pageCount <= 7 || i === 0 || i === pageCount - 1 || Math.abs(i - currentTablePage) <= 1)
                    .map((i, n, shown) => (
                      <span key={i} className="flex items-center gap-1">
                        {n > 0 && i - shown[n - 1] > 1 && <span aria-hidden="true">…</span>}
                        <button type="button" aria-current={i === currentTablePage ? 'page' : undefined} aria-label={`Page ${i + 1}`}
                          className={`min-w-[32px] px-2 py-1.5 rounded-lg font-semibold ${i === currentTablePage ? 'bg-teal text-white' : 'text-ink hover:bg-gray-100'}`}
                          onClick={() => setTablePage(i)}>{i + 1}</button>
                      </span>
                    ))}
                  <button type="button" className="px-3 py-1.5 rounded-lg border border-solid border-gray-200 font-semibold text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
                    disabled={currentTablePage >= pageCount - 1} onClick={() => setTablePage(currentTablePage + 1)}>
                    Next <ChevronRight size={14} className="inline -mt-0.5" aria-hidden="true" />
                  </button>
                </span>
              )}
            </nav>
          )}
        </div>
      </div>

      {/* 9. DETAILS DRAWER */}
      {selectedRow && (
        <DetailsDrawer
          row={{
            url: selectedRow.url,
            score: selectedRow._score,
            passRate: selectedRow.pass_rate,
            violationCount: selectedRow._violations,
            violations: drawerViolations,
            violationsLoading: drawerLoading,
            status: selectedRow._status,
            scanHistoryId: selectedRow.scan_history_id,
            fixes: summary[selectedRow.url]?.fixes,
            fixSlot: summary[selectedRow.url] && selectedRow.id != null && (
              <PageFixButton crawlId={crawlId} page={selectedRow} summary={summary[selectedRow.url]}
                support={support} onDone={loadSummary} />
            ),
          }}
          onClose={handleCloseDrawer}
          onOpenFullReport={
            selectedRow.scan_history_id
              ? () => navigate('scan-history')
              : null
          }
        />
      )}
      {showShareModal && (
        <SendReportModal
          onClose={() => setShowShareModal(false)}
          defaultReportType="crawl_summary"
          context={{
            url:        job?.root_url || '',
            score:      avgScore,
            violations: totalViolations,
            pass_rate:  passRate,
            pages:      totalPages,
            reference:  crawlId,
          }}
        />
      )}
    </>
  );
}
