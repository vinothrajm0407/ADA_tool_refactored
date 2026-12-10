import GlowInput from '../ui/GlowInput';
import { OptionRow } from './Toggle';

export const EMPTY_LOGIN = { enabled: false, url: '', username: '', password: '', usernameSelector: '', passwordSelector: '', compare: false };

export function Field({ label, hint, children }) {
  return (
    <div className="space-y-1">
      <label className="block text-[11px] font-semibold uppercase tracking-wider text-body">
        {label}
        {hint && <span className="ml-1 normal-case font-normal text-body">{hint}</span>}
      </label>
      {children}
    </div>
  );
}

/** "Site needs login" â€” shared by Site crawl and Page audit. `children`: extra
    options under the fields (the crawl's "also crawl signed out"). Spans both
    columns of the options grid once switched on, so the fields have room. */
export default function LoginPanel({ id, login, onChange, disabled, description, children }) {
  return (
    <OptionRow
      id={id}
      label="Automatic login (username and password)"
      hint="AccessZen types the username and password for you"
      title={description}
      checked={!!login?.enabled}
      onChange={e => onChange({ ...login, enabled: e.target.checked })}
      disabled={disabled}
      className={login?.enabled ? 'sm:col-span-2' : ''}
    >
      {login?.enabled && (
        <div className="mt-2 pt-3 border-t border-gray-100">
          <p className="text-xs text-body mt-0 mb-3">{description}</p>
          <div className="grid sm:grid-cols-2 gap-3 [&>*]:min-w-0">
            <div className="sm:col-span-2">
              <Field label="Login page URL" hint="(optional: empty opens the page you scan, and the site sends you to its sign-in)">
                <GlowInput type="url" aria-label="Login page URL" value={login.url} placeholder="https://example.com/login" disabled={disabled}
                  onChange={e => onChange({ ...login, url: e.target.value })} />
              </Field>
            </div>
            <Field label="Username / email" hint="(not needed if you sign in yourself)">
              <GlowInput type="text" autoComplete="off" aria-label="Login username or email" value={login.username} disabled={disabled}
                onChange={e => onChange({ ...login, username: e.target.value })} />
            </Field>
            <Field label="Password">
              <GlowInput type="password" autoComplete="new-password" aria-label="Login password" value={login.password} disabled={disabled}
                onChange={e => onChange({ ...login, password: e.target.value })} />
            </Field>
            <Field label="Username field" hint="(optional CSS selector)">
              <GlowInput type="text" aria-label="Username field selector" value={login.usernameSelector} placeholder="#email" disabled={disabled}
                onChange={e => onChange({ ...login, usernameSelector: e.target.value })} />
            </Field>
            <Field label="Password field" hint="(optional CSS selector)">
              <GlowInput type="text" aria-label="Password field selector" value={login.passwordSelector} placeholder="#password" disabled={disabled}
                onChange={e => onChange({ ...login, passwordSelector: e.target.value })} />
            </Field>
            {children}
          </div>
        </div>
      )}
    </OptionRow>
  );
}
