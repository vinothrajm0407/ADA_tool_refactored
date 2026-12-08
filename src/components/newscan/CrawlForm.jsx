import { Play, AlertTriangle, Network } from 'lucide-react';
import { OptionRow } from './Toggle';
import LoginPanel from './LoginPanel';

const digitsOnly = (set) => (e) => {
  const digits = e.target.value.replace(/\D/g, '');
  set(digits === '' ? '' : Number(digits));
};

export default function CrawlForm({
  crawlUrl,
  onUrlChange,
  maxPages,
  onMaxPagesChange,
  maxDepth,
  onMaxDepthChange,
  fullSite,
  onFullSiteChange,
  assisted,
  onAssistedChange,
  login,
  onLoginChange,
  notifyEmail,
  onNotifyEmailChange,
  crawlLoading,
  crawlError,
  onStartCrawl,
  hideUrlField,
  hideActions,
}) {
  return (
    <div className="space-y-2">
      {!hideUrlField && (
        <div className="mb-1">
          <label htmlFor="crawl-root-url" className="text-xs font-semibold text-ink mb-1 block">Root URL</label>
          <div className="flex items-center gap-2 h-10 bg-white rounded-lg border border-solid border-[#a9b4bf] px-3 shadow-sm focus-within:border-teal focus-within:ring-2 focus-within:ring-teal/25">
            <Network size={15} className="text-teal flex-shrink-0" aria-hidden="true" />
            <input
              id="crawl-root-url"
              type="url"
              value={crawlUrl}
              onChange={e => onUrlChange(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !crawlLoading && onStartCrawl()}
              placeholder="https://example.com"
              disabled={crawlLoading}
              className="flex-1 min-w-0 h-full bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-sm text-ink placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-2 [&>*]:min-w-0">
        <OptionRow
          id="full-site"
          label="Full site crawl"
          hint="No page limit, up to 10,000 pages"
          title="No page limit — crawls the entire site (up to 10,000 pages)."
          checked={fullSite}
          onChange={e => onFullSiteChange(e.target.checked)}
          disabled={crawlLoading}
        />
        {onAssistedChange && (
          <OptionRow
            id="crawl-assisted"
            label="Use a visible browser"
            hint="For sites with bot protection (e.g. Cloudflare)"
            title="A browser window opens on this computer and stays open for the whole crawl. If the site asks you to verify you're human, complete it there."
            checked={!!assisted}
            onChange={e => onAssistedChange(e.target.checked)}
            disabled={crawlLoading}
          />
        )}
        {!fullSite && (
          <div
            className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 rounded-lg border border-solid border-gray-200 bg-white min-w-0"
            title="Crawls up to the page limit from the root URL, following links up to the depth you set."
          >
            <label className="flex items-center gap-2 text-xs font-semibold text-ink">
              Max pages
              <input
                type="text" inputMode="numeric" pattern="[0-9]*"
                value={maxPages}
                onChange={digitsOnly(onMaxPagesChange)}
                onBlur={() => onMaxPagesChange(Math.max(1, Math.min(500, Number(maxPages) || 1)))}
                disabled={crawlLoading}
                className="input-base !w-16"
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-ink">
              Depth
              <input
                type="text" inputMode="numeric" pattern="[0-9]*"
                value={maxDepth}
                onChange={digitsOnly(onMaxDepthChange)}
                onBlur={() => onMaxDepthChange(Math.max(1, Math.min(100, Number(maxDepth) || 1)))}
                disabled={crawlLoading}
                className="input-base !w-14"
              />
            </label>
            <span className="text-xs text-body">
              Up to <strong className="text-ink">{maxPages} pages</strong>, depth <strong className="text-ink">{maxDepth}</strong>
            </span>
          </div>
        )}
        <label
          className="flex items-center gap-2 px-3 py-2 rounded-lg border border-solid border-gray-200 bg-white min-w-0 text-xs font-semibold text-ink"
          title="Receive an email report when the crawl completes."
        >
          <span className="whitespace-nowrap">Email report <span className="font-normal text-body">(optional)</span></span>
          <input
            type="email"
            value={notifyEmail}
            onChange={e => onNotifyEmailChange(e.target.value)}
            placeholder="you@example.com"
            disabled={crawlLoading}
            className="input-base min-w-0"
          />
        </label>
        {onLoginChange && (
          <LoginPanel
            id="crawl-login"
            login={login}
            onChange={onLoginChange}
            disabled={crawlLoading}
            description="Signs in once, then crawls the pages behind the login. The password is used for this crawl only and
              is never saved. If the site asks for something only a person can do (a robot check, OTP, or
              Google/Microsoft sign-in), a browser window opens on this computer for you to finish it. You can also
              leave the password empty and sign in yourself in that window."
          >
            <label className="sm:col-span-2 flex items-start gap-2.5 cursor-pointer">
              <input type="checkbox" className="mt-0.5 w-4 h-4 accent-teal" checked={!!login.compare} disabled={crawlLoading}
                onChange={e => onLoginChange({ ...login, compare: e.target.checked })} />
              <span className="text-xs">
                <span className="font-semibold text-ink">Also crawl signed out, to compare</span>
                <span className="block text-body mt-0.5">Runs a second crawl as a visitor at the same time, then shows each page signed out vs logged in. About twice the work for the site.</span>
              </span>
            </label>
          </LoginPanel>
        )}
      </div>

      {fullSite && (
        <div className="flex items-start gap-2 bg-amber/10 px-3 py-2 rounded-lg">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-800 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-amber-800 m-0">
            Full site crawl may take several hours for large sites. It runs in the background, so you can close this page anytime.
          </p>
        </div>
      )}

      {!hideActions && (
        <div className="pt-3 border-t border-gray-100 space-y-2">
          {crawlError && (
            <div role="alert" className="flex items-center gap-2 bg-coral/10 text-coral-700 px-3 py-2 rounded-lg text-xs font-medium">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              {crawlError}
            </div>
          )}
          <button
            onClick={onStartCrawl}
            disabled={crawlLoading || !crawlUrl.trim()}
            className="btn-primary text-sm"
          >
            {crawlLoading
              ? <><span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Starting crawl…</>
              : <><Play className="w-4 h-4" /> Start site crawl</>
            }
          </button>
        </div>
      )}
    </div>
  );
}
