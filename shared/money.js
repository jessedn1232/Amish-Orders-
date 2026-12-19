export function toCents(value) {
  if (value == null || value === '') return null;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(number)) return null;
  return Math.round(number * 100);
}

export function fromCents(cents) {
  if (cents == null) return null;
  return cents / 100;
}

export function money(value) {
  const cents = toCents(value);
  if (cents == null) return null;
  return cents / 100;
}

export function formatMoney(value) {
  const cents = toCents(value);
  if (cents == null) return '—';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function formatPv(value) {
  if (value == null || value === '') return '—';
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  const rounded = Math.round(number * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}
