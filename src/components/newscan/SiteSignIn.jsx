import { useEffect, useState } from 'react';
import { KeyRound, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../../utils/api';

/** "Sign in to this site": a Chrome window opens the site, the person signs
    in their own way (password, email code, Google...), then clicks "I'm signed
    in". Later audits and crawls of that site use the saved sign-in. */
export default function SiteSignIn({ url, disabled }) {
  const [status, setStatus] = useState(null); // {saved, open, savedAt}
  const [error, setError] = useState('');
  const valid = /^https?:\/\/[^/\s]+\.[^/\s]+/.test(url?.trim() || '');

  const call = async (method, body) => {
    setError('');
    try {
      const q = method === 'POST' ? '' : `?url=${encodeURIComponent(url.trim())}`;
      const res = await apiFetch(`/api/site-login${q}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'POST' ? JSON.stringify({ url: url.trim(), ...body }) : undefined,
      });
      const data = await res.json();
      if (!data.ok) setError(data.error || 'Something went wrong');
      else setStatus(data);
    } catch (e) {
      setError(e.message || 'Network error');
    }
  };

  // Status for the URL typed.
  useEffect(() => {
    if (!valid) { setStatus(null); return undefined; }
    const t = setTimeout(() => call('GET'), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, valid]);

  // While the window is open, keep checking: closing it also saves.
  const open = !!status?.open;
  useEffect(() => {
    if (!open) return undefined;
    const t = setInterval(() => call('GET'), 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, url]);

  if (!valid) return null;
  const host = url.trim().split('/')[2];

  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-xs">
      {status?.open ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-ink flex-1 min-w-[12rem]" role="status">
            A Chrome window opened. Sign in there your own way, then click <b>I'm signed in</b>.
          </span>
          <button type="button" className="btn-primary text-xs" onClick={() => call('POST', { action: 'done' })}>
            <CheckCircle2 size={14} aria-hidden="true" /> I'm signed in
          </button>
        </div>
      ) : status?.saved ? (
        <div className="flex flex-wrap items-center gap-2">
          <CheckCircle2 size={14} className="text-teal" aria-hidden="true" />
          <span className="text-ink flex-1" role="status">
            Signed in to <b>{host}</b>. Audits and crawls of this site run as you (for 7 days).
          </span>
          <button type="button" className="btn-secondary text-xs" disabled={disabled} onClick={() => call('POST')}>Sign in again</button>
          <button type="button" className="btn-secondary text-xs" disabled={disabled} onClick={() => call('DELETE')}>Sign out</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-body flex-1 min-w-[12rem]">Pages behind a login? Sign in once, any way the site asks.</span>
          <button type="button" className="btn-secondary text-xs" disabled={disabled || !status} onClick={() => call('POST')}>
            <KeyRound size={14} aria-hidden="true" /> Sign in to this site
          </button>
        </div>
      )}
      {error && <p role="alert" className="text-coral-700 mt-1.5 mb-0">{error}</p>}
    </div>
  );
}
