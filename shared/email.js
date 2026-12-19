import { categoryLabel, paymentLabel, paymentStatusLabel, statusLabel, tierLabel } from './constants.js';
import { formatWhen } from './dates.js';
import { formatMoney, formatPv } from './money.js';
import { contentsSummary, formatAddress } from './text.js';

function paymentLine(order) {
  const method = paymentLabel(order.paymentMethod);
  const check = order.paymentMethod === 'check' && order.checkNumber ? ` #${order.checkNumber}` : '';
  return `${method}${check} · ${paymentStatusLabel(order.paymentStatus)}`;
}

function itemBlock(line) {
  const bits = [
    categoryLabel(line.category),
    `Qty ${line.qty}`,
    `${formatMoney(line.unitPrice)} each`,
    `Line ${formatMoney(line.lineTotal)}`,
  ];
  if (line.linePv != null) bits.push(`PV ${formatPv(line.linePv)}`);
  if (line.gv != null) bits.push(`GV ${formatPv(Number(line.gv) * line.qty)}`);
  if (line.bv != null) bits.push(`BV ${formatPv(Number(line.bv) * line.qty)}`);
  if (line.sku) bits.push(`SKU ${line.sku}`);
  const rows = [`• ${line.name}`, `  ${bits.join(' · ')}`];
  if (line.scanner) rows.push('  Includes a scanner.');
  const included = contentsSummary(line.contents);
  if (included) rows.push(`  Includes: ${included}`);
  if (line.priceOverridden) {
    rows.push(line.listPrice == null
      ? '  Unit price was entered by the rep (no list price for this tier).'
      : `  Custom unit price (list price ${formatMoney(line.listPrice)}).`);
  }
  return rows.join('\n');
}

export function buildEmail(orders, to = '') {
  const subject = orders.length === 1
    ? `Amish Orders ${orders[0].orderNumber} — ${orders[0].customerName}`
    : `Amish Orders — ${orders.length} orders for processing`;

  const blocks = orders.map((order) => {
    const lines = [
      '============================================================',
      `ORDER ${order.orderNumber}`,
      `Status: ${statusLabel(order.status)}`,
      `Date: ${formatWhen(order.createdAt)}`,
      `Price tier: ${tierLabel(order.priceTier)}`,
      '',
      `Sales rep: ${order.repName}`,
      `Rep ID / phone: ${order.repContact || '—'}`,
      '',
      `Customer: ${order.customerName}`,
      `Phone: ${order.customerPhone}`,
      `Email: ${order.customerEmail || '—'}`,
      `Member / sponsor ID: ${order.memberId || '—'}`,
      `Ship to: ${formatAddress(order)}`,
      '',
      `Payment: ${paymentLine(order)}`,
      '',
      'Items',
      '------------------------------------------------------------',
      ...order.lines.map(itemBlock),
      '',
    ];
    if (order.membershipFee > 0) {
      lines.push(`Preferred Member membership (annual)    ${formatMoney(order.membershipFee)}`);
    }
    lines.push(
      `Order total                            ${formatMoney(order.total)}`,
      `Product PV                             ${formatPv(order.totalPv)}`,
    );
    if (order.totalGv) lines.push(`Pack GV                                ${formatPv(order.totalGv)}`);
    if (order.totalBv) lines.push(`Pack BV                                ${formatPv(order.totalBv)}`);
    lines.push('', `Notes: ${order.notes?.trim() ? order.notes.trim() : '—'}`);
    return lines.join('\n');
  });

  const body = [
    'VITAL HEALTH GLOBAL',
    'Amish Orders submission',
    '',
    'Please process the order(s) below.',
    `Prepared: ${formatWhen(new Date().toISOString())}`,
    `Orders in this message: ${orders.length}`,
    '',
    ...blocks,
    '============================================================',
    '',
    'Submitted from Amish Orders. Reply if a detail is missing.',
    '',
  ].join('\n');

  const text = `To: ${to || ''}\nSubject: ${subject}\n\n${body}`;
  return { to: to || '', subject, body, text };
}
