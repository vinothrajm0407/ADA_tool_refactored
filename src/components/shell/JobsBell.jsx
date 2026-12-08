import { useEffect, useRef, useState } from 'react';
import { Bell, Loader2, CheckCircle2, AlertTriangle, ExternalLink } from 'lucide-react';
import { useJobs, markJobsSeen, clearFinishedJobs, useElapsed } from '../../utils/jobs';
import { useApp } from '../../context/AppContext';

function Elapsed({ since }) {
  return <span className="tabular-nums">{useElapsed(since)}</span>;
}

// Header bell: fixes running now and fixes that finished while you were elsewhere.
export default function JobsBell() {
  const jobs = useJobs();
  const { navigate } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const running = jobs.filter(j => j.status === 'running').length;
  const unseen = jobs.filter(j => j.status !== 'running' && !j.seen).length;

  useEffect(() => {
    if (!open) return;
    markJobsSeen();
    const close = e => { if (e.key === 'Escape' || (e.type === 'mousedown' && !ref.current?.contains(e.target))) setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open, jobs.length]);

  const label = running ? `${running} fix${running > 1 ? 'es' : ''} running` : unseen ? `${unseen} fix${unseen > 1 ? 'es' : ''} finished` : 'No fixes running';
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(o => !o)} className="btn-ghost !px-1.5 relative"
        aria-label={`Notifications: ${label}`} aria-expanded={open} aria-haspopup="true">
        <Bell className="w-4 h-4 text-ink" />
        {running > 0 && <Loader2 className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 text-teal animate-spin" aria-hidden="true" />}
        {!running && unseen > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-coral text-white text-[10px] font-bold leading-[15px] text-center ring-2 ring-white tabular-nums">{unseen}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-9 w-[340px] max-w-[calc(100vw-24px)] bg-white rounded-xl border border-gray-200 shadow-pop z-50 overflow-hidden origin-top-right" style={{ animation: 'pop .24s cubic-bezier(.22,1,.36,1) both' }} role="dialog" aria-label="Fixes">
          <div className="px-3 h-10 border-b border-gray-100 flex items-center justify-between">
            <p className="text-sm font-semibold text-ink m-0">Fixes</p>
            {jobs.some(j => j.status !== 'running') && (
              <button type="button" onClick={clearFinishedJobs} className="text-[11.5px] text-teal hover:underline">Clear finished</button>
            )}
          </div>
          {jobs.length === 0 ? (
            <p className="px-4 py-5 text-[12.5px] text-body m-0">Nothing running. When you start Auto Fix or Fix all, it shows here — you can leave the page and we’ll tell you when it’s done.</p>
          ) : (
            <ul className="list-none m-0 p-0 max-h-[360px] overflow-y-auto divide-y divide-gray-100">
              {jobs.map(j => (
                <li key={j.id} className="px-4 py-3 flex items-start gap-2.5">
                  {j.status === 'running' ? <Loader2 size={15} className="text-teal animate-spin mt-0.5 shrink-0" aria-label="Running" />
                    : j.status === 'done' ? <CheckCircle2 size={15} className="text-sage mt-0.5 shrink-0" aria-label="Done" />
                    : <AlertTriangle size={15} className="text-coral mt-0.5 shrink-0" aria-label="Failed" />}
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-medium text-ink m-0">{j.label}</p>
                    <p className="text-[11.5px] text-body m-0 mt-0.5">
                      {j.status === 'running' ? <>Working · <Elapsed since={j.startedAt} /> — usually 1–4 minutes</>
                        : j.status === 'done' ? (j.prUrl ? 'Pull request opened — waiting for approval' : 'Done')
                        : j.error}
                    </p>
                    {j.status === 'done' && (
                      <p className="text-[11.5px] m-0 mt-1 flex gap-3">
                        {j.prUrl && <a href={j.prUrl} target="_blank" rel="noopener noreferrer" className="text-teal hover:underline inline-flex items-center gap-0.5">
                          PR #{j.prUrl.split('/').pop()} <ExternalLink size={10} /></a>}
                        <button type="button" onClick={() => { setOpen(false); navigate('fix-history'); }} className="text-teal hover:underline">Fix History</button>
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
