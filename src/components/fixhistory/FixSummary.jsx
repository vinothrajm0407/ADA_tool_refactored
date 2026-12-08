import { useMemo } from 'react';
import { Wrench, CheckCircle2, XCircle, Clock, ThumbsUp, GitMerge, Timer } from 'lucide-react';
import { summarize } from './fixHistoryUtils';

function Tile({ icon: Icon, tone, label, value, note }) {
  return (
    <div className="card px-3 py-2.5 flex items-center gap-3 min-w-0">
      <span className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${tone}`}>
        <Icon size={17} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="font-heading font-bold text-xl text-ink leading-none m-0 tabular-nums">{value}</p>
        <p className="text-xs text-body mt-1 mb-0 truncate" title={label}>{label}</p>
        {note && <p className="text-[11px] text-gray-500 m-0 truncate" title={note}>{note}</p>}
      </div>
    </div>
  );
}

export default function FixSummary({ fixes }) {
  const s = useMemo(() => summarize(fixes), [fixes]);
  const pct = n => (s.total ? `${Math.round((n / s.total) * 100)}%` : '');
  return (
    <section aria-label="Fix summary" className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
      <Tile icon={Wrench} tone="bg-teal/10 text-teal" label="Total fixes" value={s.total} note="Auto-Fix attempts" />
      <Tile icon={CheckCircle2} tone="bg-sage/10 text-sage-700" label="Verified" value={s.verified} note={pct(s.verified)} />
      <Tile icon={XCircle} tone="bg-coral/10 text-coral-700" label="Failed" value={s.failed} note={pct(s.failed)} />
      <Tile icon={Clock} tone="bg-amber/10 text-amber-800" label="Waiting for approval" value={s.awaiting} note="open PRs" />
      <Tile icon={ThumbsUp} tone="bg-iris-100 text-iris-700" label="Approved" value={s.approved} note="by a reviewer" />
      <Tile icon={GitMerge} tone="bg-sage/10 text-sage-700" label="Merged" value={s.merged} note={s.closed ? `${s.closed} closed unmerged` : 'into the repo'} />
      <Tile icon={Timer} tone="bg-gray-100 text-body" label="Avg days to merge" value={s.avgDaysToMerge === null ? '—' : s.avgDaysToMerge.toFixed(1)} note="fix → merged" />
    </section>
  );
}
