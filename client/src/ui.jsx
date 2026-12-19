import { statusLabel } from '@shared/constants.js';

export function Logo({ size = 42 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="18" fill="#124e32" />
      <path d="M32 8c2.2 11 9 17.2 20 19.2C41 29.4 34.2 35.6 32 47c-2.2-11.4-9-17.6-20-19.8C23 25.2 29.8 19 32 8z" fill="#e7f4eb" />
      <path d="M32 24c.8 4 3.2 6.2 7.2 7-4 .8-6.4 3-7.2 7-.8-4-3.2-6.2-7.2-7 4-.8 6.4-3 7.2-7z" fill="#f4efe6" />
    </svg>
  );
}

export function StatusBadge({ status }) {
  return <span className={`badge status-${status}`}>{statusLabel(status)}</span>;
}

export function MembershipToggle({ checked, onChange, testId, compact = false }) {
  return (
    <label className={compact ? 'switch compact' : 'switch'}>
      <input
        type="checkbox"
        checked={checked}
        data-testid={testId}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="switch-copy">
        <strong>{compact ? '$29.99 Preferred Member fee' : 'Include $29.99 annual Preferred Member fee'}</strong>
        {compact ? null : (
          <small>Not included in the starter pack price. Uncheck this if the customer is already a Preferred Member.</small>
        )}
      </span>
    </label>
  );
}

export function Icon({ name }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (name === 'new') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M12 5v14M5 12h14" /></svg>
    );
  }
  if (name === 'orders') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M6 4h12v16H6zM9 8h6M9 12h6M9 16h4" /></svg>
    );
  }
  if (name === 'send') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M4 12h12M12 6l6 6-6 6" /></svg>
    );
  }
  if (name === 'catalog') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M5 5h6v6H5zM13 5h6v6h-6zM5 13h6v6H5zM13 13h6v6h-6z" /></svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle {...common} cx="12" cy="12" r="3" /><path {...common} d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" /></svg>
  );
}
