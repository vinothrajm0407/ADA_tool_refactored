import { apiFetch } from '../utils/api';
import { useState, useEffect } from 'react';
import {
  Plus, Trash2, Play, RefreshCw, Square,
  Pencil, ChevronDown, Search, X,
  Clock, CheckCircle2, MoreHorizontal,
} from 'lucide-react';
import GlowInput from '../components/ui/GlowInput';
import PageHeader from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useApp } from '../context/AppContext';
import { dayScheduleToCron, cronToDaySchedule } from '../utils/scheduleDays';

const FREQ_LABELS = { hourly: 'Hourly', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };
const FREQ_OPTIONS = ['hourly', 'daily', 'weekly', 'monthly'];
const STATUS_FILTERS = ['all', 'active', 'paused', 'running'];

const RUN_STATUS_BADGE = {
  completed: 'Passed',
  failed: 'Failed',
  cancelled: 'Failed',
  running: 'Running',
  pending: 'Running',
};

// The "time of day" / "run at minute" picker shows the browser's LOCAL wall
// clock, but the backend computes next-run times in UTC — so the value has to
// cross that boundary converted, in both directions, or the schedule fires at
// the wrong instant (this is exactly what was happening: a local 15:08 was
// being stored and used as if it meant 15:08 UTC). Using today's date as the
// reference handles fractional-hour offsets (e.g. IST's +5:30) correctly via
// the JS Date engine's own UTC arithmetic — no manual offset math needed.
function localTimeToUtc(hhmm) {
  if (!hhmm) return hhmm;
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function utcTimeToLocal(hhmm) {
  if (!hhmm) return hhmm;
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setUTCHours(h, m, 0, 0);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const DOW_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DEFAULT_DAY_TIME = '09:00';
const pad2 = (n) => String(n).padStart(2, '0');

// Best-effort English summary of a 5-field cron expression — covers the common
// shapes (every-N via "*/N", a fixed time, a fixed weekday/day-of-month) and
// falls back to echoing the raw expression for anything more exotic, so the
// preview never lies, it just gets less chatty for unusual patterns.
function cronToEnglish(expr) {
  if (!expr) return '';
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return expr;
  const [min, hour, dom, month, dow] = parts;
  const minStep = min.match(/^\*\/(\d+)$/);
  if (minStep && hour === '*' && dom === '*' && month === '*' && dow === '*') {
    return `Runs every ${minStep[1]} minutes`;
  }
  const hourStep = hour.match(/^\*\/(\d+)$/);
  if (hourStep && !isNaN(Number(min)) && dom === '*' && month === '*' && dow === '*') {
    return `Runs every ${hourStep[1]} hours, at minute ${min}`;
  }
  const fixedTime = !isNaN(Number(min)) && !isNaN(Number(hour));
  if (fixedTime && dom === '*' && month === '*' && /^\d$/.test(dow)) {
    return `Runs at ${pad2(hour)}:${pad2(min)} UTC, only on ${DOW_NAMES[Number(dow)]}`;
  }
  if (fixedTime && !isNaN(Number(dom)) && month === '*' && dow === '*') {
    return `Runs at ${pad2(hour)}:${pad2(min)} UTC, on day ${dom} of the month`;
  }
  if (fixedTime && dom === '*' && month === '*' && dow === '*') {
    return `Runs daily at ${pad2(hour)}:${pad2(min)} UTC`;
  }
  if (min === '*' && hour === '*' && dom === '*' && month === '*' && dow === '*') {
    return 'Runs every minute';
  }
  return `Runs on schedule: ${expr}`;
}

// Countdown text for the "Time Until Run" column — recomputed every 60s from
// a shared `now` tick so every row updates together without per-row timers.
function timeUntil(iso, now) {
  if (!iso) return null;
  const diffMs = new Date(iso).getTime() - now;
  if (diffMs <= 0) return 'Due now';
  const mins = Math.floor(diffMs / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const remMins = mins % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${remMins}m`;
  return `${remMins}m`;
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return iso; }
}

// Shared form classes (AccessZen): compact 36px fields with a fixed-height label row.
const FIELD = 'input-base h-9 text-sm border-gray-300';
const LABEL = 'block h-4 leading-4 text-xs font-semibold text-ink mb-1';

function RunHistoryRow({ scheduleId }) {
  const { navigate, setCrawlId } = useApp();
  const [runs, setRuns] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`/api/crawl-schedules/${scheduleId}/runs?limit=5`);
        const data = await res.json();
        if (cancelled) return;
        if (data.ok) setRuns(data.items || []);
        else setError(data.error || 'Failed to load run history');
      } catch (e) {
        if (!cancelled) setError(e.message || 'Network error');
      }
    })();
    return () => { cancelled = true; };
  }, [scheduleId]);

  return (
    <div className="border-0 border-t border-solid border-gray-100 bg-ivory/60 px-4 py-3 rounded-b-xl">
      {runs === null && !error && <p className="text-xs text-body m-0 pl-10">Loading run history…</p>}
      {error && <p className="text-xs text-coral-700 m-0 pl-10">{error}</p>}
      {runs && runs.length === 0 && <p className="text-xs text-body m-0 pl-10">No runs yet. Use &ldquo;Run now&rdquo; to start one.</p>}
      {runs && runs.length > 0 && (
        <>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-body mt-0 mb-1.5 pl-10">Recent runs</p>
          <ul className="space-y-1 list-none p-0 m-0 pl-10">
            {runs.map((run) => (
              <li key={run.crawl_id}>
                <button
                  type="button"
                  className="w-full flex items-center justify-between gap-3 text-xs text-left rounded-lg px-3 py-1.5 bg-white border border-solid border-gray-100 hover:border-teal/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
                  onClick={() => { setCrawlId(run.crawl_id); navigate('crawl-results'); }}
                >
                  <span className="text-ink">{formatDate(run.created_at)}</span>
                  <span className="text-body text-xs">
                    {run.total_scanned ?? 0} scanned{run.total_failed ? `, ${run.total_failed} failed` : ''}
                  </span>
                  <StatusBadge status={RUN_STATUS_BADGE[run.status] || 'Needs review'} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Switch({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onClick={onChange}
      disabled={disabled}
      className="relative w-[34px] h-6 inline-flex items-center justify-center rounded-full border-0 bg-transparent p-0 flex-shrink-0 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 focus-visible:ring-offset-2"
    >
      <span className={`relative block w-[30px] h-[18px] rounded-full transition-colors ${checked ? 'bg-teal' : 'bg-gray-400'}`}>
        <span className={`absolute top-[3px] left-[3px] w-3 h-3 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-3' : ''}`} />
      </span>
    </button>
  );
}

const ICON_BTN = 'inline-flex items-center justify-center w-9 h-9 rounded-lg text-body border-0 bg-transparent cursor-pointer transition-colors disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40';

// "Weekly at 09:00" / "Runs daily at 09:00 UTC" — the schedule in plain words.
function describeSchedule(item) {
  const onDay = item.schedule_type === 'cron' && cronToDaySchedule(item.cron_expression);
  if (onDay) {
    return onDay.freq === 'weekly'
      ? `Weekly on ${DOW_NAMES[onDay.day]} at ${onDay.time}`
      : `Monthly on day ${onDay.day} at ${onDay.time}`;
  }
  if (item.schedule_type === 'cron') return cronToEnglish(item.cron_expression);
  const freq = FREQ_LABELS[item.frequency] || item.frequency;
  const t = item.time_of_day ? utcTimeToLocal(item.time_of_day) : null;
  if (item.frequency === 'hourly') return t ? `Every hour, at minute ${t.split(':')[1]}` : 'Every hour';
  return t ? `${freq} at ${t}` : freq;
}

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

export default function CrawlSchedulesPage() {
  const { navigate, setCrawlId } = useApp();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [available, setAvailable] = useState(true);

  // Search / filter
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Create / edit form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [newUrl, setNewUrl] = useState('');
  const [newName, setNewName] = useState('');
  const [newFreq, setNewFreq] = useState('weekly');
  const [newTime, setNewTime] = useState('');
  const [newDow, setNewDow] = useState(() => new Date().getDay());
  const [newDom, setNewDom] = useState(() => Math.min(new Date().getDate(), 28));
  const [newScheduleType, setNewScheduleType] = useState('simple');
  const [cronMin, setCronMin] = useState('*');
  const [cronHour, setCronHour] = useState('*');
  const [cronDom, setCronDom] = useState('*');
  const [cronMonth, setCronMonth] = useState('*');
  const [cronDow, setCronDow] = useState('*');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());

  // In-flight action trackers
  const [togglingId, setTogglingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [runningId, setRunningId] = useState(null);
  const [stoppingId, setStoppingId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [menuId, setMenuId] = useState(null);

  useEffect(() => { loadSchedules(); }, []);
  // Close the row "more actions" menu on outside click or Escape.
  useEffect(() => {
    if (menuId === null) return;
    const onDown = (e) => { if (!e.target.closest('[data-menu-root]')) setMenuId(null); };
    const onKey = (e) => { if (e.key === 'Escape') setMenuId(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menuId]);
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  async function loadSchedules() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/crawl-schedules');
      const data = await res.json();
      if (data.ok) {
        setItems(data.items || []);
        setAvailable(data.available !== false);
      } else {
        setError(data.error || 'Failed to load schedules');
      }
    } catch (e) {
      setError(e.message || 'Network error');
    }
    setLoading(false);
  }

  function resetForm() {
    setShowForm(false);
    setEditingId(null);
    setNewUrl('');
    setNewName('');
    setNewFreq('weekly');
    setNewTime('');
    setNewDow(new Date().getDay());
    setNewDom(Math.min(new Date().getDate(), 28));
    setNewScheduleType('simple');
    setCronMin('*'); setCronHour('*'); setCronDom('*'); setCronMonth('*'); setCronDow('*');
    setCreateError('');
  }

  function openCreateForm() {
    resetForm();
    setShowForm(true);
  }

  function openEditForm(item) {
    setEditingId(item.id);
    setNewUrl(item.root_url);
    setNewName(item.name || '');
    setNewFreq(item.frequency === 'cron' ? 'weekly' : item.frequency);
    setNewTime(item.time_of_day ? utcTimeToLocal(item.time_of_day) : '');
    const onDay = item.schedule_type === 'cron' && cronToDaySchedule(item.cron_expression);
    if (onDay) {
      setNewScheduleType('simple');
      setNewFreq(onDay.freq);
      setNewTime(onDay.time);
      if (onDay.freq === 'weekly') setNewDow(onDay.day); else setNewDom(onDay.day);
    } else if (item.schedule_type === 'cron' && item.cron_expression) {
      setNewScheduleType('cron');
      const [min, hour, dom, month, dow] = item.cron_expression.trim().split(/\s+/);
      setCronMin(min || '*'); setCronHour(hour || '*'); setCronDom(dom || '*');
      setCronMonth(month || '*'); setCronDow(dow || '*');
    } else {
      setNewScheduleType('simple');
      setCronMin('*'); setCronHour('*'); setCronDom('*'); setCronMonth('*'); setCronDow('*');
    }
    setCreateError('');
    setShowForm(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const url = newUrl.trim();
    if (!editingId && !url) { setCreateError('URL is required'); return; }
    setCreating(true);
    setCreateError('');
    const timeOfDayUtc = localTimeToUtc(newTime);
    const cronExpression = `${cronMin} ${cronHour} ${cronDom} ${cronMonth} ${cronDow}`;
    const onDay = newScheduleType === 'simple' && (newFreq === 'weekly' || newFreq === 'monthly');
    const body = newScheduleType === 'cron'
      ? { name: newName.trim(), scheduleType: 'cron', cronExpression }
      : onDay
      ? { name: newName.trim(), scheduleType: 'cron', cronExpression: dayScheduleToCron(newFreq, newFreq === 'weekly' ? newDow : newDom, newTime || DEFAULT_DAY_TIME) }
      : { name: newName.trim(), scheduleType: 'simple', frequency: newFreq, timeOfDay: timeOfDayUtc };
    try {
      if (editingId) {
        const res = await apiFetch(`/api/crawl-schedules/${editingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (data.ok) { resetForm(); loadSchedules(); }
        else setCreateError(data.error || 'Failed to update schedule');
      } else {
        const res = await apiFetch('/api/crawl-schedules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, ...body }),
        });
        const data = await res.json();
        if (data.ok) { resetForm(); loadSchedules(); }
        else setCreateError(data.error || 'Failed to create schedule');
      }
    } catch (e) {
      setCreateError(e.message);
    }
    setCreating(false);
  }

  async function handleToggle(item) {
    setTogglingId(item.id);
    setActionError('');
    try {
      const res = await apiFetch(`/api/crawl-schedules/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      const data = await res.json();
      if (data.ok) loadSchedules();
      else setActionError(data.error || 'Failed to update schedule');
    } catch (e) {
      setActionError(e.message || 'Network error');
    }
    setTogglingId(null);
  }

  async function handleDelete(id) {
    if (!confirm('Delete this schedule?')) return;
    setDeletingId(id);
    try {
      await apiFetch(`/api/crawl-schedules/${id}`, { method: 'DELETE' });
      loadSchedules();
    } catch {}
    setDeletingId(null);
  }

  async function handleRunNow(item) {
    setRunningId(item.id);
    setActionError('');
    try {
      const res = await apiFetch(`/api/crawl-schedules/${item.id}/run-now`, { method: 'POST' });
      const data = await res.json();
      if (data.ok) {
        setCrawlId(data.crawl_id);
        navigate('crawl-results');
      } else {
        setActionError(data.error || 'Failed to start crawl');
      }
    } catch (e) {
      setActionError(e.message || 'Network error');
    }
    setRunningId(null);
  }

  async function handleStop(item) {
    setStoppingId(item.id);
    setActionError('');
    try {
      const res = await apiFetch(`/api/crawl-schedules/${item.id}/stop`, { method: 'POST' });
      const data = await res.json();
      if (data.ok) loadSchedules();
      else setActionError(data.error || 'Failed to stop run');
    } catch (e) {
      setActionError(e.message || 'Network error');
    }
    setStoppingId(null);
  }

  const filteredItems = items.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const haystack = `${item.name || ''} ${item.root_url}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const activeCount = items.filter((i) => i.enabled).length;
  const runningCount = items.filter((i) => i.status === 'running').length;
  const attentionCount = items.filter((i) => i.last_run_status === 'failed' || i.last_run_status === 'cancelled').length;

  const filterCounts = {
    all: items.length,
    active: items.filter((i) => i.status === 'active').length,
    paused: items.filter((i) => i.status === 'paused').length,
    running: runningCount,
  };

  return (
    <div className="min-h-full bg-ivory px-5 py-5">
      <div className="max-w-[1600px] mx-auto space-y-4 page-enter">

        <div>
          <PageHeader
            title="Crawl schedules"
            description="Check your sites for accessibility problems automatically, on a schedule you choose."
            actions={
              <button
                onClick={() => (showForm ? resetForm() : openCreateForm())}
                className="btn-primary flex items-center gap-2 shrink-0"
              >
                {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {showForm ? 'Cancel' : 'New schedule'}
              </button>
            }
          />

          {/* Search / filter + summary */}
          {!loading && available && items.length > 0 && (
            <div className="mt-3 flex items-center gap-x-3 gap-y-2 flex-wrap">
              <div className="flex-1 min-w-[200px] max-w-xs">
                <GlowInput icon={Search} type="text" placeholder="Search by name or URL…" aria-label="Search schedules" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Filter by status">
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f}
                    onClick={() => setStatusFilter(f)}
                    aria-pressed={statusFilter === f}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold capitalize border border-solid cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 ${
                      statusFilter === f ? 'bg-teal text-white border-teal' : 'bg-white border-gray-200 text-body hover:text-ink'
                    }`}
                  >
                    {f} · {filterCounts[f]}
                  </button>
                ))}
              </div>
              <p className="m-0 ml-auto text-xs text-body tabular-nums">
                <span className="font-semibold text-ink">{activeCount}</span> active
                {' · '}<span className="font-semibold text-ink">{runningCount}</span> running
                {' · '}<span className={`font-semibold ${attentionCount > 0 ? 'text-coral-700' : 'text-ink'}`}>{attentionCount}</span> needs attention
              </p>
            </div>
          )}
        </div>

        {/* Create / edit form */}
        {showForm && (
          <form onSubmit={handleSubmit} className="card p-4 space-y-4 !border-teal/30 page-enter">
            <div>
              <h2 className="font-heading font-semibold text-base text-ink m-0">
                {editingId ? 'Edit schedule' : 'New schedule'}
              </h2>
              <p className="text-xs text-body mt-0.5 mb-0">
                {editingId ? 'Change when this site is checked.' : 'Pick a site and how often it should be checked.'}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sched-url" className={LABEL}>Website to crawl</label>
                <input
                  id="sched-url"
                  type="url"
                  className={FIELD}
                  placeholder="https://example.com"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  disabled={!!editingId}
                  required
                />
              </div>
              <div>
                <label htmlFor="sched-name" className={LABEL}>
                  Name <span className="font-normal text-body">(optional)</span>
                </label>
                <input
                  id="sched-name"
                  type="text"
                  className={FIELD}
                  placeholder="e.g. Marketing site"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  maxLength={120}
                />
              </div>
            </div>

            <div>
              <span className={LABEL}>How often?</span>
              <div role="tablist" aria-label="Schedule type" className="inline-flex h-9 items-center rounded-lg border border-solid border-gray-300 bg-gray-100 p-0.5 gap-0.5 mb-3">
                {[['simple', 'Simple'], ['cron', 'Custom (cron)']].map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    role="tab"
                    aria-selected={newScheduleType === val}
                    onClick={() => setNewScheduleType(val)}
                    className={`h-8 px-3 rounded-md text-xs border-0 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 ${
                      newScheduleType === val ? 'bg-white text-teal font-semibold shadow-sm' : 'bg-transparent text-ink font-medium hover:bg-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {newScheduleType === 'simple' ? (
                <div className="flex gap-4 flex-wrap items-end">
                  <div role="group" aria-label="Frequency" className="inline-flex h-9 items-center rounded-lg border border-solid border-gray-300 bg-gray-100 p-0.5 gap-0.5">
                    {FREQ_OPTIONS.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setNewFreq(f)}
                        aria-pressed={newFreq === f}
                        className={`h-8 px-3 rounded-md text-xs border-0 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 ${
                          newFreq === f ? 'bg-teal text-white font-semibold shadow-sm' : 'bg-transparent text-ink font-medium hover:bg-white'
                        }`}
                      >
                        {FREQ_LABELS[f]}
                      </button>
                    ))}
                  </div>
                  {newFreq === 'weekly' && (
                    <div>
                      <label htmlFor="sched-dow" className={LABEL}>Day of week</label>
                      <select id="sched-dow" className={`${FIELD} w-36`} value={newDow} onChange={(e) => setNewDow(Number(e.target.value))}>
                        {DOW_NAMES.map((name, i) => <option key={name} value={i}>{name}</option>)}
                      </select>
                    </div>
                  )}
                  {newFreq === 'monthly' && (
                    <div>
                      <label htmlFor="sched-dom" className={LABEL}>Day of month</label>
                      <select id="sched-dom" className={`${FIELD} w-28`} value={newDom} onChange={(e) => setNewDom(Number(e.target.value))}>
                        {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                  )}
                  <div>
                    <label htmlFor="sched-time" className={LABEL}>
                      {newFreq === 'hourly' ? 'At minute' : 'Time of day'}{' '}
                      <span className="font-normal text-body">
                        {newFreq === 'weekly' || newFreq === 'monthly' ? `(local, default ${DEFAULT_DAY_TIME})` : '(local, optional)'}
                      </span>
                    </label>
                    <input id="sched-time" type="time" className={`${FIELD} w-32`} value={newTime} onChange={(e) => setNewTime(e.target.value)} />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex gap-3 flex-wrap items-end">
                    {[
                      ['Minute', cronMin, setCronMin],
                      ['Hour (UTC)', cronHour, setCronHour],
                      ['Day', cronDom, setCronDom],
                      ['Month', cronMonth, setCronMonth],
                      ['Weekday', cronDow, setCronDow],
                    ].map(([label, val, setVal]) => (
                      <div key={label} className="w-20">
                        <label htmlFor={`cron-${label}`} className={LABEL}>{label}</label>
                        <input
                          id={`cron-${label}`}
                          type="text"
                          className={`${FIELD} text-center font-mono`}
                          value={val}
                          onChange={(e) => setVal(e.target.value.trim() || '*')}
                        />
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-body mt-1.5 mb-0">Use * for &ldquo;every&rdquo; and */N for &ldquo;every N&rdquo;. Example: 0 9 * * 1 is Mondays at 09:00 UTC.</p>
                </>
              )}
            </div>

            <p className="m-0 flex items-center gap-2 text-sm text-ink" aria-live="polite">
              <Clock size={14} className="flex-shrink-0 text-teal" />
              {newScheduleType === 'cron'
                ? `${cronToEnglish(`${cronMin} ${cronHour} ${cronDom} ${cronMonth} ${cronDow}`)} (times are UTC)`
                : newFreq === 'weekly'
                ? `Weekly on ${DOW_NAMES[newDow]} at ${newTime || DEFAULT_DAY_TIME}`
                : newFreq === 'monthly'
                ? `Monthly on day ${newDom} at ${newTime || DEFAULT_DAY_TIME}`
                : describeSchedule({ schedule_type: 'simple', frequency: newFreq, time_of_day: newTime ? localTimeToUtc(newTime) : null })}
            </p>

            {createError && <p role="alert" className="text-sm text-coral-700 m-0">{createError}</p>}
            <div className="flex justify-end gap-2 border-0 border-t border-solid border-gray-100 pt-3">
              <button type="button" onClick={resetForm} className="btn-secondary text-sm py-2 px-4">Cancel</button>
              <button type="submit" disabled={creating} className="btn-primary flex items-center gap-2 text-sm py-2 px-4">
                {creating ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                {creating ? 'Saving…' : editingId ? 'Save changes' : 'Create schedule'}
              </button>
            </div>
          </form>
        )}

        {actionError && (
          <p role="alert" className="alert alert-danger m-0">{actionError}</p>
        )}

        {/* States */}
        {loading && (
          <div className="space-y-2" role="status" aria-label="Loading schedules">
            {[1, 2, 3].map((i) => <div key={i} className="h-[60px] bg-gray-100 rounded-xl animate-pulse" />)}
          </div>
        )}

        {error && (
          <p role="alert" className="alert alert-danger m-0">{error}</p>
        )}

        {!loading && !error && !available && (
          <p className="text-sm text-iris-800 bg-iris-50 px-3 py-2 rounded-lg border border-solid border-iris-200 m-0">
            Database not configured — schedules require MSSQL to persist.
          </p>
        )}

        {!loading && !error && available && items.length === 0 && !showForm && (
          <div className="card p-8 text-center">
            <h2 className="font-heading font-semibold text-base text-ink m-0">No schedules yet</h2>
            <p className="text-xs text-body mt-1 mb-4 max-w-sm mx-auto">
              Set up a schedule and we&apos;ll crawl your site for accessibility issues automatically, then alert you to changes.
            </p>
            <button onClick={openCreateForm} className="btn-primary">
              <Plus className="w-4 h-4" /> Create your first schedule
            </button>
          </div>
        )}

        {!loading && !error && items.length > 0 && filteredItems.length === 0 && (
          <p className="text-sm text-body text-center py-6 m-0">No schedules match your search or filter.</p>
        )}

        {/* Schedule rows */}
        {!loading && !error && filteredItems.length > 0 && (
          <ul className="space-y-2 list-none p-0 m-0 stagger">
            {filteredItems.map((item) => {
              const isExpanded = expandedId === item.id;
              const isRunning = item.status === 'running';
              const label = item.name || domainOf(item.root_url);
              const failed = item.last_run_status === 'failed' || item.last_run_status === 'cancelled';
              const dot = isRunning ? 'bg-brand-blue animate-pulse' : failed ? 'bg-coral' : item.enabled ? 'bg-sage' : 'bg-gray-300';
              const lastDot = isRunning ? 'bg-brand-blue' : failed ? 'bg-coral' : 'bg-sage';
              const lastLabel = item.last_run_status ? (RUN_STATUS_BADGE[item.last_run_status] || item.last_run_status) : null;
              const schedText = describeSchedule(item);
              const toggleExpand = () => setExpandedId(isExpanded ? null : item.id);
              return (
                <li key={item.id} className={`card transition-opacity ${item.enabled || menuId === item.id ? '' : 'opacity-90'} ${menuId === item.id ? 'relative z-20' : ''}`}>
                  <div
                    className="relative px-3 py-2.5 min-h-[60px] flex items-center gap-3 rounded-xl cursor-pointer hover:bg-teal/[0.04] transition-colors"
                    onClick={toggleExpand}
                  >
                    <ChevronDown size={16} aria-hidden="true" className={`flex-shrink-0 text-body transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${dot}`} aria-hidden="true" title={isRunning ? 'Running' : item.enabled ? 'Active' : 'Paused'} />
                      <div className="min-w-0">
                        <h2 className="m-0 text-sm">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-label={`${label}: ${isExpanded ? 'hide' : 'show'} recent runs`}
                            onClick={(e) => { e.stopPropagation(); toggleExpand(); }}
                            title={label}
                            className="block min-h-[24px] font-heading font-semibold text-ink text-sm text-left bg-transparent border-0 p-0 max-w-full truncate cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 rounded"
                          >
                            {label}
                          </button>
                        </h2>
                        <a
                          href={item.root_url}
                          target="_blank"
                          rel="noreferrer"
                          title={`${item.root_url} (opens in new tab)`}
                          onClick={(e) => e.stopPropagation()}
                          className="relative inline-flex items-center min-h-[24px] max-w-full text-xs text-body hover:text-teal hover:underline truncate align-top"
                        >
                          {item.root_url}
                        </a>
                        <p className="md:hidden m-0 text-xs text-ink">{schedText}</p>
                      </div>
                    </div>
                    <p className="hidden md:block w-44 m-0 text-xs text-ink truncate" title={schedText}>{schedText}</p>
                    <div className="hidden sm:block w-24 text-xs">
                      {item.enabled && item.next_run_at ? (
                        <span className="font-medium text-ink" title={`Next run: ${formatDate(item.next_run_at)}`}>in {timeUntil(item.next_run_at, nowTick)}</span>
                      ) : <span className="text-body">Paused</span>}
                    </div>
                    <div className="hidden sm:block w-24 text-xs">
                      {lastLabel ? (
                        <span className="inline-flex items-center gap-1.5 text-body" title={`Last run: ${formatDate(item.last_run_at)}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${lastDot}`} aria-hidden="true" />
                          {lastLabel}
                        </span>
                      ) : <span className="text-body" title="Not run yet">—</span>}
                    </div>
                    <div
                      className={`relative ${menuId === item.id ? 'z-30' : 'z-10'} flex items-center gap-3 ml-auto flex-shrink-0`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Switch
                        checked={!!item.enabled}
                        onChange={() => handleToggle(item)}
                        disabled={togglingId === item.id}
                        label={`${item.enabled ? 'Pause' : 'Resume'} ${label}`}
                      />
                      {isRunning ? (
                        <button
                          onClick={() => handleStop(item)}
                          disabled={stoppingId === item.id}
                          title="Stop the running crawl"
                          aria-label={`Stop the running crawl for ${label}`}
                          className={`${ICON_BTN} !w-7 !h-7 !bg-coral !text-white hover:!bg-coral-700`}
                        >
                          {stoppingId === item.id ? <RefreshCw size={15} className="animate-spin" /> : <Square size={13} />}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleRunNow(item)}
                          disabled={runningId === item.id}
                          title="Run now"
                          aria-label={`Run ${label} now`}
                          className={`${ICON_BTN} !w-7 !h-7 !bg-teal !text-white hover:!bg-teal-700`}
                        >
                          {runningId === item.id ? <RefreshCw size={15} className="animate-spin" /> : <Play size={13} />}
                        </button>
                      )}
                      <div className="relative" data-menu-root>
                        <button
                          type="button"
                          onClick={() => setMenuId(menuId === item.id ? null : item.id)}
                          title="More actions"
                          aria-label={`More actions for ${label}`}
                          aria-haspopup="menu"
                          aria-expanded={menuId === item.id}
                          className={`${ICON_BTN} !w-7 !h-7 hover:text-ink hover:bg-gray-100`}
                        >
                          <MoreHorizontal size={15} />
                        </button>
                        {menuId === item.id && (
                          <div role="menu" className="absolute right-0 top-full mt-1 z-30 w-36 rounded-lg border border-solid border-gray-200 bg-white py-1 shadow-lg reveal-down">
                            <button
                              type="button"
                              role="menuitem"
                              aria-label={`Edit ${label}`}
                              onClick={() => { setMenuId(null); openEditForm(item); }}
                              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-ink text-left border-0 bg-transparent cursor-pointer hover:bg-gray-50"
                            >
                              <Pencil size={13} /> Edit
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              aria-label={`Delete ${label}`}
                              onClick={() => { setMenuId(null); handleDelete(item.id); }}
                              disabled={deletingId === item.id}
                              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-coral-700 text-left border-0 bg-transparent cursor-pointer hover:bg-coral/10 disabled:opacity-40"
                            >
                              {deletingId === item.id ? <RefreshCw size={13} className="animate-spin" /> : <Trash2 size={13} />} Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  {isExpanded && <RunHistoryRow scheduleId={item.id} />}
                </li>
              );
            })}
          </ul>
        )}

        <details className="card p-4 text-sm">
          <summary className="cursor-pointer font-semibold text-ink">How scheduling works</summary>
          <ul className="mt-3 mb-0 space-y-1.5 text-body text-xs pl-4">
            <li>The scheduler checks every minute for due schedules and starts them at the time you set.</li>
            <li>If a crawl for the same site is already running, that trigger is skipped and the next run is rescheduled.</li>
            <li>&ldquo;Run now&rdquo; starts a crawl immediately without changing the next automatic run.</li>
          </ul>
        </details>

      </div>
    </div>
  );
}
