export default function PageHeader({ title, description, badge, actions, className = '' }) {
  return (
    <div className={`flex items-start justify-between gap-4 flex-wrap ${className}`}>
      <div>
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="font-heading font-semibold text-2xl text-ink m-0">{title}</h1>
          {badge}
        </div>
        {description && (
          <p className="text-sm text-body mt-0.5 mb-0">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
    </div>
  );
}
