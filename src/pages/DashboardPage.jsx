import { apiFetch } from '../utils/api';
import { useState, useEffect, useId } from 'react';
import {
  AlertCircle, AlertTriangle, FileText, Wrench, ScanLine, History, ArrowRight,
  TrendingUp, TrendingDown, Minus,
} from 'lucide-react';
import { formatUrl, formatShortDate } from '../utils/format';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useApp } from '../context/AppContext';
import ScoreRing from '../components/ui/ScoreRing';
import SetupChecklist from '../components/ui/SetupChecklist';
import TokenExpiryNotice from '../components/ui/TokenExpiryNotice';
import { getRuleTitle } from '../config/axeFixGuidance';

const SEVERITIES = [
  { key: 'critical', label: 'Critical', hint: 'Blocks users — fix first', color: '#dc2626' },
  { key: 'serious',  label: 'Serious',  hint: 'Major barrier',            color: '#ea580c' },
  { key: 'moderate', label: 'Moderate', hint: 'Causes difficulty',        color: '#2563eb' },
  { key: 'minor',    label: 'Minor',    hint: 'Small annoyance',          color: '#8892a0' },
];

const ruleName = (id) => getRuleTitle(id);

const WCAG_NAMES = {
  wcag2a: 'WCAG 2.0 · Level A', wcag2aa: 'WCAG 2.0 · Level AA',
  wcag21a: 'WCAG 2.1 · Level A', wcag21aa: 'WCAG 2.1 · Level AA',
  wcag22aa: 'WCAG 2.2 · Level AA',
};
const wcagName = (tag) => {
  if (WCAG_NAMES[tag]) return WCAG_NAMES[tag];
  const m = /^wcag(\d)(\d)(\d+)$/.exec(tag);
  return m ? `Criterion ${m[1]}.${m[2]}.${m[3]}` : tag;
};

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

const scoreVerdict = (s) => (s == null
  ? { label: 'No scans yet', text: 'Run your first audit to see your score.' }
  : s >= 80 ? { label: 'Good', text: 'Most checks pass. Keep an eye on new pages.' }
  : s >= 65 ? { label: 'Fair', text: 'Some real barriers remain — start with critical issues.' }
  : { label: 'Needs work', text: 'Many checks fail. Fix critical issues first.' });

// Ring + accent colour for a score (same bands as the verdict and the score pills).
const scoreHex = (s) => (s == null ? '#16705f' : s >= 80 ? '#0F766E' : s >= 65 ? '#F59E0B' : '#E76F51');
const scorePill = (s) => ((s ?? 0) >= 80 ? 'bg-sage/15 text-sage-700'
  : (s ?? 0) >= 65 ? 'bg-amber/15 text-amber-800'
  : 'bg-coral/15 text-coral-700');

const TREND_RANGES = [
  { days: 15, label: 'Last 15 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 45, label: 'Last 45 days' },
  { days: 90, label: 'Last 90 days' },
];

const TREND_METRICS = {
  total_violations: { label: 'Total issues', color: '#1a7a6a' },
  critical:          { label: 'Critical',    color: '#dc2626' },
  serious:           { label: 'Serious',     color: '#ea580c' },
  moderate:          { label: 'Moderate',    color: '#2563eb' },
  minor:             { label: 'Minor',       color: '#6b7280' },
};

/* Labelled bar rows (most common issues, WCAG standards). */
function BarRows({ items, color = '#6c70cc' }) {
  const max = Math.max(1, ...items.map(i => i.count));
  const total = items.reduce((s, i) => s + i.count, 0) || 1;
  return (
    <ul className="m-0 list-none space-y-1 p-0">
      {items.map(({ id, label, count }) => (
        <li key={id} className="group rounded-md px-1.5 py-1 transition-colors hover:bg-gray-50" title={`${Math.round((count / total) * 100)}% of these issues`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-ink" title={id}>{label}</span>
            <span className="flex items-baseline gap-1.5 flex-shrink-0">
              <span className="text-[11px] text-gray-500 opacity-0 transition-opacity duration-150 group-hover:opacity-100">{Math.round((count / total) * 100)}%</span>
              <span className="font-semibold text-ink tabular-nums">{count}</span>
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
            <div className="h-full rounded-full transition-[filter] duration-200 group-hover:brightness-90" style={{ width: `${(count / max) * 100}%`, backgroundColor: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function TrendTooltip({ active, payload, label, series }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-2.5 py-2 shadow-pop text-xs">
      <p className="m-0 mb-1 font-semibold text-ink">{label}</p>
      {series.map(({ key, label: name, color }) => {
        const p = payload.find(x => x.dataKey === key);
        return p ? (
          <p key={key} className="m-0 flex items-center justify-between gap-4 text-body">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />{name}</span>
            <span className="font-semibold text-ink tabular-nums">{p.value}</span>
          </p>
        ) : null;
      })}
    </div>
  );
}

function TrendChart({ data, series }) {
  const gid = useId().replace(/:/g, '');
  const [hover, setHover] = useState(null);
  return (
    <div>
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={data} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}>
          <defs>
            {series.map(({ key, color }) => (
              <linearGradient key={key} id={`${gid}-${key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.22} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 4" stroke="#eef1f3" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} tick={{ fontSize: 11, fill: '#6b7683' }} stroke="#e4e8eb" tickLine={false} minTickGap={24} />
          <YAxis tick={{ fontSize: 11, fill: '#6b7683' }} stroke="transparent" tickLine={false} allowDecimals={false} />
          <Tooltip cursor={{ stroke: '#b6c0c8', strokeDasharray: '3 3' }} content={<TrendTooltip series={series} />} />
          {series.map(({ key, label, color }) => (
            <Area
              key={key} type="monotone" dataKey={key} name={label} stroke={color}
              strokeWidth={hover === key ? 3 : 2} strokeOpacity={hover && hover !== key ? 0.2 : 1}
              fill={`url(#${gid}-${key})`} fillOpacity={hover && hover !== key ? 0.2 : 1}
              dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
      <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Chart legend">
        {series.map(({ key, label, color }) => (
          <button
            key={key} type="button"
            onMouseEnter={() => setHover(key)} onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(key)} onBlur={() => setHover(null)}
            className="inline-flex items-center gap-1.5 rounded-md border-0 bg-transparent px-1.5 min-h-[24px] text-xs text-body transition-colors hover:bg-gray-100 hover:text-ink"
          >
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ─── page ─── */
export default function DashboardPage() {
  const { navigate, user } = useApp();
  const [historyItems, setHistoryItems] = useState([]);
  const [trendData, setTrendData]       = useState([]);
  const [trendSummary, setTrendSummary] = useState(null);
  const [loading, setLoading]           = useState(true);
  const [trendAvail, setTrendAvail]     = useState(true);
  const [severityBreakdown, setSeverityBreakdown] = useState(null);
  const [wcagBreakdown, setWcagBreakdown] = useState(null);
  const [topIssueTypes, setTopIssueTypes] = useState([]);
  const [intelLoading, setIntelLoading] = useState(true);
  const [fixesApplied, setFixesApplied] = useState(0);
  const [trendDays, setTrendDays] = useState(30);
  const [trendLoading, setTrendLoading] = useState(true);
  const [hoverSev, setHoverSev] = useState(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const fallback = { ok: false };
        const safeJson = (res) => res.json().catch(() => fallback);
        const histJson = await apiFetch('/api/history').then(safeJson).catch(() => fallback);
        if (histJson.ok && Array.isArray(histJson.items)) {
          setHistoryItems(histJson.items);
        }
      } catch {
        // network failure — all states remain at empty defaults
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setTrendLoading(true);
      try {
        const fallback = { ok: false };
        const trendJson = await apiFetch(`/api/trends?days=${trendDays}`).then(res => res.json()).catch(() => fallback);
        if (cancelled) return;
        if (trendJson.ok && trendJson.available && Array.isArray(trendJson.data)) {
          setTrendData(trendJson.data);
          setTrendSummary(trendJson.summary ?? null);
          setTrendAvail(true);
        } else {
          setTrendData([]);
          setTrendAvail(false);
        }
      } catch {
        if (!cancelled) setTrendAvail(false);
      } finally {
        if (!cancelled) setTrendLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [trendDays]);

  useEffect(() => {
    (async () => {
      setIntelLoading(true);
      try {
        const res  = await apiFetch('/api/violations/summary?limit=25');
        const json = await res.json().catch(() => ({ ok: false }));
        if (json.ok && json.available) {
          setSeverityBreakdown(json.severity_breakdown ?? null);
          setWcagBreakdown(json.wcag_breakdown ?? null);
          setTopIssueTypes(Array.isArray(json.top_issue_types) ? json.top_issue_types.slice(0, 6) : []);
        }
      } catch {
        // leave at defaults
      } finally {
        setIntelLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/fixes?limit=200')
      .then(res => res.json())
      .then(data => {
        if (cancelled || !data.ok || !Array.isArray(data.fixes)) return;
        setFixesApplied(data.fixes.filter(f => f.merged).length);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  /* ── base metrics ── */
  const totalScans      = historyItems.length;

  const avgPassRate = trendSummary?.avg_pass_rate != null
    ? Math.round(trendSummary.avg_pass_rate)
    : historyItems.length > 0
      ? Math.round(historyItems.reduce((s, i) => s + (i.passRate ?? 0), 0) / historyItems.length)
      : null;

  const recentAudits = [...historyItems]
    .sort((a, b) => new Date(b.timestamp ?? 0) - new Date(a.timestamp ?? 0))
    .slice(0, 5);


  const getStatusValue = (item) => (item.score ?? item.passRate ?? 0) >= 70 ? 'Passed' : 'Needs review';

  /* ── derived display values ── */
  const verdict = scoreVerdict(avgPassRate);
  const accent = scoreHex(avgPassRate);
  const lastTwo = recentAudits.slice(0, 2).map(i => i.passRate);
  const delta = lastTwo.length === 2 && lastTwo[0] != null && lastTwo[1] != null ? lastTwo[0] - lastTwo[1] : null;
  const sev = severityBreakdown ?? {};
  const sevTotal = SEVERITIES.reduce((s, { key }) => s + (sev[key] ?? 0), 0);
  const urgent = (sev.critical ?? 0) + (sev.serious ?? 0);
  const noAudits = !loading && totalScans === 0;

  const STAT_CARDS = [
    {
      label: 'Critical issues', icon: AlertCircle, tone: 'bg-coral/10 text-coral-700',
      value: sev.critical ?? 0, sub: noAudits ? 'No audits yet' : (sev.critical ?? 0) > 0 ? 'Fix these first' : 'None found — great', loading: intelLoading, page: 'scan-history',
    },
    {
      label: 'Serious issues', icon: AlertTriangle, tone: 'bg-amber/10 text-amber-800',
      value: sev.serious ?? 0, sub: noAudits ? 'No audits yet' : (sev.serious ?? 0) > 0 ? 'Address soon' : 'None found — great', loading: intelLoading, page: 'scan-history',
    },
    {
      label: 'Audits run', icon: FileText, tone: 'bg-iris-100 text-iris-700',
      value: totalScans, sub: 'View audit history', loading, page: 'scan-history',
    },
    {
      label: 'Fixes merged', icon: Wrench, tone: 'bg-sage/10 text-sage-700',
      value: fixesApplied, sub: 'Auto-Fix pull requests', loading: false, page: 'fix-history',
    },
  ];

  const trendSeries = Object.entries(TREND_METRICS)
    .filter(([key]) => key !== 'total_violations')
    .map(([key, { label, color }]) => ({ key, label, color }));

  /* ─── render ─── */
  return (
    <div className="flex-1 overflow-auto bg-ivory">
      <div className="max-w-[1600px] mx-auto p-5 space-y-4">

        {/* ── HEADER ── */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-heading font-semibold text-2xl text-ink m-0">
              {greeting()}{user?.firstName ? `, ${user.firstName}` : ''}
            </h1>
            <p className="text-sm text-body mt-0.5 mb-0">Here&apos;s how accessible your websites are right now.</p>
          </div>
          <button onClick={() => navigate('new-scan')} className="btn-primary">
            <ScanLine size={15} /> Run audit
          </button>
        </div>

        <SetupChecklist scanCount={historyItems.length} scansLoading={loading} />
        <TokenExpiryNotice />

        {/* ── HERO: SCORE + SEVERITY ── */}
        <div className="grid lg:grid-cols-[1.1fr_1fr] gap-4">
          <section
            aria-label="Accessibility score"
            className="card accent-top p-5 shadow-pop border-teal/25 bg-gradient-to-br from-white via-teal/[0.04] to-teal/[0.12]"
            style={{ '--accent': accent }}
          >
            <h2 className="font-heading font-semibold text-lg text-ink m-0">Accessibility score</h2>
            <div className="mt-3 flex items-center gap-5 flex-wrap">
              {loading
                ? <div className="w-28 h-28 rounded-full bg-gray-100 animate-pulse" />
                : <ScoreRing value={avgPassRate} className="w-28 h-28" light color={accent} />}
              <div className="min-w-0 flex-1">
                <p className="font-heading text-xl font-semibold text-ink m-0">{verdict.label}</p>
                <p className="text-sm text-body mt-1 mb-0">{verdict.text}</p>
                <p className="mt-2.5 mb-0 inline-flex items-center gap-1.5 text-xs font-medium bg-gray-100 text-body rounded-full px-2.5 py-1">
                  {delta == null ? <Minus size={12} /> : delta >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                  {delta == null ? 'Run again to see how your score changes'
                    : delta === 0 ? 'No change since last audit'
                    : `${delta > 0 ? '+' : ''}${delta} pts since last audit`}
                </p>
              </div>
            </div>
            <p className="text-xs text-body mt-3 mb-0">Average share of accessibility checks that pass across your recent audits.</p>
          </section>

          <section aria-label="Issues by severity" className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-heading font-semibold text-base text-ink m-0">Issues by severity</h2>
                <p className="text-xs text-body mt-0.5 mb-0">Across your recent audits</p>
              </div>
              {!intelLoading && sevTotal > 0 && (
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${urgent > 0 ? 'bg-coral/10 text-coral-700' : 'bg-sage/10 text-sage-700'}`}>
                  {urgent > 0 ? `${urgent} need attention` : 'Nothing urgent'}
                </span>
              )}
            </div>
            {intelLoading ? (
              <div className="h-32 mt-5 bg-gray-50 rounded-xl animate-pulse" />
            ) : sevTotal === 0 ? (
              <p className="text-sm text-body py-10 text-center m-0">No issues recorded yet. Run an audit to see them here.</p>
            ) : (
              <>
                <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img"
                  aria-label={SEVERITIES.map(({ key, label }) => `${label} ${sev[key] ?? 0}`).join(', ')}>
                  {SEVERITIES.map(({ key, color }) => (sev[key] ?? 0) > 0 && (
                    <div key={key} className="h-full rounded-full transition-[opacity,transform] duration-200"
                      style={{
                        width: `${((sev[key] ?? 0) / sevTotal) * 100}%`, backgroundColor: color,
                        opacity: hoverSev && hoverSev !== key ? 0.3 : 1,
                        transform: hoverSev === key ? 'scaleY(1.5)' : 'none',
                      }} />
                  ))}
                </div>
                <ul className="m-0 mt-3 list-none space-y-0.5 p-0">
                  {SEVERITIES.map(({ key, label, hint, color }) => (
                    <li key={key} onMouseEnter={() => setHoverSev(key)} onMouseLeave={() => setHoverSev(null)}
                      className="flex cursor-default items-center gap-2.5 rounded-md px-1.5 py-1 transition-colors hover:bg-gray-50">
                      <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: color }} />
                      <span className="w-16 text-sm font-medium text-ink">{label}</span>
                      <span className="flex-1 truncate text-xs text-body">{hint}</span>
                      <span className="text-sm font-semibold text-ink tabular-nums">{sev[key] ?? 0}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>

        {/* ── STAT TILES ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {STAT_CARDS.map((s) => (
            <button
              key={s.label}
              onClick={() => navigate(s.page)}
              className="card card-hover px-3 py-2.5 flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
            >
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${s.tone}`}>
                <s.icon size={16} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-body font-medium m-0 truncate">{s.label}</p>
                <div className="flex items-baseline gap-1.5 min-w-0">
                  {s.loading
                    ? <span className="h-5 w-8 bg-gray-100 rounded animate-pulse inline-block" />
                    : <span className="font-heading text-xl font-bold text-ink tabular-nums leading-tight">{s.value}</span>}
                  <span className="text-[11px] text-gray-500 truncate">{s.sub}</span>
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* ── TREND + TOP ISSUES ── */}
        <div className="grid lg:grid-cols-[1.4fr_1fr] gap-4">
          <section aria-label="Issue trend" className="card p-5">
            <div className="flex items-center justify-between gap-3 mb-1">
              <div>
                <h2 className="font-heading font-semibold text-base text-ink m-0">Issue trend</h2>
                <p className="text-xs text-body mt-0.5 mb-0">Are things getting better? Lines going down is good.</p>
              </div>
              <select
                aria-label="Trend period"
                className="select-base !w-auto text-xs"
                value={trendDays}
                onChange={(e) => setTrendDays(Number(e.target.value))}
              >
                {TREND_RANGES.map(({ days, label }) => <option key={days} value={days}>{label}</option>)}
              </select>
            </div>
            <div className="mt-3">
              {trendLoading ? (
                <div className="h-[220px] bg-gray-50 rounded-xl animate-pulse" />
              ) : !trendAvail || trendData.length === 0 ? (
                <div className="h-[220px] flex flex-col items-center justify-center text-center text-sm text-body">
                  <TrendingUp size={22} className="text-gray-300 mb-2" />
                  No audits in this period yet
                  <span className="text-xs mt-0.5">Pick a longer period, or run an audit.</span>
                </div>
              ) : (
                <TrendChart data={trendData} series={trendSeries} />
              )}
            </div>
          </section>

          <section aria-label="Most common issues" className="card p-5">
            <h2 className="font-heading font-semibold text-base text-ink m-0">Most common issues</h2>
            <p className="text-xs text-body mt-0.5 mb-3">Fixing these removes the most problems</p>
            {intelLoading ? (
              <div className="h-[220px] bg-gray-50 rounded-xl animate-pulse" />
            ) : topIssueTypes.length === 0 ? (
              <p className="text-sm text-body py-10 text-center m-0">No issues recorded yet.</p>
            ) : (
              <BarRows items={topIssueTypes.map(({ rule_id, count }) => ({ id: rule_id, label: ruleName(rule_id), count }))} />
            )}
          </section>
        </div>

        {/* ── RECENT AUDITS + WCAG ── */}
        <div className="grid lg:grid-cols-[1.4fr_1fr] gap-4">
          <section aria-label="Recent audits" className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-heading font-semibold text-base text-ink m-0">Recent audits</h2>
                <p className="text-xs text-body mt-0.5 mb-0">Score of 70+ counts as passed</p>
              </div>
              <button onClick={() => navigate('scan-history')} className="btn-ghost text-teal">
                View all <ArrowRight size={12} />
              </button>
            </div>
            {loading ? (
              <div className="space-y-3">{[0, 1, 2].map(i => <div key={i} className="h-8 bg-gray-100 rounded animate-pulse" />)}</div>
            ) : recentAudits.length === 0 ? (
              <div className="py-10 text-center">
                <History size={22} className="text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-body m-0">Your audits will show up here.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>{['Website', 'Score', 'Issues', 'Status', 'Date'].map(h => <th key={h}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {recentAudits.map((item) => (
                      <tr key={item.id}>
                        <td className="font-medium max-w-[220px] truncate" title={item.url}>{formatUrl(item.url ?? '')}</td>
                        <td>
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-md tabular-nums ${scorePill(item.score ?? item.passRate)}`}>{item.score ?? item.passRate ?? '—'}</span>
                        </td>
                        <td className="text-body tabular-nums">{item.violations ?? 0}</td>
                        <td><StatusBadge status={getStatusValue(item)} /></td>
                        <td className="text-body whitespace-nowrap">{item.timestamp ? formatShortDate(item.timestamp) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-label="WCAG standards" className="card p-5">
            <h2 className="font-heading font-semibold text-base text-ink m-0">By WCAG standard</h2>
            <p className="text-xs text-body mt-0.5 mb-3">Which accessibility rules are failing</p>
            {intelLoading ? (
              <div className="h-40 bg-gray-50 rounded-xl animate-pulse" />
            ) : !wcagBreakdown || wcagBreakdown.length === 0 ? (
              <p className="text-sm text-body py-10 text-center m-0">No data yet.</p>
            ) : (
              <BarRows color="#2563eb" items={wcagBreakdown.slice(0, 6).map(({ tag, count }) => ({ id: tag, label: wcagName(tag), count }))} />
            )}
          </section>
        </div>

      </div>
    </div>
  );
}
