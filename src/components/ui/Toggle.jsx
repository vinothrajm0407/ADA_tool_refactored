// Compact switch: 30x18 track inside a 34x24 hit area.
export default function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onClick={() => onChange(!checked)}
      className="relative w-[34px] h-6 inline-flex items-center justify-center rounded-full border-0 bg-transparent p-0 flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 focus-visible:ring-offset-2"
    >
      <span className={`relative block w-[30px] h-[18px] rounded-full transition-colors ${checked ? 'bg-teal' : 'bg-[#76808d]'}`}>
        <span className={`absolute top-[3px] left-[3px] w-3 h-3 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-3' : ''}`} />
      </span>
    </button>
  );
}
