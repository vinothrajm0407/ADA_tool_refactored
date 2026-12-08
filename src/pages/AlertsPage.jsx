import { apiFetch } from '../utils/api';
import { useState, useEffect, useMemo } from 'react';
import { BellRing, CheckCheck, TrendingDown, AlertTriangle, ShieldAlert, BarChart2, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import PageHeader from '../components/ui/PageHeader';

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch { return iso; }
}

// "25m ago" / "3d ago", falling back to a short date after a week.
function timeAgo(iso) {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return iso;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days}d ago` : new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function isToday(iso) {
  if (!iso) return false;
  const d = new Date(iso);
  const now = new Date();
  return d.toDateString() === now.toDateString();
}

const ALERT_META = {
  score_decrease:       { label: 'Score Decrease',       icon: TrendingDown,  color: 'text-coral-700', bg: 'bg-coral/10'  },
  violation_increase:   { label: 'Violation Increase',   icon: BarChart2,     color: 'text-amber',     bg: 'bg-amber/10'  },
  critical_introduced:  { label: 'Critical Introduced',  icon: ShieldAlert,   color: 'text-coral-700', bg: 'bg-coral/10'  },
  regression_detected:  { label: 'Regression Detected',  icon: AlertTriangle, color: 'text-amber',     bg: 'bg-amber/10'  },
};

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'critical', label: 'Critical' },
];

const SEVERITY_DOT = {
  critical: 'bg-coral',
  serious:  'bg-amber',
  moderate: 'bg-blue-400',
  info:     'bg-teal',
};

// One line summary of what changed, e.g. "Score 92 → 81, dropped 11 pts".
function summarize(d) {
  const parts = [];
  if (d.previous_score != null && d.current_score != null) {
    parts.push(`Score ${d.previous_score} → ${d.current_score}${d.drop != null ? `, dropped ${d.drop} pts` : ''}`);
  } else if (d.drop != null) parts.push(`Dropped ${d.drop} pts`);
  if (d.previous_violations != null && d.current_violations != null) parts.push(`Violations ${d.previous_violations} → ${d.current_violations}`);
  if (d.new_critical != null) parts.push(`${d.new_critical} new critical issue${d.new_critical === 1 ? '' : 's'}`);
  if (d.regressed_page_count != null) parts.push(`${d.regressed_page_count} page${d.regressed_page_count === 1 ? '' : 's'} regressed`);
  return parts.join(' · ');
}

const ROW_BTN = 'flex items-center gap-1 text-xs font-semibold transition-colors bg-transparent border-0 px-1.5 min-h-[28px] rounded cursor-pointer hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40';

function AlertCard({ alert, onAcknowledge, onViewResults, acknowledging }) {
  const meta = ALERT_META[alert.alert_type] || { label: alert.alert_type, icon: AlertTriangle, color: 'text-body', bg: 'bg-gray-100' };
  const Icon = meta.icon;
  const isActive = alert.status === 'active';
  const dotColor = SEVERITY_DOT[alert.severity] || 'bg-gray-400';
  const severity = alert.severity ? alert.severity.charAt(0).toUpperCase() + alert.severity.slice(1) : '';
  const summary = summarize(alert.details || {});

  return (
    <div className={`rounded-xl border border-solid transition-opacity ${isActive ? 'bg-white border-gray-200 shadow-soft' : 'bg-gray-50 border-gray-100 opacity-90'}`}>
      <div className="px-3 py-2.5 min-h-[52px] flex items-center gap-3 flex-wrap sm:flex-nowrap">
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${meta.bg}`}>
          <Icon size={14} className={meta.color} aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="m-0 flex items-center gap-1.5 min-w-0 text-sm">
            {isActive && <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotColor}`} aria-hidden="true" title={`Unread, ${severity}`} />}
            <span className="font-semibold text-ink flex-shrink-0">{meta.label}</span>
            <span className="sr-only">{severity ? `, ${severity}` : ''}{isActive ? ', unread' : ', read'}</span>
            <span className="text-xs text-body truncate" title={alert.root_url}>{alert.root_url || '—'}</span>
          </p>
          {summary && <p className="m-0 mt-0.5 text-xs text-body truncate" title={summary}>{summary}</p>}
        </div>
        <div className="flex items-center gap-x-3 gap-y-1 flex-shrink-0 flex-wrap justify-end">
          <span className="text-xs text-body tabular-nums" title={formatDate(alert.created_at)}>{timeAgo(alert.created_at)}</span>
          {alert.crawl_id && (
            <button type="button" onClick={() => onViewResults(alert.crawl_id)} className={`${ROW_BTN} text-teal hover:text-teal-700`}>
              View results <ArrowRight size={12} aria-hidden="true" />
            </button>
          )}
          {isActive && (
            <button
              type="button"
              onClick={() => onAcknowledge(alert.id)}
              disabled={acknowledging === alert.id}
              className={`${ROW_BTN} text-body hover:text-teal disabled:opacity-40`}
            >
              <CheckCheck size={13} aria-hidden="true" />
              {acknowledging === alert.id ? 'Marking…' : 'Mark as read'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function AlertGroup({ title, items, onAcknowledge, onViewResults, acknowledging }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h2 className="m-0 text-[11px] font-semibold uppercase tracking-wider text-body">{title}</h2>
      <div className="space-y-1.5 stagger">
        {items.map((alert) => (
          <AlertCard
            key={alert.id}
            alert={alert}
            onAcknowledge={onAcknowledge}
            onViewResults={onViewResults}
            acknowledging={acknowledging}
          />
        ))}
      </div>
    </div>
  );
}

export default function AlertsPage() {
  const { navigate, setCrawlId } = useApp();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [available, setAvailable] = useState(true);
  const [filter, setFilter] = useState('all');
  const [unreadCount, setUnreadCount] = useState(0);
  const [acknowledging, setAcknowledging] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [integrations, setIntegrations] = useState([]);
  const [integrationsLoading, setIntegrationsLoading] = useState(true);

  useEffect(() => { loadAlerts(filter); }, [filter]);

  useEffect(() => {
    apiFetch('/api/integrations')
      .then((r) => r.json())
      .then((d) => { if (d.ok) setIntegrations(d.integrations || []); })
      .catch(() => {})
      .finally(() => setIntegrationsLoading(false));
  }, []);

  async function loadAlerts(tab) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (tab === 'unread') params.set('status', 'active');
      const res = await apiFetch(`/api/alerts?${params}`);
      const data = await res.json();
      if (data.ok) {
        setItems(data.items || []);
        setUnreadCount(data.unread_count ?? 0);
        setAvailable(data.available !== false);
      } else {
        setError(data.error || 'Failed to load notifications');
      }
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  }

  async function handleAcknowledge(id) {
    setAcknowledging(id);
    try {
      await apiFetch(`/api/alerts/${id}/acknowledge`, { method: 'PATCH' });
      loadAlerts(filter);
    } catch {}
    setAcknowledging(null);
  }

  async function handleMarkAllRead() {
    const activeIds = items.filter((a) => a.status === 'active').map((a) => a.id);
    if (activeIds.length === 0) return;
    setMarkingAll(true);
    try {
      await Promise.all(activeIds.map((id) => apiFetch(`/api/alerts/${id}/acknowledge`, { method: 'PATCH' })));
      loadAlerts(filter);
    } catch {}
    setMarkingAll(false);
  }

  function handleViewResults(crawlId) {
    setCrawlId(crawlId);
    navigate('crawl-results');
  }

  const displayedItems = useMemo(() => {
    let list = [...items];
    if (filter === 'critical') list = list.filter((a) => a.severity === 'critical');
    return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [items, filter]);

  const todayItems = displayedItems.filter((a) => isToday(a.created_at));
  const earlierItems = displayedItems.filter((a) => !isToday(a.created_at));
  const hasUnreadInView = items.some((a) => a.status === 'active');

  return (
    <div className="min-h-full bg-ivory px-5 py-5">
      <div className="max-w-[1600px] mx-auto space-y-4 page-enter">

        <div>
          <PageHeader title="Notifications" description="Stay informed about accessibility changes that need attention." />

            <div className="mt-3 flex items-center justify-between gap-3 flex-wrap">
              <div role="tablist"aria-label="Notification filter"className="flex gap-1 bg-gray-100 p-1 rounded-xl">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === t.id}
                    onClick={() => setFilter(t.id)}
                    className={filter === t.id ? 'tab-active' : 'tab'}
                  >
                    {t.label}
                    {t.id === 'unread' && unreadCount > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-coral text-white text-[11px] font-bold">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={markingAll || !hasUnreadInView}
                className="btn-secondary text-xs py-2"
              >
                <CheckCheck size={14} aria-hidden="true" />
                {markingAll ? 'Marking…' : 'Mark all as read'}
              </button>
            </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-4 items-start">
          <div className="flex-1 min-w-0 w-full space-y-4">

            {!available && !loading && (
              <div className="alert-info">
                Notifications require the database to be configured.
              </div>
            )}

            {loading && (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => <div key={i} className="skeleton h-[52px] rounded-xl" />)}
              </div>
            )}

            {error && <p role="alert" className="alert-danger m-0">{error}</p>}

            {!loading && !error && displayedItems.length === 0 && available && (
              <div className="empty-state">
                <div className="w-16 h-16 rounded-2xl bg-sage/10 flex items-center justify-center mb-4">
                  <BellRing className="w-8 h-8 text-sage" />
                </div>
                <p className="font-heading font-bold text-xl text-ink mb-1">
                  {filter === 'unread' ? 'No unread notifications' : filter === 'critical' ? 'No critical notifications' : 'No notifications yet'}
                </p>
                <p className="text-sm max-w-xs leading-relaxed">
                  Notifications are generated automatically after a crawl detects a significant accessibility regression.
                </p>
              </div>
            )}

            {!loading && !error && displayedItems.length > 0 && (
              <div className="space-y-4">
                <AlertGroup title="Today" items={todayItems} onAcknowledge={handleAcknowledge} onViewResults={handleViewResults} acknowledging={acknowledging} />
                <AlertGroup title="Earlier" items={earlierItems} onAcknowledge={handleAcknowledge} onViewResults={handleViewResults} acknowledging={acknowledging} />
              </div>
            )}

            <div className="text-xs text-body bg-gray-50 rounded-xl p-4 space-y-1">
              <p className="m-0 font-semibold text-ink">When are notifications created?</p>
              <p className="m-0">We notify you when a site&apos;s score drops by 5 points or more, its total issues rise by 10 or more, a new critical issue appears, or pages get worse than their last crawl.</p>
              <p className="m-0">Your administrator can change these limits in the server settings (<code className="font-mono text-[11px]">ALERT_SCORE_DROP_THRESHOLD</code>, <code className="font-mono text-[11px]">ALERT_VIOLATION_INCREASE_THRESHOLD</code>).</p>
            </div>
          </div>

          <aside className="w-full lg:w-72 flex-shrink-0">
            <div className="card p-5">
              <h2 className="font-heading font-semibold text-sm text-ink mt-0 mb-1">Connected channels</h2>
              <p className="text-xs text-body mt-0 mb-4">
                Accessibility reports are delivered to these workspaces after each crawl.
              </p>
              {integrationsLoading ? (
                <div className="space-y-2 mb-3">
                  <div className="skeleton h-9" />
                  <div className="skeleton h-9" />
                </div>
              ) : integrations.length === 0 ? (
                <p className="text-xs text-body mt-0 mb-4">No channels connected yet.</p>
              ) : (
                <ul className="space-y-2 mb-4 mt-0 list-none p-0">
                  {integrations.map((integ) => (
                    <li key={integ.id} className="flex items-center justify-between gap-2 text-xs bg-gray-50 rounded-lg px-3 py-2">
                      <span className="text-ink font-medium capitalize truncate">{integ.workspace_name || integ.platform}</span>
                      <span className="text-body flex-shrink-0">
                        {integ.channel_count} channel{integ.channel_count !== 1 ? 's' : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" onClick={() => navigate('integrations')} className="btn-secondary w-full justify-center text-xs py-2">
                Manage channels
              </button>
            </div>
          </aside>
        </div>

      </div>
    </div>
  );
}
