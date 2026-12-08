import { apiFetch } from '../../utils/api';
import { useState, useEffect } from 'react';
import { AlertTriangle, TrendingDown, TrendingUp, Plus } from 'lucide-react';
import { formatUrl } from '../../utils/format';

function DeltaChip({ delta, good = false }) {
  const cls = good
    ? 'bg-sage/10 text-sage-700'
    : 'bg-coral/10 text-coral-700';
  return (
    <span className={`text-[11px] font-bold tabular-nums px-2 h-5 inline-flex items-center rounded-full flex-shrink-0 ${cls}`}>
      {delta > 0 ? '+' : ''}{delta}
    </span>
  );
}

function CardHeader({ icon: Icon, iconClass, title, badge }) {
  return (
    <div className="px-4 h-10 border-0 border-b border-solid border-gray-100 flex items-center gap-2">
      <Icon className={`w-4 h-4 flex-shrink-0 ${iconClass}`} aria-hidden="true" />
      <h3 className="font-heading font-semibold text-sm text-ink m-0">{title}</h3>
      {badge != null && badge > 0 && (
        <span className="ml-auto text-xs font-semibold text-body">{badge}</span>
      )}
    </div>
  );
}

function RowSkeleton() {
  return (
    <div className="px-4 py-3 space-y-1.5">
      <div className="h-3 bg-gray-100 rounded animate-pulse w-40"/>
      <div className="h-2.5 bg-gray-100 rounded animate-pulse w-24"/>
    </div>
  );
}

// One titled group in the compact (sidebar) layout.
function Group({ title, count, children }) {
  return (
    <div className="mt-3 first:mt-0">
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-body m-0 mb-0.5 flex items-center gap-1.5">
        {title}
        {count > 0 && <span className="text-gray-500 normal-case tracking-normal font-semibold">{count}</span>}
      </h3>
      {children}
    </div>
  );
}

function Row({ url, detail, chip }) {
  return (
    <li className="flex items-center justify-between gap-2 py-1">
      <div className="min-w-0">
        <p className="text-xs font-medium text-ink truncate m-0" title={url}>{formatUrl(url)}</p>
        {detail && <p className="text-[11px] text-body m-0">{detail}</p>}
      </div>
      {chip}
    </li>
  );
}

// `compact`: the crawl page's "Changes" sidebar tab; otherwise the wide
// two-column layout.
export default function CrawlRegressionPanel({ crawlId, isComplete, compact = false }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!crawlId || !isComplete) return;
    let cancelled = false;
    setLoading(true);
    apiFetch(`/api/crawl/${crawlId}/regressions`)
      .then(r => r.json())
      .then(json => {
        if (!cancelled && json.ok) setData(json);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [crawlId, isComplete]);

  if (!isComplete) return null;
  if (!loading && (!data || !data.has_comparison)) {
    return compact
      ? <p className="text-xs text-body m-0 py-2">Nothing to compare yet. Changes show here once this site has been crawled at least twice.</p>
      : null;
  }

  const regressions = data?.regressions ?? [];
  const improvements = data?.improvements ?? [];
  const newPages = data?.new_pages ?? [];

  if (compact) {
    if (loading) {
      return (
        <div className="space-y-2.5 py-1" aria-hidden="true">
          {[0, 1, 2].map(i => <div key={i} className="h-4 rounded bg-gray-100 animate-pulse" />)}
        </div>
      );
    }
    return (
      <div>
        <Group title="Needs attention" count={regressions.length}>
          {regressions.length === 0 ? (
            <p className="flex items-center gap-1.5 text-xs text-body m-0 py-1">
              <TrendingUp size={13} className="text-sage" aria-hidden="true" /> No regressions. Every page is stable or better.
            </p>
          ) : (
            <ul className="list-none m-0 p-0">
              {regressions.slice(0, 7).map((item, idx) => (
                <Row key={idx} url={item.url}
                  detail={<><span className="text-coral-700 font-semibold">{item.current_violations}</span> violations, was {item.previous_violations}</>}
                  chip={<DeltaChip delta={item.delta} />} />
              ))}
            </ul>
          )}
        </Group>
        {improvements.length > 0 && (
          <Group title="Improved" count={improvements.length}>
            <ul className="list-none m-0 p-0">
              {improvements.slice(0, 5).map((item, idx) => (
                <Row key={idx} url={item.url}
                  detail={<><span className="text-sage-700 font-semibold">{item.current_violations}</span> now, was {item.previous_violations}</>}
                  chip={<DeltaChip delta={item.delta} good />} />
              ))}
            </ul>
          </Group>
        )}
        {newPages.length > 0 && (
          <Group title="New pages" count={newPages.length}>
            <ul className="list-none m-0 p-0">
              {newPages.slice(0, 5).map((item, idx) => (
                <Row key={idx} url={item.url}
                  chip={item.violations > 0 ? <span className="text-xs font-semibold text-coral-700 flex-shrink-0">{item.violations} issue{item.violations !== 1 ? 's' : ''}</span> : null} />
              ))}
            </ul>
          </Group>
        )}
      </div>
    );
  }

  const cardBase = 'card overflow-hidden';

  return (
    <div className="grid lg:grid-cols-2 gap-3">

      {/* Needs Attention — regressions */}
      <div className={cardBase}>
        <CardHeader icon={AlertTriangle} iconClass="text-coral-700" title="Needs attention" />

        {loading ? (
          <div className="divide-y divide-gray-100">
            <RowSkeleton /><RowSkeleton /><RowSkeleton />
          </div>
        ) : regressions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 px-4 text-center">
            <div className="w-9 h-9 rounded-full bg-sage/10 flex items-center justify-center mb-2">
              <TrendingUp className="w-4 h-4 text-sage" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-ink m-0">No regressions</p>
            <p className="text-xs text-body mt-1 mb-0">
              All pages stable or improved vs previous crawl
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {regressions.slice(0, 7).map((item, idx) => (
              <div key={idx} className="px-4 py-2.5 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink truncate m-0" title={item.url}>
                    {formatUrl(item.url)}
                  </p>
                  <p className="text-[11px] text-body mt-0.5 mb-0">
                    <span className="text-coral-700 font-semibold">{item.current_violations}</span>
                    {' violations · was '}
                    <span>{item.previous_violations}</span>
                  </p>
                </div>
                <DeltaChip delta={item.delta} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Improvements + New Pages */}
      <div className="space-y-3">

        <div className={cardBase}>
          <CardHeader icon={TrendingDown} iconClass="text-sage" title="Improvements" badge={improvements.length} />
          {loading ? (
            <div className="divide-y divide-gray-100">
              <RowSkeleton /><RowSkeleton />
            </div>
          ) : improvements.length === 0 ? (
            <p className="px-4 py-3 text-xs text-body m-0">
              No improvements detected vs previous crawl
            </p>
          ) : (
            <div className="divide-y divide-gray-100">
              {improvements.slice(0, 5).map((item, idx) => (
                <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink truncate m-0" title={item.url}>
                      {formatUrl(item.url)}
                    </p>
                    <p className="text-[11px] text-body mt-0.5 mb-0">
                      <span className="text-sage-700 font-semibold">{item.current_violations}</span>
                      {' · was '}{item.previous_violations}
                    </p>
                  </div>
                  <DeltaChip delta={item.delta} good />
                </div>
              ))}
            </div>
          )}
        </div>

        {!loading && newPages.length > 0 && (
          <div className={cardBase}>
            <CardHeader icon={Plus} iconClass="text-teal" title="New pages" badge={newPages.length} />
            <div className="divide-y divide-gray-100">
              {newPages.slice(0, 5).map((item, idx) => (
                <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-ink truncate m-0" title={item.url}>
                    {formatUrl(item.url)}
                  </p>
                  {item.violations > 0 && (
                    <span className="text-xs font-semibold text-coral-700 flex-shrink-0">
                      {item.violations} issue{item.violations !== 1 ? 's' : ''}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
