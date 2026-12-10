import { Check } from 'lucide-react';

function ActiveCard({ mod, selected, onSelect }) {
  const Icon = mod.icon;
  return (
    <button
      type="button"
      onClick={() => onSelect(mod.id)}
      aria-pressed={selected}
      className={`group relative w-full flex items-start gap-3 p-3 rounded-xl border text-left transition-[border-color,background-color,box-shadow,transform] duration-150 active:scale-[0.99] ${
        selected ? 'border-teal bg-teal/[0.05] shadow-soft' : 'border-gray-200 bg-white hover:border-teal/40 hover:bg-gray-50'
      }`}
    >
      <span className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${selected ? 'bg-teal text-white' : 'bg-iris-100 text-iris-700'}`}>
        <Icon size={15} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 pr-6">
        <span className="block text-sm font-semibold text-ink">{mod.label}</span>
        <span className="block text-xs text-body leading-snug">{mod.description}</span>
      </span>
      <span
        aria-hidden="true"
        className={`absolute top-3 right-3 w-4 h-4 rounded-full border flex items-center justify-center ${selected ? 'bg-teal border-teal' : 'border-gray-300 bg-white group-hover:border-teal/50'}`}
      >
        {selected && <Check size={10} className="text-white" strokeWidth={3} />}
      </span>
    </button>
  );
}

function PlannedCard({ mod }) {
  const Icon = mod.icon;
  return (
    <div className="flex items-start gap-3 p-3 rounded-xl border border-dashed border-gray-200 bg-gray-50/60">
      <span className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
        <Icon size={15} className="text-gray-500" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-gray-500 m-0 flex items-center gap-2">
          {mod.label}
          <span className="text-[11px] font-semibold uppercase tracking-wide bg-gray-100 text-gray-500 px-1.5 py-px rounded-full">Soon</span>
        </p>
        <p className="text-xs text-gray-500 m-0 leading-snug line-clamp-2">{mod.description}</p>
      </div>
    </div>
  );
}

export default function ModuleSelector({ modules, activeModuleId, onSelect }) {
  const active = modules.filter((m) => m.status === 'active');
  const planned = modules.filter((m) => m.status === 'planned');

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-body mb-2">Available now</p>
        <div className="grid sm:grid-cols-2 gap-2.5">
          {active.map((mod) => (
            <ActiveCard key={mod.id} mod={mod} selected={activeModuleId === mod.id} onSelect={onSelect} />
          ))}
        </div>
      </div>

      {planned.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-body mb-2">Coming soon</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {planned.map((mod) => <PlannedCard key={mod.id} mod={mod} />)}
          </div>
        </div>
      )}
    </div>
  );
}
