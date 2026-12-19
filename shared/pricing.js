import { MEMBERSHIP_CENTS, TIERS } from './constants.js';
import { toCents } from './money.js';

const PRICE_FIELD = {
  retail: 'retailPrice',
  affiliate: 'affiliatePrice',
  influencer: 'influencerPrice',
  loyalty: 'loyaltyPrice',
};

const SKU_FIELD = {
  retail: 'skuRetail',
  affiliate: 'skuAffiliate',
  influencer: 'skuInfluencer',
  loyalty: 'skuLoyalty',
};

export function listPrice(item, tier) {
  if (!item || !PRICE_FIELD[tier]) return null;
  const cents = toCents(item[PRICE_FIELD[tier]]);
  if (cents == null) return null;
  return cents / 100;
}

export function skuFor(item, tier) {
  if (!item) return '';
  return item[SKU_FIELD[tier]] || item.skuAffiliate || item.skuRetail || item.skuInfluencer || item.skuLoyalty || '';
}

export function tierFallbacks(item, tier) {
  return TIERS
    .filter((entry) => entry.id !== tier)
    .map((entry) => ({ tier: entry.id, label: entry.short, price: listPrice(item, entry.id) }))
    .filter((entry) => entry.price != null);
}

function roundMeasure(value) {
  return Math.round(value * 100) / 100;
}

export function summarize(lines, includeMembership) {
  let subtotal = 0;
  let pv = 0;
  let gv = 0;
  let bv = 0;
  let count = 0;
  let hasPack = false;
  let needsPrice = false;
  let pvKnown = false;

  for (const line of lines || []) {
    const qty = Number(line.qty) || 0;
    count += qty;
    if (line.category === 'starter_pack' && qty > 0) hasPack = true;
    const cents = toCents(line.unitPrice);
    if (cents == null) needsPrice = true;
    else subtotal += cents * qty;
    if (line.pv != null && line.pv !== '') {
      pvKnown = true;
      pv += Number(line.pv) * qty;
    }
    if (line.gv != null && line.gv !== '') gv += Number(line.gv) * qty;
    if (line.bv != null && line.bv !== '') bv += Number(line.bv) * qty;
  }

  const membership = includeMembership && hasPack ? MEMBERSHIP_CENTS : 0;
  return {
    itemCount: count,
    subtotal: subtotal / 100,
    membership: membership / 100,
    total: (subtotal + membership) / 100,
    totalPv: roundMeasure(pv),
    totalGv: roundMeasure(gv),
    totalBv: roundMeasure(bv),
    hasPack,
    needsPrice,
    pvKnown,
  };
}
