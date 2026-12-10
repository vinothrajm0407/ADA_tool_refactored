import { useState, useEffect, useRef } from 'react';
import { X, Send, RefreshCw, CheckCircle2, Hash } from 'lucide-react';
import { apiFetch } from '../../utils/api';

const REPORT_TYPES = [
  { id: 'scan_summary',  label: 'Scan Summary',  desc: 'Score, violations, and pass rate.' },
  { id: 'crawl_summary', label: 'Crawl Summary', desc: 'Pages scanned, avg score, total violations.' },
  { id: 'score_card',    label: 'Score Card',    desc: 'Accessibility score and pass rate only.' },
];

function SlackIcon({ size = 16 }) {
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

function TeamsIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M14.25 5.25a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0z" fill="#5059C9"/>
      <path d="M18 7.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z" fill="#5059C9"/>
      <path d="M15 10.5h3.75A.75.75 0 0 1 19.5 11.25v4.5a3 3 0 0 1-3 3h-.5a3 3 0 0 1-2.75-1.8A5.25 5.25 0 0 0 15 12v-1.5z" fill="#5059C9"/>
      <path d="M4.5 10.5h7.5a.75.75 0 0 1 .75.75V16.5a4.5 4.5 0 0 1-9 0v-5.25a.75.75 0 0 1 .75-.75z" fill="#7B83EB"/>
      <path d="M8.25 10.5V20.25" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M5.25 13.5h6" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  );
}

/**
 * Reusable modal for sending an ADA report to a Slack or Teams channel.
 *
 * Props:
 *   onClose()              — close the modal
 *   defaultReportType      — 'scan_summary' | 'crawl_summary' | 'score_card'
 *   context                — { url, score, violations, pass_rate, pages?, reference? }
 */
export default function SendReportModal({ onClose, defaultReportType = 'scan_summary', context = {} }) {
  const [integrations, setIntegrations] = useState([]);
  const [channels, setChannels]         = useState([]);
  const [selectedInt, setSelectedInt]   = useState(null);
  const [selectedCh, setSelectedCh]     = useState(null);
  const [reportType, setReportType]     = useState(defaultReportType);
  const [note, setNote]                 = useState('');
  const [loading, setLoading]           = useState(true);
  const [chLoading, setChLoading]       = useState(false);
  const [sending, setSending]           = useState(false);
  const [sent, setSent]                 = useState(false);
  const [error, setError]               = useState('');
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Dialog basics: focus the panel on open, Escape closes, focus returns on close.
  // Runs once (parent passes an inline onClose, so it is read through a ref).
  useEffect(() => {
    const prev = document.activeElement;
    dialogRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (prev instanceof HTMLElement) prev.focus();
    };
  }, []);

  useEffect(() => {
    apiFetch('/api/integrations')
      .then(r => r.json())
      .then(d => {
        if (d.ok && d.integrations.length > 0) {
          setIntegrations(d.integrations);
          setSelectedInt(d.integrations[0]);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedInt) { setChannels([]); return; }
    setChLoading(true);
    setSelectedCh(null);
    apiFetch(`/api/integrations/${selectedInt.id}/channels`)
      .then(r => r.json())
      .then(d => {
        if (d.ok) {
          setChannels(d.channels || []);
          if (d.channels?.length > 0) setSelectedCh(d.channels[0]);
        }
      })
      .catch(() => {})
      .finally(() => setChLoading(false));
  }, [selectedInt]);

  async function handleSend() {
    if (!selectedInt || !selectedCh) return;
    setError('');
    setSending(true);
    try {
      const res = await apiFetch('/api/integrations/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          integration_id: selectedInt.id,
          channel_id:     selectedCh.channel_id,
          report_type:    reportType,
          context,
          note,
        }),
      });
      const data = await res.json();
      if (!data.ok) { setError(data.error || 'Delivery failed'); return; }
      setSent(true);
      setTimeout(onClose, 1800);
    } catch {
      setError('Could not send report — check your connection');
    } finally {
      setSending(false);
    }
  }

  const canSend = selectedInt && selectedCh && !sending && !sent;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="send-report-title" className="relative bg-white rounded-xl shadow-pop w-full max-w-md border border-solid border-gray-200/80 focus:outline-none">

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-0 border-b border-solid border-gray-100">
          <div className="flex items-center gap-2.5">
            <Send size={16} className="text-teal" aria-hidden="true" />
            <h3 id="send-report-title" className="font-heading font-semibold text-base text-ink m-0">Send Report to Channel</h3>
          </div>
          <button onClick={onClose} aria-label="Close dialog" className="p-1.5 rounded-lg border-0 bg-transparent cursor-pointer text-gray-500 hover:text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40">
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">

          {sent && (
            <div role="status" className="flex flex-col items-center py-4 gap-3 text-center">
              <CheckCircle2 size={40} className="text-sage" />
              <p className="font-semibold text-ink m-0">Report sent successfully!</p>
            </div>
          )}

          {!sent && (
            <>
              {error && (
                <p role="alert" className="text-sm text-coral-700 bg-coral/10 rounded-lg px-3 py-2 border border-solid border-coral/20 m-0">{error}</p>
              )}

              {loading && (
                <p className="text-sm text-body animate-pulse text-center py-4">Loading integrations…</p>
              )}

              {!loading && integrations.length === 0 && (
                <div className="text-center py-4 space-y-2">
                  <p className="text-sm text-body m-0">No integrations connected.</p>
                  <p className="text-xs text-body m-0">Go to Integrations to connect Slack or Teams first.</p>
                </div>
              )}

              {!loading && integrations.length > 0 && (
                <>
                  {/* Workspace selector */}
                  <div className="space-y-1.5">
                    <span id="send-ws-label" className="block text-xs font-semibold text-ink">Workspace</span>
                    <div role="group" aria-labelledby="send-ws-label" className="flex flex-wrap gap-2">
                      {integrations.map(int => (
                        <button
                          key={int.id}
                          onClick={() => setSelectedInt(int)}
                          aria-pressed={selectedInt?.id === int.id}
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border border-solid text-xs font-medium cursor-pointer transition-colors ${
                            selectedInt?.id === int.id
                              ? 'border-teal bg-teal/10 text-teal'
                              :'border-gray-200 bg-white text-body hover:border-teal/50'
                          }`}
                        >
                          {int.platform === 'slack' ? <SlackIcon size={14} /> : <TeamsIcon size={14} />}
                          {int.workspace_name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Channel selector */}
                  <div className="space-y-1.5">
                    <span id="send-ch-label" className="block text-xs font-semibold text-ink">Channel</span>
                    {chLoading && <p className="text-xs text-body animate-pulse">Loading channels…</p>}
                    {!chLoading && channels.length === 0 && (
                      <p className="text-xs text-body">
                        No channels configured for this workspace. Add one on the Integrations page.
                      </p>
                    )}
                    {!chLoading && channels.length > 0 && (
                      <div role="group" aria-labelledby="send-ch-label" className="flex flex-wrap gap-2">
                        {channels.map(ch => (
                          <button
                            key={ch.channel_id}
                            onClick={() => setSelectedCh(ch)}
                            aria-pressed={selectedCh?.channel_id === ch.channel_id}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-solid text-xs font-medium cursor-pointer transition-colors ${
                              selectedCh?.channel_id === ch.channel_id
                                ? 'border-teal bg-teal/10 text-teal'
                                :'border-gray-200 bg-white text-body hover:border-teal/50'
                            }`}
                          >
                            <Hash size={12} />
                            {ch.channel_name.replace(/^#/, '')}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Report type */}
                  <div className="space-y-1.5">
                    <span id="send-type-label" className="block text-xs font-semibold text-ink">Report type</span>
                    <div role="radiogroup" aria-labelledby="send-type-label" className="space-y-1.5">
                      {REPORT_TYPES.map(rt => (
                        <label
                          key={rt.id}
                          className={`flex items-start gap-3 px-3 py-2 rounded-lg border border-solid cursor-pointer transition-colors ${
                            reportType === rt.id
                              ? 'border-teal bg-teal/5'
                              :'border-gray-100 hover:border-teal/30'
                          }`}
                        >
                          <input
                            type="radio"
                            name="reportType"
                            value={rt.id}
                            checked={reportType === rt.id}
                            onChange={() => setReportType(rt.id)}
                            className="mt-0.5 accent-teal flex-shrink-0"
                          />
                          <div>
                            <p className="text-sm font-semibold text-ink m-0">{rt.label}</p>
                            <p className="text-xs text-body m-0">{rt.desc}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Optional note */}
                  <div className="space-y-1.5">
                    <label htmlFor="send-note" className="block text-xs font-semibold text-ink">
                      Note <span className="text-body font-normal">(optional)</span>
                    </label>
                    <textarea
                      id="send-note"
                      value={note}
                      onChange={e => setNote(e.target.value)}
                      rows={2}
                      placeholder="e.g. Post-deploy scan for homepage redesign"
                      className="input-base w-full text-sm resize-none"
                    />
                  </div>

                  {/* Preview strip */}
                  {context.url && (
                    <div className="bg-gray-50 rounded-xl px-4 py-3 text-xs text-body space-y-1">
                      <p className="font-semibold text-ink text-[11px] uppercase tracking-widest m-0">Preview</p>
                      <p className="m-0"><span className="font-medium text-ink">Site:</span> {context.url}</p>
                      {context.score != null && <p className="m-0"><span className="font-medium text-ink">Score:</span> {context.score}/100</p>}
                      {context.violations != null && <p className="m-0"><span className="font-medium text-ink">Violations:</span> {context.violations}</p>}
                      {context.pass_rate != null && <p className="m-0"><span className="font-medium text-ink">Pass Rate:</span> {context.pass_rate}%</p>}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!sent && (
          <div className="flex items-center justify-end gap-2 px-4 py-3 border-0 border-t border-solid border-gray-100">
            <button onClick={onClose} className="btn-secondary text-sm">Cancel</button>
            <button
              onClick={handleSend}
              disabled={!canSend}
              className="btn-primary text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {sending
                ? <><RefreshCw size={13} className="animate-spin" /> Sending…</>
                : <><Send size={13} /> Send Report</>}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
