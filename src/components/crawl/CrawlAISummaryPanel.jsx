import { apiFetch } from '../../utils/api';
import { useState, useEffect } from 'react';
import { Sparkles, ChevronRight, AlertCircle, RefreshCw } from 'lucide-react';

function SectionBlock({ title, items, bulletColor = 'bg-teal' }) {
  if (!items || items.length === 0) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-body mb-2">
        {title}
      </p>
      <ul className="space-y-1.5">
        {items.map((item, i) => (
          <li key={i} className="flex items-start gap-2 text-xs text-ink leading-relaxed">
            <span className={`mt-1.5 flex-shrink-0 w-1.5 h-1.5 rounded-full ${bulletColor}`} />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function CrawlAISummaryPanel({ crawlId, isComplete }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!crawlId || !isComplete) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch(`/api/crawl/${crawlId}/summary`)
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json.ok && json.available && json.summary) {
          setData(json.summary);
        } else if (json.ok && !json.available) {
          setData(null); // AI not configured — hide panel
        } else {
          setError(json.error || "Couldn't load the AI summary. Try again in a moment.");
        }
      })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [crawlId, isComplete]);

  if (!isComplete) return null;
  if (!loading && !data && !error) return null; // AI not enabled

  if (error) {
    return (
      <div className="card p-3 flex items-center gap-2 text-xs text-body">
        <AlertCircle size={14} className="text-amber-800 flex-shrink-0" aria-hidden="true" />
        AI summary unavailable: {error}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="card p-4" role="status" aria-label="Loading AI summary">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles size={15} className="text-teal animate-pulse" />
          <div className="h-3 w-32 bg-gray-100 rounded animate-pulse"/>
        </div>
        <div className="space-y-2">
          {[120, 80, 160, 100].map((w, i) => (
            <div key={i} className="h-3 bg-gray-100 rounded animate-pulse"style={{ width: w }} />
          ))}
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <section className="card overflow-hidden border-iris-200" aria-label="AI accessibility summary">
      {/* Header */}
      <button
        type="button"
        aria-expanded={!collapsed}
        className="w-full px-4 h-11 border-0 border-b border-solid border-gray-100 flex items-center justify-between bg-gradient-to-r from-iris-50 to-transparent hover:bg-gray-50 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal/40"
        onClick={() => setCollapsed((v) => !v)}
      >
        <span className="flex items-center gap-2">
          <Sparkles size={15} className="text-iris-700 flex-shrink-0" aria-hidden="true" />
          <span className="font-heading font-semibold text-sm text-ink">
            AI Accessibility Summary
          </span>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-iris-100 text-iris-800 font-semibold">
            Claude
          </span>
        </span>
        <ChevronRight
          size={15}
          aria-hidden="true"
          className={`text-body transition-transform ${collapsed ? '' : 'rotate-90'}`}
        />
      </button>

      {!collapsed && (
        <div className="p-4 space-y-4">
          {/* Overall health */}
          {data.overall_health && (
            <div className="bg-iris-50 rounded-lg px-3 py-2.5">
              <p className="text-sm text-ink leading-relaxed m-0">
                {data.overall_health}
              </p>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            <SectionBlock
              title="Major Risks"
              items={data.major_risks}
              bulletColor="bg-coral"
            />
            <SectionBlock
              title="Most Affected Areas"
              items={data.most_affected_areas}
              bulletColor="bg-amber"
            />
            <SectionBlock
              title="Positive Findings"
              items={data.positive_findings}
              bulletColor="bg-sage"
            />
            <SectionBlock
              title="Recommended Priorities"
              items={data.recommended_priorities}
              bulletColor="bg-teal"
            />
          </div>

          <p className="text-[11px] text-body pt-2 mb-0 border-0 border-t border-solid border-gray-100">
            Generated by Claude · Based on axe-core scan results · Not a substitute for manual accessibility review
          </p>
        </div>
      )}
    </section>
  );
}
