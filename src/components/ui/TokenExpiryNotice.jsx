import { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { apiFetch } from '../../utils/api';
import { tokenExpiry } from '../../utils/tokenExpiry';
import { useApp } from '../../context/AppContext';

// Dashboard warning for repo connections whose token expires within 14 days or has expired.
export default function TokenExpiryNotice() {
  const { navigate } = useApp();
  const [links, setLinks] = useState([]);
  useEffect(() => {
    let off = false;
    apiFetch('/api/repo-links').then(r => r.json())
      .then(d => { if (!off && d.ok) setLinks(d.links || []); }).catch(() => {});
    return () => { off = true; };
  }, []);
  const due = links.map(l => ({ l, e: tokenExpiry(l.token_expires_at) })).filter(x => x.e && x.e.level !== 'ok');
  if (!due.length) return null;
  return (
    <section role="status" aria-label="Access tokens expiring"
      className="bg-white rounded-2xl border border-amber/40 p-4 flex items-start gap-3 flex-wrap">
      <KeyRound size={18} className="text-amber mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex-1 min-w-[220px]">
        <p className="text-[13px] font-semibold text-ink m-0">Update your repo access {due.length > 1 ? 'tokens' : 'token'}</p>
        <ul className="list-none p-0 m-0 mt-1 space-y-0.5">
          {due.map(({ l, e }) => (
            <li key={l.id} className="text-[12px] text-body">
              <span className="font-mono text-ink">{l.repo_url.replace(/^https?:\/\/[^/]+\//, '').replace(/\.git$/, '')}</span>: {e.text}
            </li>
          ))}
        </ul>
      </div>
      <button type="button" onClick={() => navigate('repo-links')} className="btn-secondary text-xs py-2 px-3">Open Connected Repos</button>
    </section>
  );
}
