export default function Toggle({ id, checked, onChange, disabled, ariaLabelledBy, ariaLabel }) {
  return (
    <label
      htmlFor={id}
      className={`relative inline-flex items-center flex-shrink-0 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <input
        id={id}
        type="checkbox"
        className="sr-only peer"
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-labelledby={ariaLabelledBy}
        aria-label={ariaLabelledBy ? undefined : ariaLabel}
      />
      <div
        className={[
          'relative w-11 h-6 rounded-full transition-all duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-teal/40 peer-focus-visible:ring-offset-2',
          checked
            ? 'bg-teal shadow-[0_0_0_2px_rgba(15,118,110,0.25)]'
            : 'bg-[#76808d] shadow-[inset_0_1px_3px_rgba(0,0,0,0.18)]',
        ].join(' ')}
      >
        <div
          className={[
            'absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform duration-200',
            checked ? 'translate-x-5' : 'translate-x-0',
          ].join(' ')}
        />
      </div>
    </label>
  );
}

/** Compact option row: label + one-line hint on the left, toggle on the right.
    `title` holds the full explanation (shown on hover); `children` renders
    under the row (e.g. login fields once switched on). */
export function OptionRow({ id, label, hint, title, checked, onChange, disabled, className = '', children }) {
  return (
    <div className={`px-3 py-2 rounded-lg border border-solid border-gray-200 bg-white min-w-0 ${className}`}>
      <div className="flex items-center justify-between gap-3" title={title}>
        <div className="min-w-0">
          <p id={`${id}-label`} className="text-xs font-semibold text-ink m-0">{label}</p>
          {hint && <p className="text-xs text-body mt-0.5 mb-0 truncate">{hint}</p>}
        </div>
        <Toggle id={id} checked={checked} onChange={onChange} disabled={disabled} ariaLabelledBy={`${id}-label`} />
      </div>
      {children}
    </div>
  );
}
