import { apiFetch } from '../../utils/api';
import { useState, useEffect } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';

function DeltaBadge({ delta, invert = false }) {
  const isPositive = delta > 0;
  const isGood = invert ? !isPositive : isPositive;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold flex-shrink-0 ${isGood ? 'text-sage' : 'text-coral-700'}`}>
      {isGood ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
      {isPositive ? '+' : ''}{delta}
    </span>
  );
}

function TrendsTable({ title, pages, icon: Icon, iconClass, emptyMsg, deltaKey = 'violation_delta', invertGood = false }) {
  if (pages.length === 0) {
    return (
      <div className="card">
        <div className="px-3 h-9 border-0 border-b border-solid border-gray-100 flex items-center gap-2">
          <Icon size={14} className={iconClass} aria-hidden="true" />
          <h3 className="font-heading font-semibold text-sm text-ink m-0">{title}</h3>
        </div>
        <p className="px-3 py-3 text-xs text-body m-0">{emptyMsg}</p>
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="px-3 h-9 border-0 border-b border-solid border-gray-100 flex items-center gap-2">
        <Icon size={14} className={iconClass} aria-hidden="true" />
        <h3 className="font-heading font-semibold text-sm text-ink m-0">{title}</h3>
        <span className="ml-auto text-xs text-body">{pages.length}</span>
      </div>
      <div className="divide-y divide-gray-100">
        {pages.map((page, i) => (
          <div key={i} className="px-3 py-2 flex items-center gap-2">
            <span className="text-[11px] text-body w-4 flex-shrink-0 tabular-nums">{i + 1}</span>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-ink truncate m-0" title={page.url}>
                {page.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 50) || '/'}
              </p>
              <p className="text-[11px] text-body mt-0.5 mb-0">
                Violations: {page.prev_violations} → <strong className={page.violation_delta < 0 ? 'text-sage-700' : 'text-coral-700'}>{page.curr_violations}</strong>
                {' '}· Pass rate: {page.prev_pass_rate}% → {page.curr_pass_rate}%
              </p>
            </div>
            <DeltaBadge delta={page[deltaKey]} invert={invertGood} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PageTrendsPanel({ crawlId, isComplete }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!crawlId || !isComplete) return;
    let cancelled = false;
    setLoading(true);
    apiFetch(`/api/crawl/${crawlId}/page-trends`)
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json.ok) setData(json);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [crawlId, isComplete]);

  if (!isComplete) return null;
  if (!loading && (!data || !data.has_comparison)) return null;

  if (loading) {
    return (
      <div className="space-y-3" aria-hidden="true">
        {[1, 2].map((i) => (
          <div key={i} className="card p-3 space-y-2">
            <div className="h-3 w-40 bg-gray-100 rounded animate-pulse"/>
            {[1, 2, 3].map((j) => <div key={j} className="h-10 bg-gray-50 rounded-xl animate-pulse"/>)}
          </div>
        ))}
      </div>
    );
  }

  const improved = data?.most_improved || [];
  const regressed = data?.most_regressed || [];

  if (improved.length === 0 && regressed.length === 0) return null;

  return (
    <div className="space-y-3">
      <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-body m-0">
        <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
        Page trends vs previous crawl
      </h2>
      <div className="space-y-3">
        <TrendsTable
          title="Most regressed pages"
          pages={regressed}
          icon={TrendingDown}
          iconClass="text-coral-700"
          emptyMsg="No pages regressed since last crawl."
          deltaKey="violation_delta"
          invertGood
        />
        <TrendsTable
          title="Most improved pages"
          pages={improved}
          icon={TrendingUp}
          iconClass="text-sage"
          emptyMsg="No improvements detected since last crawl."
          deltaKey="violation_delta"
          invertGood
        />
      </div>
    </div>
  );
}
