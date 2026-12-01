import { useEffect, useState } from 'react';
import { CheckCircle2, Circle, ArrowRight, X } from 'lucide-react';
import { apiFetch } from '../../utils/api';
import { useApp } from '../../context/AppContext';

const json = (url) => apiFetch(url).then(r => r.json()).catch(() => ({}));
const hiddenKey = (me) => `ns-setup-hidden-${me}`;

// Steps from real data: s = {links, fixes, approver, teammates}.
export function setupSteps(s, scanCount) {
  const steps = [
    { done: scanCount > 0, title: 'Scan your website',
      text: 'Enter your site address. We check every page against WCAG and list what to fix.',
      action: 'Run a scan', page: 'new-scan' },
    { done: s.links > 0, title: 'Connect your site’s code',
      text: s.approver
        ? 'Link the repo with your own git access token. You need it to approve fixes — the approval is made from your account.'
        : 'Link the repo with your git access token, so Auto Fix can open a pull request with the fix.',
      action: 'Connect a repo', page: 'repo-links' },
    { done: s.fixes > 0, title: 'Fix your first problem',
      text: 'Open a scan and press Auto Fix (or Fix all). We change the code and open a pull request for review.',
      action: 'Open scans', page: 'scan-history' },
  ];
  if (s.approver) steps.push({ done: s.teammates > 0, title: 'Add your team',
    text: 'Ask teammates to sign up — they join as Developers. You can make someone an Approver under Team & roles.',
    action: 'Team & roles', page: 'settings', hash: 'team' });

  return steps;
}

// First-login checklist: each step turns green from real data, so people see
// what is missing before something fails ("connect this site's repo",
// an Approver with no git account of their own).
export default function SetupChecklist({ scanCount, scansLoading }) {
  const { navigate } = useApp();
  const [state, setState] = useState(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    Promise.all([json('/api/repo-links'), json('/api/fixes?limit=1'), json('/api/users')]).then(([links, fixes, users]) => {
      const me = users.me ?? fixes.me;
      try { setHidden(localStorage.getItem(hiddenKey(me)) === '1'); } catch { /* storage blocked */ }
      setState({ me, links: links.links?.length ?? 0, fixes: fixes.fixes?.length ?? 0,
        approver: users.role === 'approver', teammates: Math.max(0, (users.users?.length ?? 1) - 1) });
    });
  }, []);

  if (!state || scansLoading || hidden) return null;

  const steps = setupSteps(state, scanCount);
  const doneCount = steps.filter(s => s.done).length;
  if (doneCount === steps.length) return null;
  const next = steps.findIndex(s => !s.done);

  function hide() {
    try { localStorage.setItem(hiddenKey(state.me), '1'); } catch { /* storage blocked */ }
    setHidden(true);
  }

  return (
    <section className="card p-6" aria-labelledby="setup-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="setup-title" className="font-heading font-semibold text-lg text-ink m-0">Get set up</h2>
          <p className="text-sm text-body mt-1">{doneCount} of {steps.length} done — finish these and fixing is one click.</p>
        </div>
        <button type="button" onClick={hide} className="text-body hover:text-ink p-1 rounded" aria-label="Hide setup checklist">
          <X size={16} />
        </button>
      </div>
      <div className="h-1.5 rounded-full bg-gray-100 mt-4 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-teal rounded-full transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="list-none m-0 p-0 mt-4 space-y-2">
        {steps.map((s, i) => (
          <li key={s.title} className={`flex items-start gap-3 rounded-xl px-3 py-3 ${i === next ? 'bg-teal/5 border border-teal/20' : ''}`}>
            {s.done ? <CheckCircle2 size={20} className="text-sage shrink-0 mt-0.5" aria-label="Done" />
              : <Circle size={20} className="text-gray-300 shrink-0 mt-0.5" aria-label="Not done" />}
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold m-0 ${s.done ? 'text-body line-through' : 'text-ink'}`}>{i + 1}. {s.title}</p>
              {!s.done && <p className="text-[13px] text-body mt-0.5 mb-0">{s.text}</p>}
            </div>
            {!s.done && (
              <button type="button" onClick={() => { navigate(s.page); if (s.hash) window.location.hash = s.hash; }} className={`${i === next ? 'btn-primary' : 'btn-secondary'} text-sm shrink-0 inline-flex items-center gap-1`}>
                {s.action} <ArrowRight size={13} />
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
