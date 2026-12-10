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
  Clock,
  XCircle,
  ChevronDown,
} from 'lucide-react';
import { useAutoFixSupport, autoFixUnavailableReason } from '../utils/autoFixSupport';
import { coveredFix, remainingFixable } from '../utils/fixState';
import SendReportModal from '../components/integrations/SendReportModal';
import { useApp } from '../context/AppContext';
import { StatusBadge } from '../components/ui/StatusBadge';
import MetricCard from '../components/ui/MetricCard';
import DetailsDrawer from '../components/ui/DetailsDrawer';
import CrawlIntelPanel from '../components/crawl/CrawlIntelPanel';
import RootCausesPanel from '../components/crawl/RootCausesPanel';
import SiteFixButton from '../components/crawl/SiteFixButton';
import CrawlRegressionPanel from '../components/crawl/CrawlRegressionPanel';
import CrawlAISummaryPanel from '../components/crawl/CrawlAISummaryPanel';
import PageTrendsPanel from '../components/crawl/PageTrendsPanel';
import LoginComparePanel from '../components/crawl/LoginComparePanel';
import ScoreRing from '../components/ui/ScoreRing';
import { nsScoreGradeInfo } from '../components/newscan/scanUtils';


// 70+ passes, 50+ fair: the same bands as Audit History and the dashboard.
const scoreHex = (s) => (s >= 70 ? '#16a34a' : s >= 50 ? '#d97706' : '#dc2626');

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
    <section className="card p-4" aria-labelledby="section-compare-title">
      <h2 id="section-compare-title" className="text-base font-heading font-semibold text-ink leading-snug m-0">Public vs members-only pages</h2>
      <p className="text-xs text-body mt-0.5 mb-3">This crawl logged in. Every page was checked: can a visitor open it too? Click a side to show only its pages below.</p>
      {finished && !pages.some((p) => p.section === 'after_login') && pages.some((p) => p.section) && (
        <p role="note" className="text-xs text-ink bg-amber/10 rounded-lg px-3 py-2 mb-3">
          The login worked, but no members-only pages were found — every page this crawl reached is public. To scan the
          members area, start the crawl from a page inside it (for example the account or dashboard URL).
        </p>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        {Object.entries(SECTIONS).map(([id, { label, Icon, hint }]) => {
          const group = pages.filter((p) => p.section === id);
          const violations = group.reduce((n, p) => n + p._violations, 0);
          const avg = group.length ? Math.round(group.reduce((n, p) => n + p._score, 0) / group.length) : null;
          const withIssues = group.filter((p) => p._violations > 0).length;
          return (
            <button key={id} type="button" onClick={() => onPick(active === id ? 'all' : id)} aria-pressed={active === id}
              className={`text-left rounded-xl border border-solid p-3 transition-colors cursor-pointer bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 ${active === id ? 'border-teal ring-1 ring-teal' : 'border-gray-200 hover:border-gray-300'}`}>
              <span className="inline-flex items-center gap-2 font-heading font-semibold text-sm text-ink"><Icon size={15} aria-hidden="true" /> {label}</span>
              <span className="block text-xs text-body mt-1">{hint}</span>
              <span className="grid grid-cols-4 gap-2 mt-3 text-center">
                {[[group.length, 'Pages'], [avg ?? '—', 'Avg score'], [violations, 'Violations'], [withIssues, 'With issues']].map(([v, l]) => (
                  <span key={l}><span className="block font-heading font-bold text-xl text-ink tabular-nums">{v}</span><span className="block text-[11px] text-body">{l}</span></span>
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

// Same grade letters as a page scan (nsScoreGradeInfo), with crawl-wide advice.
function verdictFor(score) {
  const { grade } = nsScoreGradeInfo(score);
  const text = grade <= 'B' ? 'Most pages pass. Keep an eye on new pages.'
    : grade <= 'D' ? 'Some pages have real barriers. Start with the worst ones.'
    : 'Many pages fail. Start with the pages listed under "Fix these first".';
  return { label: `Grade ${grade}`, text };
}

function StatTile({ value, label, sub, tone = 'text-ink' }) {
  return (
    <div className="min-w-[84px] rounded-lg border border-solid border-gray-200 bg-white px-3 py-1.5">
      <p className={`font-heading font-bold text-xl leading-none m-0 tabular-nums ${tone}`}>{value}</p>
      <p className="text-xs text-body mt-1 mb-0">{label}</p>
      {sub && <p className="text-[11px] text-body mt-0.5 mb-0">{sub}</p>}
    </div>
  );
}

// A card with the compact AccessZen header row (title, optional hint/action).
function Panel({ title, hint, action, children, className = '', id }) {
  return (
    <section className={`card ${className}`} aria-labelledby={id}>
      <div className="flex items-center gap-2 px-4 pt-3 pb-2 flex-wrap">
        <h2 id={id} className="font-heading font-semibold text-base text-ink m-0">{title}</h2>
        {hint && <span className="text-xs text-body truncate">{hint}</span>}
        {action && <div className="ml-auto shrink-0">{action}</div>}
      </div>
      {children}
    </section>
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
          className="h-7 text-xs font-semibold text-teal-800 border border-solid border-teal/40 rounded-md px-2 bg-white hover:bg-teal/5 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-60 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40">
          {running ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
          {running ? 'Fixing… (a few minutes)' : `Fix ${remaining}${prs.length ? ' more' : ''}`}
        </button>
      )}
      {error && <span role="alert" className="text-[11px] text-coral-700 max-w-[220px] text-right">{error}</span>}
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
    <th scope="col" aria-sort={active ? (currentDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(key)}
        style={{ color: 'inherit', font: 'inherit' }}
        className="inline-flex items-center gap-1 bg-transparent border-0 p-0 uppercase tracking-wider cursor-pointer hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 rounded"
      >
        {label}
        <ArrowUpDown size={12} className={active ? 'text-teal' : 'text-gray-400'} aria-hidden="true" />
      </button>
    </th>
  );
}

function ScoreMiniBar({ score }) {
  return (
    <div className="flex items-center gap-2 min-w-[80px]">
      <div className="flex-1 h-1.5 rounded-full bg-gray-200 overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${score}%`, backgroundColor: scoreHex(score) }} />
      </div>
      <span className="text-xs font-semibold text-ink w-7 text-right tabular-nums">{score}</span>
    </div>
  );
}

// One labelled row of filter buttons; exactly one is selected.
function FilterGroup({ label, options, value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Filter by ${label.toLowerCase()}`}>
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-body">{label}</span>
      {options.map((o) => (
        <FilterPill key={o.id} label={`${o.label} ${o.count}`} active={value === o.id} onClick={() => onChange(o.id)} />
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
      className={`inline-flex items-center h-7 px-3 rounded-full border border-solid text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 ${
        active ? 'bg-ink text-white border-ink' : 'bg-white text-ink border-gray-300 hover:border-gray-400'
      }`}
    >
      {label}
    </button>
  );
}

// Task 5: Top Violating Pages — clickable ranked table replacing the old bar chart
// One page's fix status on its row: merged, waiting for approval, failed.
const STATUS_PILL = 'inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-semibold whitespace-nowrap';

function RowFixStatus({ fixes }) {
  const all = Object.values(fixes || {});
  const merged = all.filter((f) => f.pr_state === 'merged').length;
  const open = [...new Set(all.filter((f) => coveredFix(f) && f.pr_state === 'open').map((f) => f.pr_url))];
  const failed = all.filter((f) => f.status === 'failed' && !f.pr_url).length;
  if (!merged && !open.length && !failed) return null;
  const prNo = (u) => u.split('/').pop();
  const waiting = 'bg-amber/10 text-amber-800 hover:bg-amber/20';
  return (
    <span className="flex flex-wrap items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
      {merged > 0 && (
        <span className={`${STATUS_PILL} bg-sage/10 text-sage-700`}><CheckCircle size={12} aria-hidden="true" /> {merged} merged</span>
      )}
      {open.length === 1 && (
        <a href={open[0]} target="_blank" rel="noopener noreferrer" title="Waiting for an Approver in Fix History"
          className={`${STATUS_PILL} ${waiting} no-underline`}>
          <Clock size={12} aria-hidden="true" /> PR #{prNo(open[0])} waiting <ExternalLink size={10} aria-hidden="true" />
        </a>
      )}
      {open.length > 1 && (
        <details className="relative">
          <summary className={`${STATUS_PILL} ${waiting} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
            title="Waiting for an Approver in Fix History">
            <Clock size={12} aria-hidden="true" /> {open.length} PRs waiting <ChevronDown size={11} aria-hidden="true" />
          </summary>
          <ul className="absolute right-0 top-7 z-20 m-0 p-1 list-none min-w-[170px] rounded-lg border border-solid border-gray-200 bg-white shadow-pop">
            {open.map((u) => (
              <li key={u}>
                <a href={u} target="_blank" rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 px-2 h-8 rounded-md text-xs font-medium text-ink no-underline hover:bg-gray-50">
                  PR #{prNo(u)} <span className="inline-flex items-center gap-1 text-[11px] text-amber-800">waiting <ExternalLink size={10} aria-hidden="true" /></span>
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
      {failed > 0 && (
        <span className={`${STATUS_PILL} bg-coral/10 text-coral-700`} title="Open the page to see why">
          <XCircle size={12} aria-hidden="true" /> {failed} failed
        </span>
      )}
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
    <div className="px-4 pb-2">
      <div className="flex items-center justify-between text-xs mb-1.5">
        <span className="text-ink"><b>{merged} of {total}</b> issues fixed</span>
        <span className="text-body">{waiting} waiting for approval</span>
      </div>
      <div className="flex h-1.5 rounded-full overflow-hidden bg-gray-100" role="img" aria-label={`${merged} of ${total} issues fixed, ${waiting} waiting for approval`}>
        <div style={{ width: `${pct}%` }} className="bg-sage" />
        <div style={{ width: `${total ? Math.round((waiting / total) * 100) : 0}%` }} className="bg-amber/60" />
      </div>
    </div>
  );
}

function TopViolatingTable({ pages, onRowClick, crawlId, support, onFixed }) {
  if (pages.length === 0) {
    return (
      <div className="px-4 py-6 text-center text-body text-sm">
        No violations found across scanned pages
      </div>
    );
  }
  const max = pages[0]?.violations ?? 1;
  return (
    <div className="divide-y divide-gray-100 border-0 border-t border-solid border-gray-100">
      {pages.map((p, idx) => {
        const pct = max > 0 ? Math.round((p.violations / max) * 100) : 0;
        const scoreColor = scoreHex(p._score);
        const s = p._summary;
        return (
          <div key={p.url} className="flex items-center gap-3 pr-4 hover:bg-gray-50 transition-colors">
          <button
            type="button"
            onClick={() => onRowClick && onRowClick(p)}
            className="flex-1 min-w-0 flex items-center gap-3 pl-4 py-2.5 text-left bg-transparent border-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal/40"
          >
            <span className="text-[11px] font-mono text-body w-6 flex-shrink-0">
              #{idx + 1}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-ink truncate m-0" title={p.url}>
                {p.name === '/' ? <>/ <span className="text-body font-normal">(start page)</span></> : (p.name || p.url)}
              </p>
              {s && (
                <p className="text-[11px] text-body m-0 mt-0.5 flex flex-wrap gap-x-2">
                  {s.critical > 0 && <span className="font-semibold text-coral-700">{s.critical} critical</span>}
                  {s.serious > 0 && <span className="font-semibold text-amber-800">{s.serious} serious</span>}
                  {s.moderate + s.minor > 0 && <span>{s.moderate + s.minor} moderate/minor</span>}
                  <span>· {s.elements} element{s.elements === 1 ? '' : 's'}</span>
                </p>
              )}
              <div className="mt-1 h-1 rounded-full bg-gray-100 overflow-hidden">
                <div className="h-full rounded-full bg-coral/60" style={{ width: `${pct}%` }} />
              </div>
            </div>
            {p._score != null && (
              <span className="text-[11px] text-body flex-shrink-0 whitespace-nowrap">
                Score <strong className="font-semibold" style={{ color: scoreColor }}>{p._score}</strong>
              </span>
            )}
            <span className="text-[11px] text-body flex-shrink-0 w-20 text-right whitespace-nowrap">
              <strong className="text-sm font-bold text-coral-700">{p.violations}</strong> {p.violations === 1 ? 'issue' : 'issues'}
            </span>
            <ChevronRight size={14} className="text-gray-500 flex-shrink-0" aria-hidden="true" />
          </button>
          {/* fixed-width column so status and buttons line up row to row */}
          <div className="w-[320px] shrink-0 flex items-center justify-end gap-2 py-2">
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
  const [drawerAssistive, setDrawerAssistive] = useState(null);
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
  const [insightTab, setInsightTab] = useState('severity');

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
    setDrawerAssistive(null);
    setDrawerLoading(true);

    // Crawled pages keep their own stored result (scan_history_id is empty for them).
    if (page.id != null && crawlId) {
      try {
        const res = await apiFetch(`/api/crawl/${crawlId}/pages/${page.id}/result`);
        const data = await res.json();
        const violations = data.ok && data.result?.axeResult?.violations;
        setDrawerViolations(Array.isArray(violations) ? violations : []);
        setDrawerAssistive(data.ok ? data.result?.assistive ?? null : null);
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
              url: job.login.from_page ? "" : job.login.url, username: job.login.username, password,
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
      <div className="h-full overflow-y-auto bg-ivory p-5 flex items-start justify-center">
        <div className="card p-6 max-w-md w-full text-center space-y-3">
          <Globe className="w-12 h-12 text-teal mx-auto" aria-hidden="true" />
          <h1 className="font-heading font-semibold text-xl text-ink m-0">No crawl selected</h1>
          <p className="text-body text-sm m-0">
            Select a crawl from history or start a new site crawl.
          </p>
          <div className="flex gap-2 justify-center flex-wrap pt-1">
            <button type="button" className="btn-secondary" onClick={goToCrawlHistory}>
              Audit History
            </button>
            <button type="button" className="btn-primary" onClick={() => navigate('new-scan')}>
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
      <div className={crawlIdProp ? 'space-y-3' : 'h-full overflow-y-auto bg-ivory p-5 space-y-3'} role="status" aria-label="Loading crawl results">
        <div className="h-28 bg-gray-100 rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => <MetricCard key={i} loading />)}
        </div>
        <div className="h-64 bg-gray-100 rounded-xl animate-pulse" />
      </div>
    );
  }

  const ringColor = scoreHex(avgScore);
  const statusChip = isActive
    ? { cls: 'bg-teal/10 text-teal-800', icon: <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />, text: job?.status === 'pending' ? 'Queued…' : 'Crawling…' }
    : isComplete
      ? { cls: 'bg-sage/10 text-sage-700', icon: <CheckCircle className="w-3 h-3" aria-hidden="true" />, text: 'Crawl complete' }
      : { cls: 'bg-amber/10 text-amber-800', icon: <AlertTriangle className="w-3 h-3" aria-hidden="true" />, text: `Crawl ${job?.status ?? 'ended'}` };
  const INSIGHT_TABS = [['severity', 'Severity'], ['wcag', 'WCAG'], ['issues', 'Issues'], ['changes', 'Changes']];

  // ---- main render ---------------------------------------------------------
  return (
    <>
      <div className={crawlIdProp ? 'space-y-3' : 'h-full overflow-y-auto bg-ivory p-5 space-y-3'}>

        {/* BACK LINK (standalone page only; the Run Audit tab has its own) */}
        {!crawlIdProp && (
          <button type="button" onClick={goToCrawlHistory} className="btn-secondary !h-8 w-fit">
            <ChevronLeft size={15} aria-hidden="true" /> Back to crawl history
          </button>
        )}

        {/* HERO: where the crawl stands */}
        <section aria-label="Crawl summary" className="card accent-top px-4 py-3.5 shadow-pop border-teal/25 bg-gradient-to-br from-white via-white to-teal/[0.07]" style={{ '--accent': ringColor }}>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <ScoreRing light value={totalPages > 0 ? avgScore : null} color={ringColor} className="w-20 h-20" />
            <div className="min-w-0 flex-1 basis-[280px]">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`inline-flex items-center gap-1 text-xs font-semibold rounded-full px-2 py-0.5 flex-shrink-0 ${statusChip.cls}`}>
                  {statusChip.icon} {statusChip.text}
                </span>
                {jobUrl && (
                  <a href={jobUrl} target="_blank" rel="noreferrer" className="text-xs text-body hover:text-teal hover:underline truncate min-w-0" title={jobUrl}>
                    {jobUrl}
                  </a>
                )}
              </div>
              {totalPages > 0 && (
                <p className="font-heading font-semibold text-lg text-ink m-0 mt-1 leading-tight">
                  {verdictFor(avgScore).label}{' '}
                  <span className="font-normal text-body text-sm">· {verdictFor(avgScore).text}</span>
                </p>
              )}
              {isActive ? (
                <div className="mt-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-ink">
                    <span>{job?.status === 'pending' ? 'Waiting for your other crawl to finish' : 'Crawl in progress'}</span><span className="tabular-nums">{progressPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden mt-1" role="progressbar" aria-label="Crawl progress" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-teal transition-[width] duration-500" style={{ width: `${progressPct}%` }} />
                  </div>
                  <p className="text-xs text-body mt-1 mb-0">
                    Discovered {job?.total_discovered ?? 0} · Scanned {job?.total_scanned ?? 0} · Failed {job?.total_failed ?? 0}. {job?.status === 'pending'
                      ? 'Crawls run one at a time; this one starts on its own.'
                      : 'Results update as pages finish.'}
                  </p>
                </div>
              ) : totalPages > 0 && (
                <div className="mt-1.5 flex items-center gap-3 flex-wrap">
                  <div className="flex h-1.5 rounded-full overflow-hidden bg-gray-100 flex-1 min-w-[120px] max-w-[260px]" role="img"
                    aria-label={`${passingPages} passing, ${failingPages} with issues, ${errorPages} failed to scan`}>
                    {passingPages > 0 && <div style={{ width: `${(passingPages / totalPages) * 100}%`, background: '#16a34a' }} />}
                    {failingPages > 0 && <div style={{ width: `${(failingPages / totalPages) * 100}%`, background: '#e0766a' }} />}
                    {errorPages > 0 && <div style={{ width: `${(errorPages / totalPages) * 100}%`, background: '#b4bec8' }} />}
                  </div>
                  <span className="text-xs text-body">
                    {passingPages} passing · {failingPages} with issues{errorPages > 0 && ` · ${errorPages} failed to scan`}
                  </span>
                </div>
              )}
            </div>
            {totalPages > 0 && (
              <div className="flex gap-2 flex-wrap">
                <StatTile {...pagesTile} />
                <StatTile value={totalViolations} label="Issue types" tone="text-coral-700"
                  sub={totalElements != null ? `${totalElements} elements affected` : null} />
                <StatTile value={failingPages} label="With issues" tone="text-amber-800" />
                <StatTile value={`${passRate}%`} label="Passing" tone="text-sage-700" />
              </div>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              {isActive && (
                <button type="button" onClick={handleStop} disabled={stopLoading} title="Stop this crawl. Pages already scanned will be saved." className="btn-secondary">
                  <OctagonX size={14} aria-hidden="true" /> {stopLoading ? 'Stopping…' : 'Stop crawl'}
                </button>
              )}
              {isComplete && (
                <button type="button" onClick={() => { setCrawlId(crawlId); navigate('executive-summary'); }} title="Open printable executive summary" className="btn-secondary">
                  <Printer size={14} aria-hidden="true" /> Executive report
                </button>
              )}
              {isComplete && (
                <button type="button" onClick={() => setShowShareModal(true)} title="Send report to Slack or Teams" className="btn-secondary">
                  <Share2 size={14} aria-hidden="true" /> Share
                </button>
              )}
              {job?.root_url && !isActive && (
                <button type="button" onClick={() => handleReCrawl()} disabled={reCrawlLoading} title="Start a new crawl of this site" className="btn-primary">
                  <RefreshCw size={14} className={reCrawlLoading ? 'animate-spin' : ''} aria-hidden="true" /> {reCrawlLoading ? 'Starting…' : 'Re-crawl'}
                </button>
              )}
            </div>
          </div>

          {reCrawlPassword !== null && job?.login && (
            <form
              className="mt-3 rounded-lg border border-solid border-gray-200 bg-gray-50 p-3 flex flex-wrap items-end gap-2"
              onSubmit={(e) => { e.preventDefault(); handleReCrawl(reCrawlPassword); }}
            >
              <div className="flex-1 min-w-[220px]">
                <label htmlFor="recrawl-password" className="block text-xs font-semibold text-ink mb-1">
                  Password for {job.login.username || 'the login'} on {pathOf(job.login.url).host}
                </label>
                <input
                  id="recrawl-password" type="password" autoComplete="new-password" autoFocus
                  value={reCrawlPassword} onChange={(e) => setReCrawlPassword(e.target.value)}
                  className="input-base"
                />
                <p className="text-xs text-body mt-1 mb-0">
                  Leave empty to sign in yourself in a browser window on this computer. The password isn't saved.
                </p>
                {reCrawlError && <p role="alert" className="text-xs font-semibold text-coral-700 mt-1 mb-0">{reCrawlError}</p>}
              </div>
              <button type="submit" disabled={reCrawlLoading} className="btn-primary">
                <RefreshCw size={14} aria-hidden="true" /> {reCrawlLoading ? 'Starting…' : 'Log in & re-crawl'}
              </button>
              <button type="button" onClick={() => { setReCrawlPassword(null); setReCrawlError(''); }} className="btn-secondary">Cancel</button>
            </form>
          )}
        </section>

        {job?.pair
          ? <LoginComparePanel job={job} pages={pages} onOpenCrawl={openCrawl} />
          : hasSections && <SectionCompare pages={enrichedPages} active={sectionFilter} onPick={setSectionFilter} finished={!isActive} />}

        <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-3 items-start">
          <div className="min-w-0 space-y-3">

            {/* 8. AI SUMMARY — Feature 2 */}
            <CrawlAISummaryPanel crawlId={crawlId} isComplete={isComplete} />

            {/* FIX THESE FIRST */}
            {topViolationPages.length > 0 && (
              <Panel
                id="fix-first-title"
                title="Fix these first"
                hint="Worst pages first. Fix one page, or every page at once, each in one pull request."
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
              </Panel>
            )}

            {/* FIX AT THE SOURCE — one fix per shared component, across every page */}
            {/* a stopped crawl still has scanned pages worth tracing */}
            <RootCausesPanel crawlId={crawlId} isComplete={!!job && !isActive} />

            {/* ALL PAGES */}
            <section aria-labelledby="crawl-pages-title" className="card overflow-hidden">
              <div className="px-3 py-2.5 border-0 border-b border-solid border-gray-100 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 id="crawl-pages-title" className="font-heading font-semibold text-base text-ink m-0 mr-1 whitespace-nowrap">
                    Pages <span className="text-sm font-normal text-body">({filteredPages.length}{filteredPages.length !== totalPages ? ` of ${totalPages}` : ''})</span>
                  </h2>
                  <div className="relative flex-shrink-0">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" aria-hidden="true" />
                    <label className="sr-only" htmlFor="crawl-search">Search pages by URL</label>
                    <input
                      id="crawl-search"
                      type="search"
                      className="field-sm !pl-8 !w-48"
                      placeholder="Search pages…"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                  <FilterGroup
                    label="Status"
                    value={statusFilter}
                    onChange={setStatusFilter}
                    options={FILTERS.map(({ id, label }) => ({ id, label, count: filterCounts[id] }))}
                  />
                  {filtersOn && (
                    <button type="button" className="text-xs font-semibold text-teal hover:underline" onClick={clearFilters}>
                      Clear filters
                    </button>
                  )}
                  <button type="button" className="btn-secondary !h-8 ml-auto flex-shrink-0" title="Export pages as CSV" onClick={() => exportCSV(enrichedPages)}>
                    <Download size={14} aria-hidden="true" /> Export CSV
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
              </div>

              {/* 8. PAGES TABLE */}
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <SortableHeader label="URL"        sortKey="url"        currentSort={sortKey} currentDir={sortDir} onSort={handleSort} />
                      <SortableHeader label="Score"      sortKey="score"      currentSort={sortKey} currentDir={sortDir} onSort={handleSort} />
                      <SortableHeader label="Violations" sortKey="violations" currentSort={sortKey} currentDir={sortDir} onSort={handleSort} />
                      <SortableHeader label="Status"     sortKey="status"     currentSort={sortKey} currentDir={sortDir} onSort={handleSort} />
                      <th scope="col" className="w-8"><span className="sr-only">Details</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPages.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center text-body !py-6">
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
                          className="cursor-pointer"
                          onClick={() => handleRowClick(page)}
                        >
                          <td className="max-w-[340px]">
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); handleRowClick(page); }}
                              title={page.url}
                              className="block max-w-full truncate text-left text-sm font-medium text-ink bg-transparent border-0 p-0 cursor-pointer hover:text-teal hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 rounded"
                            >
                              {pathOf(page.url).path}
                            </button>
                            <span className="block truncate text-[11px] text-body">
                              {pathOf(page.url).host}
                              {page.via && (
                                <span className="ml-2" title={`Opened by clicking “${page.via}” on ${page.parent_url || ''}`}>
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
                          <td className="min-w-[120px]">
                            <ScoreMiniBar score={page._score} />
                          </td>
                          <td className="whitespace-nowrap">
                            <span className={`font-semibold tabular-nums ${page._violations > 0 ? 'text-coral-700' : 'text-sage-700'}`}>
                              {page._violations}
                            </span>
                          </td>
                          <td className="whitespace-nowrap">
                            <StatusBadge status={page._status} />
                          </td>
                          <td className="text-right">
                            <ChevronRight size={15} className="text-gray-500 inline" aria-hidden="true" />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {filteredPages.length > 0 && (
                <nav aria-label="Pages table pagination" className="px-3 py-2 border-0 border-t border-solid border-gray-100 flex flex-wrap items-center gap-3 text-xs text-body">
                  <span>
                    Showing {currentTablePage * ROWS_PER_PAGE + 1}–{currentTablePage * ROWS_PER_PAGE + pageRows.length} of {filteredPages.length}
                    {filteredPages.length < totalPages && <> filtered pages ({totalPages} in total) ·{' '}
                      <button type="button" className="font-semibold text-teal hover:underline" onClick={clearFilters}>Show all</button>
                    </>}
                    {filteredPages.length === totalPages && ' pages'}
                  </span>
                  {pageCount > 1 && (
                    <span className="flex items-center gap-1 ml-auto">
                      <button type="button" className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-solid border-gray-200 bg-white font-semibold text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
                        disabled={currentTablePage === 0} onClick={() => setTablePage(currentTablePage - 1)}>
                        <ChevronLeft size={14} aria-hidden="true" /> Previous
                      </button>
                      {Array.from({ length: pageCount }, (_, i) => i)
                        .filter((i) => pageCount <= 7 || i === 0 || i === pageCount - 1 || Math.abs(i - currentTablePage) <= 1)
                        .map((i, n, shown) => (
                          <span key={i} className="flex items-center gap-1">
                            {n > 0 && i - shown[n - 1] > 1 && <span aria-hidden="true">…</span>}
                            <button type="button" aria-current={i === currentTablePage ? 'page' : undefined} aria-label={`Page ${i + 1}`}
                              className={`min-w-[28px] h-7 px-2 rounded-lg font-semibold tabular-nums ${i === currentTablePage ? 'bg-teal text-white' : 'text-ink hover:bg-gray-100'}`}
                              onClick={() => setTablePage(i)}>{i + 1}</button>
                          </span>
                        ))}
                      <button type="button" className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-solid border-gray-200 bg-white font-semibold text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
                        disabled={currentTablePage >= pageCount - 1} onClick={() => setTablePage(currentTablePage + 1)}>
                        Next <ChevronRight size={14} aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </nav>
              )}
            </section>
          </div>

          {/* INSIGHTS SIDEBAR: intelligence + changes since the last crawl */}
          <div className="min-w-0 space-y-3">
            {isComplete && (
              <aside aria-label="Crawl insights" className="min-w-0 card overflow-hidden lg:sticky lg:top-3">
                <div role="tablist" aria-label="Insights" className="flex gap-1 p-1.5 border-0 border-b border-solid border-gray-200 bg-gray-50">
                  {INSIGHT_TABS.map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      id={`insight-tab-${id}`}
                      aria-selected={insightTab === id}
                      aria-controls="insight-panel"
                      tabIndex={insightTab === id ? 0 : -1}
                      onClick={() => setInsightTab(id)}
                      onKeyDown={(e) => {
                        const ids = INSIGHT_TABS.map(([t]) => t);
                        const i = ids.indexOf(insightTab);
                        const next = e.key === 'ArrowRight' ? ids[(i + 1) % ids.length] : e.key === 'ArrowLeft' ? ids[(i + ids.length - 1) % ids.length] : null;
                        if (next) { e.preventDefault(); setInsightTab(next); document.getElementById(`insight-tab-${next}`)?.focus(); }
                      }}
                      className={`h-7 flex-1 px-2 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer border border-solid transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 ${insightTab === id ? 'bg-teal text-white border-teal shadow-sm' : 'bg-transparent text-body border-transparent hover:bg-white hover:text-ink'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div id="insight-panel" role="tabpanel" aria-labelledby={`insight-tab-${insightTab}`} className="p-3 max-h-[calc(100vh-190px)] overflow-y-auto">
                  {/* 5. ACCESSIBILITY INTELLIGENCE — Task 1 */}
                  {/* both stay mounted (hidden, not unmounted) so switching tabs doesn't refetch */}
                  <div hidden={insightTab === 'changes'}>
                    <CrawlIntelPanel crawlId={crawlId} isComplete={isComplete} tab={insightTab === 'changes' ? 'severity' : insightTab} />
                  </div>
                  {/* 6. REGRESSION DETECTION — Task 3 */}
                  <div hidden={insightTab !== 'changes'}>
                    <CrawlRegressionPanel crawlId={crawlId} isComplete={isComplete} compact />
                  </div>
                </div>
              </aside>
            )}

            {/* 7. PAGE TRENDS — Feature 6 */}
            <PageTrendsPanel crawlId={crawlId} isComplete={isComplete} />
          </div>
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
            assistive: drawerAssistive,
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
