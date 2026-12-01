// How soon a repo connection's access token stops working (null = never / unknown).
export const WARN_DAYS = 14;

export function tokenExpiry(iso, now = Date.now()) {
  if (!iso) return null;
  const days = Math.ceil((new Date(iso).getTime() - now) / 86400000);
  if (Number.isNaN(days)) return null;
  if (days <= 0) return { days, level: 'expired', text: 'Token expired — fixes and approvals will fail. Update the token.' };
  if (days <= WARN_DAYS) return { days, level: 'soon', text: `Token expires in ${days} day${days === 1 ? '' : 's'} — update it before then.` };
  return { days, level: 'ok', text: `Token valid until ${new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` };
}
