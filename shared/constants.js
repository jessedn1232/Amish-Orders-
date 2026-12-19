export const MEMBERSHIP_FEE = 29.99;
export const MEMBERSHIP_CENTS = 2999;

export const TIERS = [
  { id: 'retail', label: 'Retail (Customer)', short: 'Retail', hint: 'Customer price' },
  { id: 'affiliate', label: 'Affiliate (Preferred Member)', short: 'Affiliate', hint: 'Preferred Member price' },
  { id: 'influencer', label: 'Influencer', short: 'Influencer', hint: 'Influencer price' },
  { id: 'loyalty', label: 'Loyalty', short: 'Loyalty', hint: 'Loyalty price' },
];

export const CATEGORIES = [
  { id: 'product', label: 'Single Products', short: 'Products' },
  { id: 'starter_pack', label: 'Starter Packs', short: 'Packs' },
  { id: 'bundle', label: 'Bundles', short: 'Bundles' },
];

export const STATUSES = [
  { id: 'draft', label: 'Draft' },
  { id: 'ready', label: 'Ready for Corporate' },
  { id: 'sent', label: 'Sent to Corporate' },
  { id: 'processed', label: 'Processed' },
];

export const PAYMENT_METHODS = [
  { id: 'check', label: 'Check' },
  { id: 'cash', label: 'Cash' },
  { id: 'money_order', label: 'Money Order' },
  { id: 'card_on_file', label: 'Card on File' },
  { id: 'other', label: 'Other' },
];

export const STATES = [
  ['AL', 'Alabama'],
  ['AK', 'Alaska'],
  ['AZ', 'Arizona'],
  ['AR', 'Arkansas'],
  ['CA', 'California'],
  ['CO', 'Colorado'],
  ['CT', 'Connecticut'],
  ['DE', 'Delaware'],
  ['DC', 'District of Columbia'],
  ['FL', 'Florida'],
  ['GA', 'Georgia'],
  ['HI', 'Hawaii'],
  ['ID', 'Idaho'],
  ['IL', 'Illinois'],
  ['IN', 'Indiana'],
  ['IA', 'Iowa'],
  ['KS', 'Kansas'],
  ['KY', 'Kentucky'],
  ['LA', 'Louisiana'],
  ['ME', 'Maine'],
  ['MD', 'Maryland'],
  ['MA', 'Massachusetts'],
  ['MI', 'Michigan'],
  ['MN', 'Minnesota'],
  ['MS', 'Mississippi'],
  ['MO', 'Missouri'],
  ['MT', 'Montana'],
  ['NE', 'Nebraska'],
  ['NV', 'Nevada'],
  ['NH', 'New Hampshire'],
  ['NJ', 'New Jersey'],
  ['NM', 'New Mexico'],
  ['NY', 'New York'],
  ['NC', 'North Carolina'],
  ['ND', 'North Dakota'],
  ['OH', 'Ohio'],
  ['OK', 'Oklahoma'],
  ['OR', 'Oregon'],
  ['PA', 'Pennsylvania'],
  ['RI', 'Rhode Island'],
  ['SC', 'South Carolina'],
  ['SD', 'South Dakota'],
  ['TN', 'Tennessee'],
  ['TX', 'Texas'],
  ['UT', 'Utah'],
  ['VT', 'Vermont'],
  ['VA', 'Virginia'],
  ['WA', 'Washington'],
  ['WV', 'West Virginia'],
  ['WI', 'Wisconsin'],
  ['WY', 'Wyoming'],
].map(([code, name]) => ({ code, name }));

export function tierLabel(id) {
  return TIERS.find((tier) => tier.id === id)?.label || id;
}

export function categoryLabel(id) {
  if (id === 'product') return 'Single Product';
  if (id === 'starter_pack') return 'Starter Pack';
  if (id === 'bundle') return 'Bundle';
  return id;
}

export function paymentLabel(id) {
  return PAYMENT_METHODS.find((method) => method.id === id)?.label || id;
}

export function paymentStatusLabel(id) {
  if (id === 'paid') return 'Paid';
  if (id === 'pending') return 'Pending';
  return id;
}

export function statusLabel(id) {
  return STATUSES.find((status) => status.id === id)?.label || id;
}
