import { useEffect, useState } from 'react';
import { Check, ArrowRight, X } from 'lucide-react';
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

  const pct = Math.round((doneCount / steps.length) * 100);
  return (
    <section className="card p-4" aria-labelledby="setup-title">
      <div className="flex items-center gap-3 mb-3">
        <div className="min-w-0 flex-1">
          <h2 id="setup-title" className="font-heading font-semibold text-base text-ink m-0">Get started</h2>
          <p className="text-xs text-body m-0">{doneCount} of {steps.length} done. Finish these and fixing is one click.</p>
        </div>
        <div className="hidden sm:block w-28 h-1.5 rounded-full bg-gray-100 overflow-hidden" role="progressbar"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Setup progress">
          <div className="h-full rounded-full bg-gradient-to-r from-teal to-iris-600 transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
        <button type="button" onClick={hide} className="p-1 rounded-md border-0 bg-transparent text-gray-500 hover:bg-gray-100 hover:text-ink transition-colors" aria-label="Hide setup checklist">
          <X size={14} />
        </button>
      </div>
      <ol className="m-0 p-0 list-none grid grid-cols-1 gap-x-6 gap-y-1 lg:grid-cols-2">
        {steps.map((s, i) => (
          <li key={s.title} className="flex flex-wrap sm:flex-nowrap items-center gap-x-2.5 gap-y-1 min-h-[36px] py-1">
            <span className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 border border-solid transition-colors ${s.done ? 'bg-teal border-teal text-white' : 'border-gray-300 text-transparent'}`}>
              <Check size={12} strokeWidth={3} aria-hidden="true" />
              <span className="sr-only">{s.done ? 'Done' : 'Not done'}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block text-sm font-medium ${s.done ? 'text-gray-500 line-through' : 'text-ink'}`}>{s.title}</span>
              {!s.done && <span className="block text-xs text-body">{s.text}</span>}
            </span>
            {!s.done && (
              <button type="button" onClick={() => { navigate(s.page); if (s.hash) window.location.hash = s.hash; }}
                className={`${i === next ? 'btn-primary' : 'btn-secondary'} !h-7 !px-2.5 flex-shrink-0 ml-[30px] sm:ml-0`}>
                {s.action} <ArrowRight size={12} />
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
