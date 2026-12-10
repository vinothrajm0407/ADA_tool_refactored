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
      className="flex items-start gap-2.5 flex-wrap rounded-lg border border-amber/40 bg-amber/10 px-3 py-2.5">
      <KeyRound size={15} className="text-amber-800 mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex-1 min-w-[220px]">
        <p className="text-sm font-semibold text-ink m-0">Update your repo access {due.length > 1 ? 'tokens' : 'token'}</p>
        <ul className="list-none p-0 m-0 mt-1 space-y-0.5">
          {due.map(({ l, e }) => (
            <li key={l.id} className="text-xs text-body">
              <span className="font-mono text-ink">{l.repo_url.replace(/^https?:\/\/[^/]+\//, '').replace(/\.git$/, '')}</span>: {e.text}
            </li>
          ))}
        </ul>
      </div>
      <button type="button" onClick={() => navigate('repo-links')} className="btn-secondary !h-7 !px-2.5 flex-shrink-0">Open Connected Repos</button>
    </section>
  );
}
