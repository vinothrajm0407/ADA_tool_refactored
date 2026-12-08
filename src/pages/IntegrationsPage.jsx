import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Plug, CheckCircle2, Circle, Trash2, Plus, X,
  RefreshCw, Send, Hash, Lock, ChevronDown, ChevronUp,
  Clock,
} from 'lucide-react';
import { apiFetch } from '../utils/api';
import PageHeader from '../components/ui/PageHeader';

// ── Shared dialog accessibility: focus first field on open, Escape to close, restore focus on close
function useDialogA11y(onClose) {
  const firstFieldRef = useRef(null);
  // Callers pass inline onClose; read it via a ref so a parent re-render
  // doesn't re-run this and yank focus back to the first field.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const previouslyFocused = document.activeElement;
    firstFieldRef.current?.focus();
    function handleKeyDown(e) {
      if (e.key === 'Escape') onCloseRef.current();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, []);
  return firstFieldRef;
}

// ── Slack SVG logo ────────────────────────────────────────────────────────────
function SlackLogo({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52z" fill="#E01E5A"/>
      <path d="M6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313z" fill="#E01E5A"/>
      <path d="M8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834z" fill="#36C5F0"/>
      <path d="M8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312z" fill="#36C5F0"/>
      <path d="M18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834z" fill="#2EB67D"/>
      <path d="M17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312z" fill="#2EB67D"/>
      <path d="M15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52z" fill="#ECB22E"/>
      <path d="M15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z" fill="#ECB22E"/>
    </svg>
  );
}

// ── Teams SVG logo ────────────────────────────────────────────────────────────
// onTile: white mark for use on the purple Teams tile.
function TeamsLogo({ size = 24, onTile = false }) {
  const main = onTile ? '#ffffff' : '#5059C9';
  const body = onTile ? '#d9dcfa' : '#7B83EB';
  const stroke = onTile ? '#5058C8' : 'white';
  return (
    <svg width={size} height={size} viewBox="2.25 3 18 18" fill="none" aria-hidden="true">
      <path d="M14.25 5.25a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0z" fill={main}/>
      <path d="M18 7.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z" fill={main}/>
      <path d="M15 10.5h3.75A.75.75 0 0 1 19.5 11.25v4.5a3 3 0 0 1-3 3h-.5a3 3 0 0 1-2.75-1.8A5.25 5.25 0 0 0 15 12v-1.5z" fill={main}/>
      <path d="M4.5 10.5h7.5a.75.75 0 0 1 .75.75V16.5a4.5 4.5 0 0 1-9 0v-5.25a.75.75 0 0 1 .75-.75z" fill={body}/>
      <path d="M8.25 10.5V20.25" stroke={stroke} strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M5.25 13.5h6" stroke={stroke} strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  );
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch { return iso; }
}

// Status dot; failures keep their error message visible underneath.
function DeliveryStatusBadge({ status, error }) {
  const ok = status === 'success';
  const label = ok ? 'Delivered' : 'Failed';
  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <span className="inline-flex items-center gap-1.5 text-xs text-body" title={ok || !error ? label : `${label}: ${error}`}>
        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${ok ? 'bg-sage' : 'bg-coral'}`} aria-hidden="true" />
        <span className="sr-only">{label}</span>
      </span>
      {!ok && error && <span className="text-[11px] text-coral-700 max-w-[220px] truncate" title={error}>{error}</span>}
    </span>
  );
}

function ConnectionPill({ connected }) {
  return connected ? (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sage bg-sage/10 px-2 py-0.5 rounded-full whitespace-nowrap">
      <CheckCircle2 size={11} aria-hidden="true" /> Connected
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-body bg-gray-100 px-2 py-0.5 rounded-full whitespace-nowrap">
      <Circle size={11} aria-hidden="true" /> Not connected
    </span>
  );
}

function ReportTypeLabel({ type }) {
  const map = {
    scan_summary:  'Scan Summary',
    crawl_summary: 'Crawl Summary',
    score_card:    'Score Card',
  };
  return <span>{map[type] || type}</span>;
}

// ── Add Slack Channel Modal ───────────────────────────────────────────────────
function AddSlackChannelModal({ integrationId, onClose, onAdded }) {
  const [available, setAvailable]   = useState([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState('');
  const [search, setSearch]         = useState('');
  const [selected, setSelected]     = useState(null);
  const [purpose, setPurpose]       = useState('general');
  const [saving, setSaving]         = useState(false);
  const [testing, setTesting]       = useState(false);
  const firstFieldRef = useDialogA11y(onClose);

  useEffect(() => {
    apiFetch(`/api/integrations/slack/${integrationId}/channels/available`)
      .then(r => r.json())
      .then(d => {
        if (d.ok) setAvailable(d.channels);
        else setError(d.error || 'Failed to load channels');
      })
      .catch(() => setError('Could not reach Slack API'))
      .finally(() => setLoading(false));
  }, [integrationId]);

  const filtered = available.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  async function handleAdd() {
    if (!selected) return;
    setSaving(true);
    setTesting(true);
    try {
      // Send test message first
      const testRes = await apiFetch(`/api/integrations/slack/${integrationId}/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel_id: selected.id }),
      });
      const testData = await testRes.json();
      setTesting(false);
      if (!testData.ok) {
        setError(testData.error || 'Test message failed — make sure the AccessZen bot is invited to this channel');
        setSaving(false);
        return;
      }
      // Save channel
      await apiFetch(`/api/integrations/${integrationId}/channels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel_id: selected.id,
          channel_name: `#${selected.name}`,
          purpose,
        }),
      });
      onAdded();
      onClose();
    } catch {
      setError('Failed to add channel');
    } finally {
      setSaving(false);
      setTesting(false);
    }
  }

  return (
    <div className="dialog-overlay">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div role="dialog"aria-modal="true"aria-labelledby="add-slack-channel-title"className="relative bg-white rounded-xl shadow-pop w-full max-w-md border border-solid border-gray-200/80">
        <div className="flex items-center justify-between px-4 py-3 border-0 border-b border-solid border-gray-100">
          <h3 id="add-slack-channel-title"className="font-heading font-semibold text-base text-ink m-0">Add Slack Channel</h3>
          <button onClick={onClose} aria-label="Close dialog" className="p-1 rounded-lg border-0 bg-transparent cursor-pointer text-gray-500 hover:text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40">
            <X size={16} />
          </button>
        </div>
        <div className="p-4 space-y-4">
          {error && (
            <p className="text-sm text-coral-700 bg-coral/10 rounded-xl px-4 py-3 border border-coral/20">{error}</p>
          )}
          <div>
            <label htmlFor="slack-channel-search"className="block text-sm font-medium text-ink mb-1.5">Search channels</label>
            <input
              ref={firstFieldRef}
              id="slack-channel-search"
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search…"
              className="input-base"
            />
          </div>
          <div className="border border-gray-100 rounded-xl overflow-hidden max-h-52 overflow-y-auto">
            {loading && (
              <div className="p-4 text-center text-sm text-body animate-pulse">Loading channels…</div>
            )}
            {!loading && filtered.length === 0 && (
              <div className="p-4 text-center text-sm text-body">No channels found</div>
            )}
            {!loading && filtered.map(c => (
              <button
                key={c.id}
                onClick={() => setSelected(c)}
                aria-pressed={selected?.id === c.id}
                className={`w-full flex items-center gap-2 px-4 py-2 text-sm text-left border-0 cursor-pointer transition-colors ${
                  selected?.id === c.id
                    ? 'bg-teal text-white'
                    :'bg-white text-ink hover:bg-gray-50'
                }`}
              >
                {c.is_private ? <Lock size={13} className="flex-shrink-0 opacity-60" /> : <Hash size={13} className="flex-shrink-0 opacity-60" />}
                {c.name}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="slack-channel-purpose"className="block text-sm font-medium text-ink mb-1.5">Purpose</label>
            <select
              id="slack-channel-purpose"
              value={purpose}
              onChange={e => setPurpose(e.target.value)}
              className="select-base"
            >
              <option value="general">General Reports</option>
              <option value="alerts">Regression Alerts</option>
            </select>
          </div>
          <p className="text-xs text-body">
            A test message will be sent to confirm the bot has access. Make sure you've invited the AccessZen bot to this channel first.
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-0 border-t border-solid border-gray-100">
          <button onClick={onClose} className="btn-secondary text-sm">Cancel</button>
          <button
            onClick={handleAdd}
            disabled={!selected || saving}
            className="btn-primary text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {testing ? <><RefreshCw size={13} className="animate-spin" /> Testing…</> :
             saving  ? <><RefreshCw size={13} className="animate-spin" /> Adding…</> :
                       <><Plus size={13} /> Add Channel</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Connect Teams Modal ───────────────────────────────────────────────────────
function ConnectTeamsModal({ onClose, onConnected }) {
  const [webhookUrl, setWebhookUrl]         = useState('');
  const [channelName, setChannelName]       = useState('');
  const [workspaceName, setWorkspaceName]   = useState('');
  const [loading, setLoading]               = useState(false);
  const [error, setError]                   = useState('');
  const firstFieldRef = useDialogA11y(onClose);

  async function handleConnect() {
    setError('');
    if (!webhookUrl.trim() || !channelName.trim()) {
      setError('Webhook URL and channel name are required');
      return;
    }
    setLoading(true);
    try {
      const res  = await apiFetch('/api/integrations/teams/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhook_url:    webhookUrl.trim(),
          channel_name:   channelName.trim(),
          workspace_name: workspaceName.trim() || 'Microsoft Teams',
        }),
      });
      const data = await res.json();
      if (!data.ok) { setError(data.error || 'Connection failed'); return; }
      onConnected();
      onClose();
    } catch {
      setError('Could not reach the webhook URL');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="dialog-overlay">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div role="dialog"aria-modal="true"aria-labelledby="connect-teams-title"className="relative bg-white rounded-xl shadow-pop w-full max-w-md border border-solid border-gray-200/80">
        <div className="flex items-center justify-between px-4 py-3 border-0 border-b border-solid border-gray-100">
          <div className="flex items-center gap-2.5">
            <TeamsLogo size={20} />
            <h3 id="connect-teams-title"className="font-heading font-semibold text-base text-ink m-0">Connect Microsoft Teams</h3>
          </div>
          <button onClick={onClose} aria-label="Close dialog" className="p-1 rounded-lg border-0 bg-transparent cursor-pointer text-gray-500 hover:text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40">
            <X size={16} />
          </button>
        </div>
        <div className="p-4 space-y-4">
          {error && (
            <p className="text-sm text-coral-700 bg-coral/10 rounded-xl px-4 py-3 border border-coral/20">{error}</p>
          )}
          <div className="bg-iris-50 border border-solid border-iris-200 rounded-xl px-4 py-3 text-xs text-iris-800 space-y-1">
            <p className="font-semibold m-0">How to get a webhook URL:</p>
            <ol className="list-decimal list-inside space-y-0.5">
              <li>Go to the Teams channel you want to connect</li>
              <li>Click ··· → Connectors → Incoming Webhook</li>
              <li>Name it "AccessZen" and click Create</li>
              <li>Copy the webhook URL and paste it below</li>
            </ol>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="teams-webhook-url"className="block text-sm font-medium text-ink">Webhook URL</label>
            <input
              ref={firstFieldRef}
              id="teams-webhook-url"
              type="url"
              value={webhookUrl}
              onChange={e => setWebhookUrl(e.target.value)}
              placeholder="https://XXX.webhook.office.com/webhookb2/..."
              className="input-base"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="teams-channel-name"className="block text-sm font-medium text-ink">Channel name</label>
              <input
                id="teams-channel-name"
                type="text"
                value={channelName}
                onChange={e => setChannelName(e.target.value)}
                placeholder="#accessibility"
                className="input-base"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="teams-workspace-label"className="block text-sm font-medium text-ink">Workspace label</label>
              <input
                id="teams-workspace-label"
                type="text"
                value={workspaceName}
                onChange={e => setWorkspaceName(e.target.value)}
                placeholder="My Team"
                className="input-base"
              />
            </div>
          </div>
          <p className="text-xs text-body">
            A test message will be sent to confirm the connection.
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-0 border-t border-solid border-gray-100">
          <button onClick={onClose} className="btn-secondary text-sm">Cancel</button>
          <button
            onClick={handleConnect}
            disabled={loading}
            className="btn-primary text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {loading
              ? <><RefreshCw size={13} className="animate-spin" /> Connecting…</>
              : <><CheckCircle2 size={13} /> Connect & Test</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Connected workspace panel ─────────────────────────────────────────────────
function WorkspacePanel({ integration, onDisconnect, onChannelAdded }) {
  const [channels, setChannels]       = useState([]);
  const [chLoading, setChLoading]     = useState(true);
  const [showAddChannel, setShowAdd]  = useState(false);
  const [removing, setRemoving]       = useState(null);
  const [expanded, setExpanded]       = useState(false);

  const loadChannels = useCallback(() => {
    setChLoading(true);
    apiFetch(`/api/integrations/${integration.id}/channels`)
      .then(r => r.json())
      .then(d => { if (d.ok) setChannels(d.channels || []); })
      .catch(() => {})
      .finally(() => setChLoading(false));
  }, [integration.id]);

  useEffect(() => { loadChannels(); }, [loadChannels]);

  async function handleRemoveChannel(channelId) {
    setRemoving(channelId);
    try {
      await apiFetch(`/api/integrations/${integration.id}/channels/${channelId}`, { method: 'DELETE' });
      loadChannels();
    } catch {} finally { setRemoving(null); }
  }

  const isSlack = integration.platform === 'slack';
  const toggle = () => setExpanded(v => !v);

  return (
    <div>
      {/* Row: click (or Enter/Space) to show the channels */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label={expanded ? `Collapse ${integration.workspace_name} channels` : `Expand ${integration.workspace_name} channels`}
        onClick={toggle}
        onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(); } }}
        className="grid grid-cols-[minmax(0,1fr)_auto_32px_32px] sm:grid-cols-[minmax(0,1fr)_96px_110px_32px_32px] items-center gap-2 px-3 py-2 cursor-pointer hover:bg-gray-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal/40"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0 ${isSlack ? 'bg-[#4A154B]' : 'bg-[#5058C8]'}`}>
            {isSlack ? <SlackLogo size={18} /> : <TeamsLogo size={20} onTile />}
          </div>
          <span className="font-semibold text-sm text-ink truncate">{integration.workspace_name}</span>
        </div>
        <span className="text-xs text-body whitespace-nowrap">
          {integration.channel_count} channel{integration.channel_count !== 1 ? 's' : ''}
        </span>
        <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-sage whitespace-nowrap">
          <CheckCircle2 size={12} aria-hidden="true" /> Connected
        </span>
        <span className="flex items-center justify-center text-gray-500" aria-hidden="true">
          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </span>
        <button
          onClick={e => { e.stopPropagation(); onDisconnect(integration.id); }}
          title="Disconnect"
          aria-label={`Disconnect ${integration.workspace_name}`}
          className="p-1.5 rounded-lg border-0 bg-transparent cursor-pointer text-gray-500 hover:text-coral-700 hover:bg-coral/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-coral/40"
        >
          <Trash2 size={14} />
        </button>
      </div>

      {expanded && (
        <div className="border-0 border-t border-solid border-gray-100 px-3 py-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-body m-0">Channels</p>
            {isSlack && (
              <button
                onClick={() => setShowAdd(true)}
                className="flex items-center gap-1 text-xs font-semibold text-teal hover:underline bg-transparent border-0 cursor-pointer"
              >
                <Plus size={12} /> Add channel
              </button>
            )}
          </div>

          {chLoading && (
            <div className="flex gap-2">
              {[1,2].map(i => <div key={i} className="h-6 w-28 bg-gray-100 rounded-full animate-pulse"/>)}
            </div>
          )}

          {!chLoading && channels.length === 0 && (
            <p className="text-xs text-body m-0">
              {isSlack
                ? 'No channels yet. Use "Add channel" to choose a destination.'
                : 'No channels configured.'}
            </p>
          )}

          {!chLoading && channels.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {channels.map(ch => (
                <span key={ch.channel_id} className="inline-flex items-center gap-1.5 bg-gray-50 border border-solid border-gray-100 rounded-full pl-2.5 pr-1 py-0.5 text-xs text-ink">
                  <Hash size={11} className="text-body flex-shrink-0" aria-hidden="true" />
                  <span className="font-medium">{ch.channel_name}</span>
                  {ch.purpose && <span className="text-[11px] uppercase tracking-wide text-body">{ch.purpose}</span>}
                  <button
                    onClick={() => handleRemoveChannel(ch.channel_id)}
                    disabled={removing === ch.channel_id}
                    className="p-0.5 rounded-full border-0 bg-transparent cursor-pointer text-gray-500 hover:text-coral-700 transition-colors disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-coral/40"
                    title="Remove channel"
                    aria-label={`Remove channel ${ch.channel_name}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {showAddChannel && isSlack && (
        <AddSlackChannelModal
          integrationId={integration.id}
          onClose={() => setShowAdd(false)}
          onAdded={() => { loadChannels(); onChannelAdded(); }}
        />
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function IntegrationsPage() {
  const [integrations, setIntegrations]   = useState([]);
  const [deliveries, setDeliveries]       = useState([]);
  const [loading, setLoading]             = useState(true);
  const [showTeamsModal, setShowTeams]    = useState(false);
  const [connectingSlack, setConnSlack]   = useState(false);
  const [slackError, setSlackError]       = useState('');
  const [disconnecting, setDisconnecting] = useState(null);
  const [toast, setToast]                 = useState('');

  const slackIntegrations = integrations.filter(i => i.platform === 'slack');
  const teamsIntegrations = integrations.filter(i => i.platform === 'teams');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [intRes, delRes] = await Promise.all([
        apiFetch('/api/integrations').then(r => r.json()),
        apiFetch('/api/integrations/deliveries?limit=15').then(r => r.json()),
      ]);
      if (intRes.ok)  setIntegrations(intRes.integrations || []);
      if (delRes.ok)  setDeliveries(delRes.deliveries || []);
    } catch {} finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Listen for OAuth popup result
  useEffect(() => {
    function onMessage(event) {
      if (event.data?.type === 'ada_slack_connected') {
        setConnSlack(false);
        showToast(`Connected to ${event.data.workspaceName}`);
        load();
      }
      if (event.data?.type === 'ada_oauth_error') {
        setConnSlack(false);
        setSlackError(event.data.error || 'Slack authorization failed');
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [load]);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  }

  async function handleConnectSlack() {
    setSlackError('');
    setConnSlack(true);
    try {
      const res  = await apiFetch('/api/integrations/slack/start');
      const data = await res.json();
      if (!data.ok) {
        setSlackError(data.error || 'Could not start Slack authorization');
        setConnSlack(false);
        return;
      }
      const popup = window.open(
        data.auth_url,
        'slack_oauth',
        'width=600,height=700,left=200,top=100,menubar=no,toolbar=no,location=no'
      );
      if (!popup) {
        setSlackError('Popup blocked — please allow popups for this site and try again.');
        setConnSlack(false);
      }
    } catch {
      setSlackError('Failed to start Slack connection');
      setConnSlack(false);
    }
  }

  async function handleDisconnect(integrationId) {
    setDisconnecting(integrationId);
    try {
      await apiFetch(`/api/integrations/${integrationId}`, { method: 'DELETE' });
      showToast('Integration disconnected');
      load();
    } catch {} finally { setDisconnecting(null); }
  }

  const [showAllDeliveries, setShowAllDeliveries] = useState(false);
  const shownDeliveries = showAllDeliveries ? deliveries : deliveries.slice(0, 4);

  return (
    <div className="min-h-full bg-ivory px-5 py-5">
      <div className="max-w-[1600px] mx-auto space-y-3 page-enter">

        <PageHeader title="Channels & apps" description="Send scan results and alerts to the tools your team already uses." className="mb-2" />

        {/* Toast */}
        {toast && (
          <div role="status" className="fixed bottom-6 right-6 z-50 bg-ink text-white text-sm font-semibold px-5 py-3 rounded-xl flex items-center gap-2 animate-fade-in shadow-pop">
            <CheckCircle2 size={16} className="text-sage" /> {toast}
          </div>
        )}

        {/* Connector cards */}
        <div className="grid md:grid-cols-2 gap-3 [&>*]:min-w-0">

          {/* Slack card */}
          <div className="card p-4 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#4A154B] flex items-center justify-center flex-shrink-0">
                <SlackLogo size={26} />
              </div>
              <div className="min-w-0 flex-1" title="Authenticate with Slack to let AccessZen post scan summaries, crawl reports, and regression alerts to your team's channels.">
                <h2 className="font-heading font-semibold text-base text-ink m-0">Slack</h2>
                <p className="text-xs text-body m-0 truncate">Post scan summaries and alerts to any Slack channel</p>
              </div>
              <ConnectionPill connected={slackIntegrations.length > 0} />
            </div>
            {slackError && (
              <p role="alert" className="text-xs text-coral-700 bg-coral/10 rounded-lg px-3 py-1.5 border border-solid border-coral/20 m-0">{slackError}</p>
            )}
            <button
              onClick={handleConnectSlack}
              disabled={connectingSlack}
              className="btn-primary text-sm w-full mt-auto flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {connectingSlack
                ? <><RefreshCw size={14} className="animate-spin" /> Connecting…</>
                : <><Plug size={14} /> Connect Slack workspace</>}
            </button>
          </div>

          {/* Teams card */}
          <div className="card p-4 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#5058C8] flex items-center justify-center flex-shrink-0">
                <TeamsLogo size={28} onTile />
              </div>
              <div className="min-w-0 flex-1" title="Use a Teams Incoming Webhook connector to receive accessibility reports in any Teams channel. No admin consent needed.">
                <h2 className="font-heading font-semibold text-base text-ink m-0">Microsoft Teams</h2>
                <p className="text-xs text-body m-0 truncate">Send reports to a Teams channel via incoming webhook</p>
              </div>
              <ConnectionPill connected={teamsIntegrations.length > 0} />
            </div>
            <button
              onClick={() => setShowTeams(true)}
              className="btn-secondary text-sm w-full mt-auto flex items-center justify-center gap-2"
            >
              <Plus size={14} /> Add Teams channel
            </button>
          </div>
        </div>

        {loading && (
          <div className="space-y-2">
            {[1,2].map(i => <div key={i} className="h-12 bg-gray-200 rounded-xl animate-pulse"/>)}
          </div>
        )}

        {!loading && (integrations.length > 0 || deliveries.length > 0) && (
          <div className="grid xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-3 items-start [&>*]:min-w-0">
            {integrations.length > 0 && (
              <section>
                <h2 className="font-heading font-semibold text-base text-ink mt-0 mb-2">Connected workspaces</h2>
                <div className="bg-white rounded-xl border border-solid border-gray-200/80 shadow-soft divide-y divide-gray-100 overflow-hidden">
                  {integrations.map(integration => (
                    <WorkspacePanel
                      key={integration.id}
                      integration={integration}
                      onDisconnect={id => {
                        if (window.confirm('Disconnect this integration? Configured channels will be removed.')) {
                          handleDisconnect(id);
                        }
                      }}
                      onChannelAdded={load}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Delivery log */}
            {deliveries.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="font-heading font-semibold text-base text-ink m-0">Recent deliveries</h2>
                  {deliveries.length > 4 && (
                    <button onClick={() => setShowAllDeliveries(v => !v)} className="text-xs font-semibold text-teal hover:underline bg-transparent border-0 cursor-pointer">
                      {showAllDeliveries ? 'Show fewer' : `Show all (${deliveries.length})`}
                    </button>
                  )}
                </div>
                <div className="bg-white rounded-xl border border-solid border-gray-200/80 shadow-soft overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="table-base">
                      <thead>
                        <tr>
                          <th scope="col" className="whitespace-nowrap">Report</th>
                          <th scope="col" className="whitespace-nowrap">Channel</th>
                          <th scope="col" className="whitespace-nowrap">Time</th>
                          <th scope="col" className="whitespace-nowrap text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shownDeliveries.map(d => (
                          <tr key={d.id}>
                            <td className="font-medium whitespace-nowrap">
                              <ReportTypeLabel type={d.report_type} />
                            </td>
                            <td className="text-body">
                              <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={d.workspace_name}>
                                {d.platform === 'slack' ? <SlackLogo size={16} /> : <TeamsLogo size={18} />}
                                {d.channel_name || '—'}
                                <span className="sr-only">({d.platform === 'slack' ? 'Slack' : 'Teams'}: {d.workspace_name})</span>
                              </span>
                            </td>
                            <td className="text-body text-xs">
                              <span className="flex items-center gap-1 whitespace-nowrap"><Clock size={11} aria-hidden="true" />{formatDate(d.sent_at)}</span>
                            </td>
                            <td className="text-right">
                              <DeliveryStatusBadge status={d.status} error={d.error_message} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}
          </div>
        )}

        {/* Empty state */}
        {!loading && integrations.length === 0 && (
          <div className="card p-8 text-center">
            <div className="w-10 h-10 rounded-xl bg-teal/10 flex items-center justify-center mx-auto mb-3">
              <Send className="w-5 h-5 text-teal" aria-hidden="true" />
            </div>
            <h2 className="font-heading font-semibold text-base text-ink m-0">No integrations connected yet</h2>
            <p className="text-xs text-body mt-1 mb-0 max-w-xs mx-auto">
              Connect Slack or Microsoft Teams to start sending accessibility reports directly to your team&apos;s channels.
            </p>
          </div>
        )}

        {/* Setup help */}
        <details className="group text-xs text-body">
          <summary className="cursor-pointer select-none font-semibold text-ink list-none inline-flex items-center gap-1 hover:text-teal">
            <ChevronDown size={13} className="group-open:rotate-180 transition-transform duration-200" aria-hidden="true" /> Setup help
          </summary>
          <div className="mt-2 bg-gray-50 rounded-xl px-4 py-3 space-y-1.5">
            <p className="font-semibold text-ink m-0">Slack setup note</p>
            <p className="m-0">
              Slack needs a Slack app with these permissions: <code className="font-mono text-[11px]">chat:write</code>, <code className="font-mono text-[11px]">channels:read</code>, <code className="font-mono text-[11px]">groups:read</code>, and <code className="font-mono text-[11px]">files:write</code> scopes.
              To turn the connection on, ask your administrator to set <code className="font-mono text-[11px]">SLACK_CLIENT_ID</code> and <code className="font-mono text-[11px]">SLACK_CLIENT_SECRET</code> on the server.
            </p>
          </div>
        </details>

      </div>

      {showTeamsModal && (
        <ConnectTeamsModal
          onClose={() => setShowTeams(false)}
          onConnected={() => { showToast('Teams channel connected'); load(); }}
        />
      )}
    </div>
  );
}
