import { ShieldCheck, ArrowRight, AlertTriangle, Upload, Lock, Globe } from 'lucide-react';
import { OptionRow } from './Toggle';
import LoginPanel from './LoginPanel';

export default function SingleScanForm({
  scanUrl,
  onUrlChange,
  includeBestPractices,
  onBestPracticesChange,
  assisted,
  onAssistedChange,
  login,
  onLoginChange,
  scanPhase,
  scanError,
  onStartScan,
  onUploadClick,
  hideUrlField,
  hideActions,
}) {
  return (
    <div className="space-y-3">
      {!hideUrlField && (
        <div>
          <label htmlFor="scan-url" className="text-xs font-semibold text-ink mb-1 block">
            Website URL <span className="text-coral-700">*</span>
          </label>
          <div className="flex items-center gap-2 h-10 bg-white rounded-lg border border-solid border-[#a9b4bf] px-3 shadow-sm focus-within:border-teal focus-within:ring-2 focus-within:ring-teal/25 transition-[border-color,box-shadow] duration-150">
            <Globe size={15} className="text-teal flex-shrink-0" aria-hidden="true" />
            <input
              id="scan-url"
              type="url"
              value={scanUrl}
              onChange={e => onUrlChange(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && scanUrl.trim() && onStartScan()}
              placeholder="https://example.com"
              className="flex-1 min-w-0 h-full bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-sm text-ink placeholder-gray-500"
            />
          </div>
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-2 [&>*]:min-w-0">
        <OptionRow
          id="best-practices"
          label="Best Practices"
          hint="Adds non-WCAG rules; issue count may increase"
          title="Includes non-WCAG rules to provide broader accessibility guidance. Issue count may increase."
          checked={includeBestPractices}
          onChange={e => onBestPracticesChange(e.target.checked)}
        />
        {onAssistedChange && (
          <OptionRow
            id="assisted-scan"
            label="Use a visible browser"
            hint="For sites with bot protection (e.g. Cloudflare)"
            title="A browser window opens on this computer. If the site asks you to verify you're human, complete it there and the scan runs on the real page."
            checked={!!assisted}
            onChange={e => onAssistedChange(e.target.checked)}
          />
        )}
        {onLoginChange && (
          <LoginPanel
            id="scan-login"
            login={login}
            onChange={onLoginChange}
            description="For a page that only shows after signing in. Signs in first, then audits this page as the
              logged-in user. The password is used for this audit only and is never saved."
          />
        )}
      </div>

      {scanPhase === 'failed' && scanError && (
        <div role="alert" className="flex items-center gap-2 bg-coral/10 text-coral-700 px-3 py-2 rounded-lg text-xs font-medium">
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
          {scanError}
        </div>
      )}

      {!hideActions && (
        <div className="pt-3 border-t border-gray-100">
          <div className="flex items-center gap-2">
            <button
              onClick={onStartScan}
              disabled={!scanUrl.trim()}
              className="btn-primary text-sm"
            >
              <ShieldCheck className="w-4 h-4" />
              Run audit
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {onUploadClick && (
              <button
                type="button"
                onClick={onUploadClick}
                className="btn-secondary text-sm whitespace-nowrap"
              >
                <Upload size={14} /> Upload JSON results
              </button>
            )}
          </div>
          <p className="flex items-center gap-1.5 text-xs text-body mt-2 mb-0">
            <Lock size={12} className="text-gray-500" />
            Your data is secure and never shared with third parties.
          </p>
        </div>
      )}
    </div>
  );
}
