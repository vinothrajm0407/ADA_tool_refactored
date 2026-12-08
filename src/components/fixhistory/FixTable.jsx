import { ChevronUp, ChevronDown, Image, Clock, GitMerge, CircleSlash, XCircle, CheckCircle2, Ban, MessageSquareWarning } from 'lucide-react';
import { prStateOf, isFailed, groupBySite, approvalOf, isReviewable, waitingDays, REMINDER_DAYS } from './fixHistoryUtils';
import { getRuleTitle } from '../../config/axeFixGuidance';

export function formatDate(iso, withTime = true) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, withTime
      ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { month: 'short', day: 'numeric', year: 'numeric' });
  } catch { return iso; }
}

// Friendly pills: an icon + plain words, so the state reads at a glance (and not by colour alone).
const PILL = 'inline-flex items-center gap-1 h-5 px-2 rounded-full text-[11px] font-semibold whitespace-nowrap';
const PR_BADGE = {
  open:   ['Waiting for approval', 'text-amber-800 bg-amber/10', Clock],
  merged: ['Merged', 'text-sage-700 bg-sage/10', GitMerge],
  closed: ['Closed', 'text-body bg-gray-100', CircleSlash],
  none:   ['No PR', 'text-body bg-gray-50 border border-solid border-gray-200', null],
};

export function StatusBadge({ fix }) {
  const failed = isFailed(fix);
  const Icon = failed ? XCircle : CheckCircle2;
  return (
    <span className={`${PILL} ${failed ? 'text-coral-700 bg-coral/10' : 'text-sage-700 bg-sage/10'}`}>
      <Icon size={12} aria-hidden="true" />
      {failed ? 'Failed' : fix.status === 'partial' ? 'Partial' : 'Verified'}
    </span>
  );
}

export function PrBadge({ fix }) {
  let [label, cls, Icon] = PR_BADGE[prStateOf(fix)];
  const approval = approvalOf(fix);
  if (approval === 'rejected') [label, cls, Icon] = ['Rejected', 'text-coral-700 bg-coral/10', Ban];
  else if (approval === 'changes_requested' && prStateOf(fix) === 'open') [label, cls, Icon] = ['Changes requested', 'text-iris-700 bg-iris-100', MessageSquareWarning];
  else if (approval === 'approved' && prStateOf(fix) === 'merged') label = 'Approved & merged';
  return <span className={`${PILL} ${cls}`}>{Icon && <Icon size={12} aria-hidden="true" />}{label}</span>;
}

// "Waiting 5 days" under the badge once a fix has waited REMINDER_DAYS for the Approver.
export function WaitingNote({ fix }) {
  const d = waitingDays(fix);
  if (d === null || d < REMINDER_DAYS) return null;
  return <p className="text-[11px] font-semibold text-coral-700 mt-0.5 whitespace-nowrap">Waiting {d} days</p>;
}

const COLUMNS = [
  ['rule', 'Problem'], ['page', 'Page'], ['fixedBy', 'Fixed by'], ['status', 'Status'], ['pr', 'PR / approval'],
  ['approved', 'Approved by'], ['merged', 'Merged'], ['date', 'Fixed on'],
];

function pagePath(url) {
  try { const u = new URL(url); return u.pathname === '/' ? u.hostname : u.pathname; } catch { return url; }
}

function Rows({ fixes, onOpen, selectedId, showFixedBy, picked }) {
  return fixes.map(f => (
    <tr key={f.id} onClick={() => onOpen(f)}
      className={`cursor-pointer ${selectedId === f.id ? '!bg-teal/10' : ''}`}>
      {picked && (
        <td className="w-8" onClick={e => e.stopPropagation()}>
          {isReviewable(f) && (
            <input type="checkbox" className="accent-teal w-4 h-4 cursor-pointer" checked={picked.ids.has(f.id)}
              onChange={() => picked.toggle(f)} aria-label={`Select fix ${f.id} (${getRuleTitle(f.rule_id, f.help)}) for a bulk decision`} />
          )}
        </td>
      )}
      <td>
        <button type="button" onClick={e => { e.stopPropagation(); onOpen(f); }}
          className="p-0 text-xs font-semibold text-ink hover:text-teal hover:underline text-left"
          aria-label={`Open details for fix ${f.id}: ${getRuleTitle(f.rule_id, f.help)}`}>
          {getRuleTitle(f.rule_id, f.help)}
        </button>
        <span className="block font-mono text-[11px] text-body">{f.rule_id}</span>
        {f.has_proof && <span className="flex items-center gap-1 text-[11px] font-semibold text-teal whitespace-nowrap"><Image size={11} aria-hidden="true" /> Before/after proof</span>}
        {f.source_pages && <p className="text-[11px] font-semibold text-teal whitespace-nowrap">At the source · {f.source_pages} pages</p>}
        {f.page_fix_issues > 1 && <p className="text-[11px] font-semibold text-teal whitespace-nowrap">Fix all · {f.page_fix_issues} issues, one PR</p>}
      </td>
      <td className="max-w-[220px]">
        <p className="text-xs text-ink truncate" title={f.page_url}>{pagePath(f.page_url)}</p>
        {f.selector && <p className="font-mono text-[11px] text-body truncate" title={f.selector}>{f.selector}</p>}
      </td>
      {showFixedBy && <td className="text-ink whitespace-nowrap">{f.fixed_by || '—'}</td>}
      <td><StatusBadge fix={f} /></td>
      <td><PrBadge fix={f} /><WaitingNote fix={f} /></td>
      <td className="text-ink">{f.approved_by?.length ? f.approved_by.join(', ') : <span className="text-gray-500">—</span>}</td>
      <td className="text-ink whitespace-nowrap">
        {prStateOf(f) === 'merged' ? <>{formatDate(f.merged_at, false)}{f.merged_by && <p className="text-[11px] text-body">by {f.merged_by}</p>}</> : <span className="text-gray-500">—</span>}
      </td>
      <td className="text-body whitespace-nowrap">{formatDate(f.created_at)}</td>
    </tr>
  ));
}

function SiteHeader({ group, colSpan }) {
  const { summary: s } = group;
  const bar = [
    ['Merged', s.merged, 'bg-sage'],
    ['Waiting for approval', s.awaiting, 'bg-amber'],
    ['Verified, no PR / closed', s.verified - s.merged - s.awaiting, 'bg-teal-300'],
    ['Failed', s.failed, 'bg-coral'],
  ].filter(([, n]) => n > 0);
  return (
    <tr className="!bg-gray-50">
      <td colSpan={colSpan}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs font-semibold text-ink">{group.site}
            <span className="font-normal text-body"> · {s.total} fix{s.total !== 1 ? 'es' : ''}</span></p>
          <p className="text-[11px] text-body">
            <b className="text-sage-700">{s.merged}</b> merged · <b className="text-amber-800">{s.awaiting}</b> waiting for approval
            · <b className="text-ink">{s.verified}</b> verified · <b className="text-coral-700">{s.failed}</b> failed
          </p>
        </div>
        <div className="flex h-1.5 mt-2 rounded-full overflow-hidden gap-[2px] bg-gray-100" role="img"
          aria-label={bar.map(([l, n]) => `${n} ${l}`).join(', ')}>
          {bar.map(([label, n, cls]) => <span key={label} className={cls} style={{ width: `${(n / s.total) * 100}%` }} />)}
        </div>
      </td>
    </tr>
  );
}

// picked (Approver only): { ids: Set, toggle(fix), toggleAll(fixes) } — checkboxes for bulk decisions.
export default function FixTable({ fixes, sort, onSort, grouped, onOpen, selectedId, showFixedBy = false, picked = null }) {
  const columns = COLUMNS.filter(([key]) => showFixedBy || key !== 'fixedBy');
  const reviewable = picked ? fixes.filter(isReviewable) : [];
  const allPicked = reviewable.length > 0 && reviewable.every(f => picked.ids.has(f.id));
  const header = (
    <thead>
      <tr>
        {picked && (
          <th scope="col" className="w-8">
            <input type="checkbox" className="accent-teal w-4 h-4 cursor-pointer" checked={allPicked} disabled={!reviewable.length}
              onChange={() => picked.toggleAll(reviewable)} aria-label="Select every fix waiting for approval" />
          </th>
        )}
        {columns.map(([key, label]) => {
          const active = sort.key === key;
          const Icon = active && sort.dir === 'asc' ? ChevronUp : ChevronDown;
          return (
            <th key={key} scope="col" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
              className="whitespace-nowrap">
              <button type="button" onClick={() => onSort(key)} className="inline-flex items-center gap-1 p-0 text-[11px] font-semibold uppercase tracking-wide text-body hover:text-ink">
                {label} <Icon size={11} className={active ? 'text-ink' : 'text-gray-300'} aria-hidden="true" />
              </button>
            </th>
          );
        })}
      </tr>
    </thead>
  );
  return (
    <div className="bg-white rounded-xl border border-solid border-gray-200/80 shadow-soft overflow-x-auto">
      <table className="table-base min-w-[820px]">
        <caption className="sr-only">Auto-Fix attempts — select a row for full details</caption>
        {header}
        <tbody>
          {grouped
            ? groupBySite(fixes).map(g => [
                <SiteHeader key={`h-${g.site}`} group={g} colSpan={columns.length + (picked ? 1 : 0)} />,
                <Rows key={`r-${g.site}`} fixes={g.fixes} onOpen={onOpen} selectedId={selectedId} showFixedBy={showFixedBy} picked={picked} />,
              ])
            : <Rows fixes={fixes} onOpen={onOpen} selectedId={selectedId} showFixedBy={showFixedBy} picked={picked} />}
        </tbody>
      </table>
    </div>
  );
}

