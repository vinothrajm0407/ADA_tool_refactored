import React from 'react';

const colorClasses = {
  teal:'bg-teal/10 text-teal-800',
  coral:'bg-coral/10 text-coral-700',
  amber:'bg-amber/10 text-amber-800',
  sage:'bg-sage/10 text-sage-700',
  terracotta:'bg-terracotta/10 text-terracotta-700',
};

// Compact stat tile: icon, label, number and an optional hint on one row.
export function MetricCard({ title, value, trend, icon: Icon, color = 'teal', loading = false }) {
  const tone = colorClasses[color] || colorClasses.teal;

  if (loading) {
    return (
      <div className="card px-3 py-2.5 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-gray-100 animate-pulse flex-shrink-0"/>
        <div className="flex-1 space-y-1.5">
          <div className="h-3 bg-gray-100 rounded animate-pulse w-2/3"/>
          <div className="h-5 bg-gray-100 rounded animate-pulse w-1/3"/>
        </div>
      </div>
    );
  }

  return (
    <div className="card px-3 py-2.5 flex items-center gap-2.5">
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${tone}`}>
        {Icon && <Icon className="w-4 h-4" aria-hidden="true" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-body font-medium m-0 truncate">{title}</p>
        <div className="flex items-baseline gap-1.5 min-w-0">
          <span className="font-heading text-xl font-bold text-ink tabular-nums leading-tight">{value}</span>
          {trend && <span className="text-[11px] text-sage-700 truncate">{trend}</span>}
        </div>
      </div>
    </div>
  );
}

export default MetricCard;
