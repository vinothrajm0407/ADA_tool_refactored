import { useState, useEffect, useCallback, useRef } from 'react';
import {
  GitBranch, CheckCircle2, Trash2, Plus, X, Settings2, Link2, Lock, ShieldCheck,
  FolderGit2, Rocket, Loader2, Globe, KeyRound, Eye, EyeOff, ChevronDown, ChevronUp, AlertTriangle, Copy,
} from 'lucide-react';
import { apiFetch } from '../utils/api';
import { tokenExpiry } from '../utils/tokenExpiry';
import PageHeader from '../components/ui/PageHeader';


// ── Brand logos ────────────────────────────────────────────────────────────────
// Real brand marks, same approach as SlackLogo/TeamsLogo in IntegrationsPage.jsx —
// lucide ships no brand icons, so these are hand-drawn inline SVGs.
function GitHubLogo({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#181717">
      <path d="M12 .5C5.73.5.98 5.24.98 11.5c0 5.02 3.26 9.28 7.77 10.79.57.1.78-.24.78-.55v-2.15c-3.16.7-3.83-1.44-3.83-1.44-.52-1.3-1.28-1.65-1.28-1.65-1.04-.72.08-.7.08-.7 1.16.08 1.76 1.19 1.76 1.19 1.03 1.75 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.52-.29-5.17-1.26-5.17-5.6 0-1.24.44-2.25 1.17-3.04-.12-.29-.51-1.45.11-3.02 0 0 .96-.31 3.14 1.16a10.9 10.9 0 0 1 5.72 0c2.18-1.47 3.14-1.16 3.14-1.16.62 1.57.23 2.73.11 3.02.73.79 1.17 1.8 1.17 3.04 0 4.35-2.66 5.31-5.19 5.59.41.35.77 1.05.77 2.12v3.14c0 .31.21.66.79.55A10.52 10.52 0 0 0 23.02 11.5C23.02 5.24 18.27.5 12 .5z"/>
    </svg>
  );
}

function GitLabLogo({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <polygon points="12,22.5 16.2,9.7 7.8,9.7" fill="#e24329"/>
      <polygon points="12,22.5 7.8,9.7 3.2,9.7 1.3,15.6" fill="#fc6d26"/>
      <polygon points="12,22.5 3.2,9.7 1.3,15.6 0.15,19.1 12,22.5" fill="#fca326"/>
      <polygon points="12,22.5 16.2,9.7 20.8,9.7 22.7,15.6" fill="#fc6d26"/>
      <polygon points="12,22.5 20.8,9.7 22.7,15.6 23.85,19.1 12,22.5" fill="#fca326"/>
      <polygon points="7.8,9.7 12,22.5 16.2,9.7" fill="#fc6d26"/>
      <polygon points="3.9,2.2 7.8,9.7 3.2,9.7" fill="#e24329"/>
      <polygon points="20.1,2.2 16.2,9.7 20.8,9.7" fill="#e24329"/>
    </svg>
  );
}

function BitbucketLogo({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <rect width="24" height="24" rx="4" fill="#0052CC"/>
      <path d="M6 7.5h12l-1.7 10.2a1 1 0 0 1-1 .8H8.7a1 1 0 0 1-1-.8L6 7.5z" fill="#fff"/>
      <path d="M14.6 14H9.4l-.9-5.2h7l-.9 5.2z" fill="#0052CC"/>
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

// The backend validates github.com, gitlab.com, bitbucket.org and Azure
// DevOps repo URLs (see _GITHUB_REPO_RE / _GITLAB_REPO_RE / _BITBUCKET_REPO_RE
// / _AZURE_REPO_RE in app.py) — this just derives a display label from the
// same host the backend already checked.
function repoProviderLabel(repoUrl) {
  try {
    const host = new URL(repoUrl).hostname.replace(/^www\./, '');
    if (host === 'github.com') return 'GitHub';
    if (host === 'gitlab.com') return 'GitLab';
    if (host === 'bitbucket.org') return 'Bitbucket';
    if (host === 'dev.azure.com' || host.endsWith('.visualstudio.com')) return 'Azure DevOps';
    return host;
  } catch { return 'Repository'; }
}

function repoDisplayName(repoUrl) {
  try {
    const path = new URL(repoUrl).pathname.replace(/^\/|\/$/g, '').replace(/\.git$/, '');
    // Azure: org/My%20Project/_git/repo → org/My Project/repo
    return decodeURIComponent(path).replace('/_git/', '/') || repoUrl;
  } catch { return repoUrl; }
}

// Where to create an access token, and which scopes it needs, per provider —
// shown live under the Access Token field so no one has to go dig this up
// again (see chat: GitHub tokens/personal access tokens, GitLab's project
// access tokens, Bitbucket's newer "API tokens with scopes" under the
// Atlassian account rather than the old App passwords page).
const TOKEN_GUIDES = {
  'github.com': {
    label: 'GitHub', url: 'https://github.com/settings/tokens/new?scopes=repo&description=ADA+Tool',
    scopes: 'repo scope covers private read/write.',
    steps: [
      'Go to github.com → click your avatar (top right) → Settings.',
      'Scroll down to Developer settings → Personal access tokens → Tokens (classic).',
      'Click Generate new token (classic).',
      'Give it a name (e.g. "AccessZen"), set an expiry.',
      'Check the repo scope — this covers both public and private repo read/write.',
      'Click Generate token, then copy it immediately — GitHub only shows it once.',
    ],
  },
  'gitlab.com': {
    label: 'GitLab', url: 'https://gitlab.com/-/user_settings/personal_access_tokens',
    // read_repository/write_repository only cover git clone/push — this app
    // also calls GitLab's REST API directly (to verify the repo on connect,
    // and to open/merge MRs for Auto-Fix), which needs the broader `api`
    // scope. GitLab's docs confirm `api` also covers git-over-HTTP, so it's
    // the one scope that covers everything this app needs.
    scopes: 'Check api — read_repository/write_repository alone are not enough, since this app also calls the GitLab REST API to verify the repo and open merge requests.',
    steps: [
      'Go to gitlab.com → click your avatar → Edit profile → Access Tokens.',
      'Click Add new token.',
      'Give it a name and expiry date.',
      'Check api (covers repo verification, git push, and opening merge requests — read_repository alone is not enough).',
      'Click Create personal access token, then copy it — shown only once.',
    ],
  },
  'bitbucket.org': {
    label: 'Bitbucket', url: 'https://id.atlassian.com/manage-profile/security/api-tokens',
    scopes: 'Create an API token with scopes → app: Bitbucket → read:repository:bitbucket (+ write:repository:bitbucket, read/write:pullrequest:bitbucket for Auto-Fix).',
    steps: [
      'Go to id.atlassian.com/manage-profile/security/api-tokens.',
      'Click Create API token with scopes.',
      'Name it (e.g. "AccessZen"), set an expiry, click Next.',
      'Select app: Bitbucket, click Next.',
      'Search "repository" and check read:repository:bitbucket (+ write:repository:bitbucket for Auto-Fix pushes).',
      'Search "pullrequest" and check read:pullrequest:bitbucket (+ write:pullrequest:bitbucket so Auto-Fix can open a PR).',
      'Click Next, then Create, and copy the token — shown only once.',
    ],
  },
  'dev.azure.com': {
    label: 'Azure DevOps', url: 'https://dev.azure.com/_usersSettings/tokens',
    scopes: 'Create a PAT with Code (Read & Write) — and Code (Status) if you also want Auto-Fix to open pull requests.',
    steps: [
      'Click the link above — it goes straight to your org\'s token page (org filled in automatically once your Repo URL below names one).',
      'Click + New Token.',
      'Give it a name and expiry, and pick the organization it applies to.',
      'Under Scopes, select Code and check Read & Write.',
      'Click Create, then copy the token — shown only once.',
    ],
  },
};

// Same regex shape as _AZURE_REPO_RE in app.py — extracts the org so the
// token-creation link can go straight to https://dev.azure.com/{org}/_usersSettings/tokens
// instead of the generic dev.azure.com landing page, which doesn't have an
// org selected yet.
const _AZURE_REPO_RE = /^https?:\/\/(?:[\w.-]+@)?dev\.azure\.com\/([\w.-]+)\/[^/]+\/_git\/[\w.-]+?\/?$/;
const _AZURE_VSTS_REPO_RE = /^https?:\/\/([\w.-]+)\.visualstudio\.com\/[^/]+\/_git\/[\w.-]+?\/?$/;

function _azureOrgFrom(repoUrl) {
  return _AZURE_REPO_RE.exec(repoUrl)?.[1] || _AZURE_VSTS_REPO_RE.exec(repoUrl)?.[1] || null;
}

// dev.azure.com is the one fixed host; {org}.visualstudio.com is the legacy
// shape where the org itself is the subdomain, so it can't be a literal key.
function tokenGuideFor(repoUrl) {
  try {
    const host = new URL(repoUrl).hostname.replace(/^www\./, '');
    const isAzure = host === 'dev.azure.com' || host.endsWith('.visualstudio.com');
    if (!isAzure) return TOKEN_GUIDES[host] || null;
    const org = _azureOrgFrom(repoUrl);
    const guide = TOKEN_GUIDES['dev.azure.com'];
    return org ? { ...guide, url: `https://dev.azure.com/${org}/_usersSettings/tokens` } : guide;
  } catch { return null; }
}

// Provider tiles/chips — brand-tinted, same host detection as repoProviderLabel.
const PROVIDERS = [
  { id: 'github', host: 'github.com', label: 'GitHub', example: 'https://github.com/owner/repo',
    chip: 'bg-gray-100 text-[#24292f] border-gray-300', tile: 'bg-gray-100' },
  { id: 'gitlab', host: 'gitlab.com', label: 'GitLab', example: 'https://gitlab.com/group/project',
    chip: 'bg-[#fdece8] text-[#a8301a] border-[#f3c2b7]', tile: 'bg-[#fff1ec]' },
  { id: 'bitbucket', host: 'bitbucket.org', label: 'Bitbucket', example: 'https://bitbucket.org/workspace/repo',
    chip: 'bg-[#e6efff] text-[#0a4aa8] border-[#bcd2f7]', tile: 'bg-[#e8f0ff]' },
  { id: 'azure', host: 'dev.azure.com', label: 'Azure DevOps', example: 'https://dev.azure.com/org/project/_git/repo',
    chip: 'bg-[#e3f0fb] text-[#00497d] border-[#b5d4ee]', tile: 'bg-[#0078D4]' },
];

function providerFor(repoUrl) {
  try {
    const host = new URL(repoUrl).hostname.replace(/^www\./, '');
    if (host === 'dev.azure.com' || host.endsWith('.visualstudio.com')) return PROVIDERS[3];
    return PROVIDERS.find(p => p.host === host) || null;
  } catch { return null; }
}

function ProviderLogo({ id, size = 24 }) {
  if (id === 'github') return <GitHubLogo size={size} />;
  if (id === 'gitlab') return <GitLabLogo size={size} />;
  if (id === 'bitbucket') return <BitbucketLogo size={size} />;
  return <Rocket size={size} strokeWidth={2.25} className="text-white" aria-hidden="true" />;
}

function branchTone(branch) {
  const b = (branch || '').toLowerCase();
  if (b === 'main' || b === 'master') return 'bg-teal/10 text-teal-800 border-teal/25';
  if (/^(dev|develop|development)$/.test(b)) return 'bg-iris-100 text-iris-700 border-iris-200';
  if (/^(release|staging|stage|hotfix)/.test(b)) return 'bg-amber/10 text-amber-800 border-amber/25';
  return 'bg-gray-100 text-gray-700 border-gray-300';
}

function Field({ id, label, hint, right, children }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-semibold text-ink">{label}</label>
        {right}
      </div>
      {children}
      {hint && <p className="text-xs text-body m-0 leading-snug">{hint}</p>}
    </div>
  );
}

function IconInput({ icon: Icon, inputRef, className = '', ...props }) {
  return (
    <div className="relative">
      <Icon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" aria-hidden="true" />
      <input ref={inputRef} {...props} className={`input-base !pl-9 !h-10 ${className}`} />
    </div>
  );
}

// ── Connect Repo Modal ────────────────────────────────────────────────────────
function ConnectRepoModal({ onClose, onConnected, initial, triggerRef }) {
  const isEdit = Boolean(initial);
  const [siteUrl, setSiteUrl]           = useState(initial?.site_url || '');
  const [repoUrl, setRepoUrl]           = useState(initial?.repo_url || '');
  const [defaultBranch, setBranch]      = useState(initial?.default_branch || 'main');
  const [accessToken, setAccessToken]   = useState('');
  const [showToken, setShowToken]       = useState(false);
  const [pickedId, setPickedId]         = useState(null);
  const [showSteps, setShowSteps]       = useState(false);
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState('');
  const firstFieldRef = useRef(null);

  const detected = providerFor(repoUrl);
  const provider = detected || PROVIDERS.find(p => p.id === pickedId) || null;
  const guide = tokenGuideFor(repoUrl) || (provider ? TOKEN_GUIDES[provider.host] : null);

  useEffect(() => {
    firstFieldRef.current?.focus();
    function handleKeyDown(e) {
      if (e.key === 'Escape') { onClose(); triggerRef?.current?.focus(); }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The repo's real branches, loaded once the URL names a repo (public repos need
  // no token; private ones load after the token is pasted, or with the saved one when editing). null = not loaded: free-text field.
  const [branches, setBranches]         = useState(null);
  const [branchNote, setBranchNote]     = useState('');
  useEffect(() => {
    setBranches(null); setBranchNote('');
    if (!detected || !/^https?:\/\/[^/]+\/[^/]+\/[^/]+/.test(repoUrl.trim())) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setBranchNote('Loading branches…');
      try {
        const res = await apiFetch('/api/repo-links/branches', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
          body: JSON.stringify({ repo_url: repoUrl.trim(), access_token: accessToken.trim(),
                                 ...(isEdit ? { link_id: initial.id } : {}) }),
        });
        const data = await res.json();
        if (!data.ok || !data.branches?.length) { setBranchNote(data.error || ''); return; }
        setBranches(data.branches); setBranchNote('');
        setBranch(cur => data.branches.includes(cur) ? cur : (data.branches.includes('main') ? 'main' : data.branches[0]));
      } catch (e) { if (e.name !== 'AbortError') setBranchNote(''); }
    }, 600);
    return () => { clearTimeout(t); ctrl.abort(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoUrl, accessToken]);

  const close = () => { onClose(); triggerRef?.current?.focus(); };

  function pickProvider(p) {
    setPickedId(p.id);
    if (providerFor(repoUrl)?.id !== p.id) setRepoUrl(`https://${p.host}/`);
    requestAnimationFrame(() => firstFieldRef.current?.focus());
  }

  async function handleConnect(e) {
    e?.preventDefault();
    setError('');
    if (!siteUrl.trim() || !repoUrl.trim() || (!isEdit && !accessToken.trim())) {
      setError(isEdit ? 'Site URL and repository URL are required.' : 'Site URL, repository URL and access token are all required.');
      return;
    }
    setLoading(true);
    try {
      const res  = await apiFetch('/api/repo-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          site_url:       siteUrl.trim(),
          repo_url:       repoUrl.trim(),
          default_branch: defaultBranch.trim() || 'main',
          access_token:   accessToken.trim(),
          ...(isEdit ? { link_id: initial.id } : {}),
        }),
      });
      const data = await res.json();
      if (!data.ok) { setError(data.error || 'Connection failed'); return; }
      onConnected();
      onClose();
    } catch {
      setError('Could not reach the server');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="dialog-overlay" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="connect-repo-title"
        className={`dialog-panel p-0 ${showSteps && guide ? 'max-w-3xl' : 'max-w-lg'} max-h-[92vh] flex flex-col overflow-hidden transition-[max-width] duration-300 ease-out`}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4 border-0 border-solid border-b border-gray-100 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-teal/10 text-teal flex items-center justify-center flex-shrink-0">
              <GitBranch size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="connect-repo-title" className="font-heading font-semibold text-lg text-ink m-0 leading-tight">
                {isEdit ? 'Edit repository link' : 'Connect a repository'}
              </h2>
              <p className="text-xs text-body m-0 mt-0.5">Link your site to its source code so Auto Fix knows where to make changes.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close dialog"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-gray-500 hover:text-ink hover:bg-gray-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 flex-shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-col md:flex-row min-h-0 flex-1">
          <form onSubmit={handleConnect} className="flex flex-col min-h-0 flex-1 min-w-0">
            <div className="px-5 py-4 space-y-4 overflow-y-auto">
              {error && (
                <p className="m-0 text-sm text-coral-700 bg-coral/10 rounded-xl px-4 py-3 border border-solid border-coral/20" role="alert">{error}</p>
              )}

              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-ink m-0" id="provider-label">Where does the code live?</p>
                <div role="group" aria-labelledby="provider-label" className="grid grid-cols-4 gap-2">
                  {PROVIDERS.map(p => {
                    const selected = provider?.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={selected}
                        disabled={isEdit && !selected}
                        onClick={() => pickProvider(p)}
                        className={`flex flex-col items-center gap-1.5 rounded-xl border border-solid px-2 py-2.5 text-xs font-semibold text-ink transition-[border-color,background-color,box-shadow] duration-150 disabled:opacity-50 disabled:cursor-not-allowed ${
                          selected ? 'border-teal bg-teal/[0.07] shadow-soft cursor-default' : 'border-gray-300 bg-white hover:border-teal/60 hover:bg-gray-50'}`}
                      >
                        <span className={`w-10 h-10 rounded-lg flex items-center justify-center ${p.tile}`}>
                          <ProviderLogo id={p.id} size={24} />
                        </span>
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <Field
                id="repo-github-url"
                label="Repository URL"
                right={detected && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-sage-700">
                    <CheckCircle2 size={12} /> {detected.label} detected
                  </span>
                )}
                hint={provider ? `Example: ${provider.example}` : 'Paste the repository address, or pick a provider above.'}
              >
                <IconInput icon={Link2} id="repo-github-url" inputRef={firstFieldRef} type="url" value={repoUrl}
                  onChange={e => setRepoUrl(e.target.value)} placeholder={provider?.example || 'https://github.com/owner/repo'} />
              </Field>

              <Field id="repo-site-url" label="Website" hint="The site this repository builds. Scan results for it will point here.">
                <IconInput icon={Globe} id="repo-site-url" type="url" value={siteUrl}
                  onChange={e => setSiteUrl(e.target.value)} placeholder="https://example.com" />
              </Field>

              <div className="grid sm:grid-cols-2 gap-3">
                <Field id="repo-branch" label="Branch" hint={branchNote || (branches
                  ? 'Auto Fix opens its pull requests against this branch.'
                  : 'Enter the repository URL to pick from its branches.')}>
                  {branches ? (
                    <div className="relative">
                      <GitBranch size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" aria-hidden="true" />
                      <select id="repo-branch" value={defaultBranch} onChange={e => setBranch(e.target.value)}
                        className="input-base !pl-9 !h-10 font-mono">
                        {branches.map(b => <option key={b} value={b}>{b}</option>)}
                      </select>
                    </div>
                  ) : (
                  <IconInput icon={GitBranch} id="repo-branch" type="text" value={defaultBranch}
                    onChange={e => setBranch(e.target.value)} placeholder="main" />
                  )}
                </Field>
                <Field id="repo-token" label={`Access token${isEdit ? ' (optional)' : ''}`}
                  hint={isEdit ? 'Leave blank to keep the current token, or paste a new one to replace it.' : "Needs read and write access to the repo, so Auto Fix can open pull requests. We check it before saving."}>
                  <div className="relative">
                    <KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" aria-hidden="true" />
                    <input
                      id="repo-token"
                      type={showToken ? 'text' : 'password'}
                      value={accessToken}
                      onChange={e => setAccessToken(e.target.value)}
                      placeholder={isEdit ? 'Unchanged' : 'Paste your token'}
                      autoComplete="off"
                      className="input-base !pl-9 !pr-10 !h-10"
                    />
                    <button type="button" onClick={() => setShowToken(v => !v)} aria-label={showToken ? 'Hide token' : 'Show token'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 inline-flex items-center justify-center rounded-md text-gray-500 hover:text-ink hover:bg-gray-100 transition-colors">
                      {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </Field>
              </div>

              {guide ? (
                <div className="rounded-xl border border-solid border-teal/20 bg-teal/[0.05]">
                  <div className="flex items-center gap-2 px-3 h-10">
                    <KeyRound size={14} className="text-teal flex-shrink-0" aria-hidden="true" />
                    <span className="flex-1 text-sm font-semibold text-ink">Need a {guide.label} token?</span>
                    <a href={guide.url} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center h-6 px-1 text-xs font-semibold text-teal hover:underline whitespace-nowrap">
                      Create one →
                    </a>
                  </div>
                  <button type="button" onClick={() => setShowSteps(v => !v)} aria-expanded={showSteps} aria-controls="token-steps"
                    className="w-full flex items-center gap-2 px-3 h-9 border-0 border-solid border-t border-teal/15 bg-transparent text-left text-xs font-semibold text-body hover:text-ink">
                    <span className="flex-1">{showSteps ? 'Hide the steps' : 'Show the steps'}</span>
                    {showSteps ? <ChevronUp size={14} className="text-teal" aria-hidden="true" /> : <ChevronDown size={14} className="text-teal" aria-hidden="true" />}
                  </button>
                </div>
              ) : (
                <p className="m-0 text-xs text-body">Pick a provider and we'll show exactly how to create its access token.</p>
              )}
            </div>

            <div className="flex items-center gap-3 px-5 py-3.5 border-0 border-solid border-t border-gray-100 bg-gray-50/70 flex-shrink-0">
              <p className="hidden sm:flex items-center gap-1.5 text-xs text-body m-0 mr-auto">
                <Lock size={12} aria-hidden="true" /> Tokens are encrypted and never shown again.
              </p>
              <button type="button" onClick={close} className="btn-secondary ml-auto sm:ml-0">Cancel</button>
              <button type="submit" disabled={loading} className="btn-primary">
                {loading
                  ? <><Loader2 size={14} className="animate-spin" /> {isEdit ? 'Saving…' : 'Connecting…'}</>
                  : <><CheckCircle2 size={14} /> {isEdit ? 'Save & verify' : 'Connect & verify'}</>}
              </button>
            </div>
          </form>

          {showSteps && guide && (
            <div id="token-steps" role="region" aria-label={`${guide.label} token steps`}
              className="md:w-80 flex-shrink-0 overflow-y-auto bg-gray-50/70 border-gray-200 border-0 border-solid border-t md:border-t-0 md:border-l p-5">
              <p className="font-heading font-semibold text-sm text-ink m-0">How to create a {guide.label} token</p>
              <ol className="m-0 mt-3 pl-5 space-y-2 text-sm text-ink leading-snug list-decimal">
                {guide.steps.map((step, i) => <li key={i} className="pl-1">{step}</li>)}
              </ol>
              <p className="mt-4 mb-0 text-xs text-ink bg-white rounded-lg border border-solid border-gray-200 px-3 py-2 leading-snug">{guide.scopes}</p>
              <a href={guide.url} target="_blank" rel="noopener noreferrer" className="btn-secondary mt-4 w-full no-underline">
                Open {guide.label} token page →
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CopyBlock({ label, text, mono = true }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="font-semibold">{label}</span>
        <button type="button" className="btn-secondary text-xs py-1 px-2 flex items-center gap-1"
          onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
          <Copy size={12} /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className={`m-0 p-2 bg-white border border-solid border-gray-200 rounded-lg overflow-x-auto max-h-56 whitespace-pre ${mono ? 'font-mono' : ''}`}>{text}</pre>
    </div>
  );
}

// Azure DevOps: no one-click setup yet, so show the pipeline file, key and steps.
function AzurePrCheckSteps({ data }) {
  return (
    <div className="w-full text-xs text-body bg-sage/10 rounded-xl px-3 py-3 space-y-3" role="status">
      <p className="m-0 font-semibold">Set up the PR check in Azure DevOps (about 5 minutes):</p>
      <ol className="m-0 pl-5 space-y-1">{data.steps.map(s => <li key={s}>{s}</li>)}</ol>
      <CopyBlock label="API key (shown once — save it as the secret variable)" text={data.api_key} />
      <CopyBlock label={data.file} text={data.yaml} />
      {data.warning && <p className="m-0 text-amber-700">⚠ {data.warning}</p>}
    </div>
  );
}

// ── Turn on PR checks (GitHub / GitLab / Bitbucket; Azure DevOps via steps) ───
// One click: API key saved as the repo secret + a PR adding the workflow that
// fails only on issues a pull request adds ("Stop new problems").
export function PrCheckButton({ link }) {
  const [state, setState] = useState({ status: 'idle' });

  async function turnOn() {
    setState({ status: 'running' });
    try {
      const res = await apiFetch(`/api/repo-links/${link.id}/pr-check`, { method: 'POST' });
      const data = await res.json();
      setState(data.ok ? { status: 'done', ...data } : { status: 'error', error: data.error || 'Could not turn on PR checks' });
    } catch {
      setState({ status: 'error', error: 'Could not reach the server' });
    }
  }

  if (state.status === 'done' && state.manual) return <AzurePrCheckSteps data={state} />;
  if (state.status === 'done') {
    return (
      <div className="w-full text-xs text-body bg-sage/10 rounded-xl px-3 py-2 space-y-1" role="status">
        <p className="m-0">
          <CheckCircle2 size={12} className="inline text-sage-700 mr-1" />
          {state.already_on ? 'PR checks are already on for this repo — every pull request is checked. Only issues a PR adds fail it.' : <>
            {state.already_open ? 'A setup pull request is already open: ' : 'Setup pull request opened: '}
            <a href={state.pr_url} target="_blank" rel="noreferrer" className="font-semibold text-teal underline">PR #{state.pr_number}</a>
            {' '}— merge it to turn on the check. Only issues a PR adds will fail it.
          </>}
        </p>
        {state.warning && <p className="m-0 text-amber-700">⚠ {state.warning}</p>}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <button
        onClick={turnOn}
        disabled={state.status === 'running'}
        className="btn-secondary text-xs py-2 px-3 flex items-center gap-1.5 disabled:opacity-60"
        title="Save an API key as a repo secret and open a pull request that adds the accessibility check"
      >
        {state.status === 'running' ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
        {state.status === 'running' ? 'Setting up…' : 'Turn on PR checks'}
      </button>
      {state.status === 'error' && <span className="text-xs text-coral-700" role="alert">{state.error}</span>}
    </div>
  );
}

// ── Repo link card ─────────────────────────────────────────────────────────────
function RepoLinkCard({ link, onEdit, onDisconnect, disconnecting, editButtonRef }) {
  const provider = providerFor(link.repo_url);
  const expiry = tokenExpiry(link.token_expires_at);
  const expired = expiry?.level === 'expired';
  const [confirming, setConfirming] = useState(false);
  return (
    <div className={`relative px-5 py-4 bg-white rounded-2xl border border-solid shadow-soft hover:shadow-pop transition-shadow ${
      expired ? 'border-coral/40' : expiry?.level === 'soon' ? 'border-amber/40' : 'border-gray-200'}`}>
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-4">
      <div className={`w-16 h-16 rounded-2xl flex items-center justify-center flex-shrink-0 ${provider?.tile || 'bg-ink'}`}>
        {provider
          ? <ProviderLogo id={provider.id} size={provider.id === 'azure' ? 36 : 40} />
          : <FolderGit2 size={32} className="text-white" />}
      </div>

      <div className="min-w-0 flex-1">
        <p className="font-heading font-bold text-base text-ink truncate m-0">{repoDisplayName(link.repo_url)}</p>
        <div className="flex items-center gap-2 flex-wrap mt-1.5">
          <span className={`inline-flex items-center h-6 px-2.5 rounded-full border border-solid text-xs font-bold ${provider?.chip || 'bg-gray-100 text-gray-700 border-gray-300'}`}>
            {repoProviderLabel(link.repo_url)}
          </span>
          <span className={`inline-flex items-center gap-1 h-6 px-2.5 rounded-full border border-solid text-xs font-bold font-mono ${branchTone(link.default_branch)}`} title="Default branch">
            <GitBranch size={12} aria-hidden="true" /> <span className="sr-only">Branch </span>{link.default_branch}
          </span>
          {link.site_url && (
            <span className="inline-flex items-center gap-1 text-sm text-body min-w-0" title={link.site_url}>
              <Globe size={13} className="flex-shrink-0 text-gray-500" aria-hidden="true" />
              <span className="truncate">{link.site_url.replace(/^https?:\/\//, '')}</span>
            </span>
          )}
        </div>
        <p className="text-xs text-body mt-1.5 mb-0">
          Connected {formatDate(link.connected_at)}
          {link.verified_at && <> · Last verified {formatDate(link.verified_at)}</>}
          {!expired && (
            <span className="inline-flex items-center gap-1 ml-2 text-sage-700 font-semibold">
              <CheckCircle2 size={12} /> Connected
            </span>
          )}
        </p>
        {expiry && (
          expiry.level === 'ok' ? (
            <p className="text-xs text-body mt-1 mb-0">{expiry.text}</p>
          ) : (
            <p role="status" className={`inline-flex items-start gap-1.5 text-xs mt-1.5 mb-0 font-medium text-ink rounded-lg px-2 py-1 border border-solid ${
              expired ? 'bg-coral/10 border-coral/30' : 'bg-amber/10 border-amber/30'}`}>
              <AlertTriangle size={13} className={`flex-shrink-0 mt-px ${expired ? 'text-coral-700' : 'text-amber-700'}`} aria-hidden="true" />
              <span>{expiry.text} Use Manage to paste a new one.</span>
            </p>
          )
        )}
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <button ref={editButtonRef} onClick={() => onEdit(link)} className="btn-secondary !h-9 text-sm px-4">
          <Settings2 size={15} /> Manage
        </button>
        {confirming ? (
          <>
            <button type="button" autoFocus onClick={() => setConfirming(false)} className="btn-ghost !h-9 text-sm px-3">Cancel</button>
            <button
              type="button"
              onClick={() => { setConfirming(false); onDisconnect(link.id); }}
              aria-label={`Confirm disconnecting ${repoDisplayName(link.repo_url)}`}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-white bg-coral-700 h-9 px-3 rounded-lg hover:bg-coral transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-coral/40"
            >
              <Trash2 size={15} /> Confirm disconnect
            </button>
          </>
        ) : (
          <button
            onClick={() => setConfirming(true)}
            disabled={disconnecting === link.id}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-coral-700 h-9 px-3 rounded-lg hover:bg-coral/10 transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-coral/40"
          >
            {disconnecting === link.id ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />} Disconnect
          </button>
        )}
      </div>
      </div>

      {['github', 'gitlab', 'bitbucket', 'azure'].includes(link.provider || 'github') && (
        <div className="mt-3 pt-3 border-0 border-solid border-t border-gray-100">
          <PrCheckButton link={link} />
        </div>
      )}
    </div>
  );
}

const SETUP_TIPS = [
  { icon: Link2, title: 'Connect securely', text: 'Use your own access token with read and write access to the repo. Each person connects with their own.' },
  { icon: Lock, title: 'Nothing merges on its own', text: 'Auto Fix only opens pull requests on a new branch. An Approver reviews and merges them.' },
  { icon: ShieldCheck, title: 'Private and encrypted', text: 'Tokens are encrypted at rest and never shown again after saving. Disconnect any time.' },
];

// ── Page ───────────────────────────────────────────────────────────────────────
export default function RepoLinkingPage() {
  const [links, setLinks]             = useState([]);
  const [loading, setLoading]         = useState(true);
  const [showModal, setShowModal]     = useState(false);
  const [editingLink, setEditingLink] = useState(null);
  const [disconnecting, setDisconnecting] = useState(null);
  const [toast, setToast]             = useState('');
  const connectButtonRef = useRef(null);
  const editButtonRef = useRef(null);
  const [lastTrigger, setLastTrigger] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await apiFetch('/api/repo-links');
      const data = await res.json();
      if (data.ok) setLinks(data.links || []);
    } catch {} finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  }

  async function handleDisconnect(linkId) {
    setDisconnecting(linkId);
    try {
      const res  = await apiFetch(`/api/repo-links/${linkId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!data.ok) { showToast(data.error || 'Could not disconnect'); return; }
      showToast('Repo disconnected');
      load();
    } catch {
      showToast('Could not reach the server');
    } finally { setDisconnecting(null); }
  }

  const openConnect = () => { setLastTrigger(connectButtonRef); setShowModal(true); };
  const needsToken = links.filter(l => ['expired', 'soon'].includes(tokenExpiry(l.token_expires_at)?.level)).length;

  return (
    <main className="flex-1 overflow-auto bg-ivory p-5 min-h-0" role="main">
      <div className="max-w-[1600px] mx-auto space-y-4">

        <PageHeader
          title="Connected Repos"
          description="Link a scanned site to its GitHub, GitLab, Bitbucket, or Azure DevOps repo so Auto Fix knows where the real source code lives."
          actions={
            <button ref={connectButtonRef} onClick={openConnect} className="btn-primary text-sm flex items-center gap-2">
              <Plus size={14} /> Connect repository
            </button>
          }
        />

        {toast && (
          <div className="fixed bottom-6 right-6 z-50 bg-ink text-white text-sm font-semibold px-5 py-3 rounded-xl flex items-center gap-2 animate-fade-in" role="status">
            <CheckCircle2 size={16} className="text-sage" /> {toast}
          </div>
        )}

        <div className="grid lg:grid-cols-[1fr_300px] gap-5 items-start">
          <div className="space-y-4 min-w-0">
            <div className="alert-info items-center gap-2 py-2.5 text-xs">
              <Lock size={14} className="flex-shrink-0" />
              Your data is secure and never shared with third parties.
            </div>
            {needsToken > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-solid border-amber/30 bg-amber/10 px-3 py-2.5 text-xs font-medium text-ink" role="status">
                <AlertTriangle size={14} className="flex-shrink-0 text-amber-700" />
                {needsToken === 1 ? '1 repository needs' : `${needsToken} repositories need`} a new access token. Auto Fix and approvals stop working once a token expires.
              </div>
            )}
            {loading ? (
              <div className="space-y-3">
                {[0, 1].map(i => <div key={i} className="h-[104px] rounded-2xl skeleton" />)}
              </div>
            ) : links.length === 0 ? (
              <div className="empty-state border-2 border-dashed border-gray-200 rounded-2xl bg-white">
                <span className="w-12 h-12 rounded-2xl bg-teal/10 text-teal flex items-center justify-center mb-3">
                  <FolderGit2 size={24} />
                </span>
                <p className="text-sm font-semibold text-ink mb-1">No repositories connected yet</p>
                <p className="text-sm text-body mb-4 max-w-md">
                  Connect your first repository to start reviewing accessibility issues and applying verified fixes.
                  You'll need the repo URL and an access token — we'll show you how to make one.
                </p>
                <button onClick={openConnect} className="btn-primary text-sm">
                  <Plus size={14} /> Connect repository
                </button>
              </div>
            ) : (
              links.map(link => (
                <RepoLinkCard
                  key={link.id}
                  link={link}
                  onEdit={(l) => { setLastTrigger(editButtonRef); setEditingLink(l); }}
                  onDisconnect={handleDisconnect}
                  disconnecting={disconnecting}
                  editButtonRef={editButtonRef}
                />
              ))
            )}
          </div>

          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-solid border-gray-200/80 shadow-soft p-5">
              <p className="font-heading font-semibold text-sm text-ink mb-1">Repository setup</p>
              <p className="text-xs text-body mb-4 leading-relaxed">
                Connect your repositories to continuously scan, review, and fix accessibility issues.
              </p>
              <div className="space-y-4">
                {SETUP_TIPS.map(({ icon: Icon, title, text }) => (
                  <div key={title} className="flex items-start gap-3">
                    <span className="w-8 h-8 rounded-full bg-teal/10 text-teal flex items-center justify-center flex-shrink-0"><Icon size={15} /></span>
                    <div>
                      <p className="text-[12px] font-semibold text-ink m-0">{title}</p>
                      <p className="text-xs text-body m-0 leading-relaxed">{text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {(showModal || editingLink) && (
        <ConnectRepoModal
          initial={editingLink}
          triggerRef={lastTrigger}
          onClose={() => { setShowModal(false); setEditingLink(null); }}
          onConnected={() => {
            showToast(editingLink ? 'Repo link updated' : 'Repo connected');
            load();
          }}
        />
      )}
    </main>
  );
}
