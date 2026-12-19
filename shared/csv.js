import { categoryLabel, paymentLabel, paymentStatusLabel, tierLabel } from './constants.js';
import { formatDay } from './dates.js';
import { formatAddress } from './text.js';

export const CSV_HEADERS = [
  'Order #',
  'Date',
  'Rep Name',
  'Customer Name',
  'Phone',
  'Email',
  'Address',
  'Payment Method',
  'Check #',
  'Payment Status',
  'Price Tier',
  'Item Category',
  'Item Name',
  'Qty',
  'Unit Price',
  'Line Total',
  'PV',
  'Membership Fee',
  'Order Total',
  'Notes',
];

function csvText(value) {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function csvNumber(value) {
  if (value == null || value === '') return '""';
  const number = Number(value);
  if (!Number.isFinite(number)) return '""';
  return `"${number.toFixed(2)}"`;
}

export function ordersToCsv(orders) {
  const lines = [CSV_HEADERS.map(csvText).join(',')];
  for (const order of orders) {
    const shared = [
      order.orderNumber,
      formatDay(order.createdAt),
      order.repName,
      order.customerName,
      order.customerPhone,
      order.customerEmail || '',
      formatAddress(order),
      paymentLabel(order.paymentMethod),
      order.paymentMethod === 'check' ? (order.checkNumber || '') : (order.checkNumber || ''),
      paymentStatusLabel(order.paymentStatus),
      tierLabel(order.priceTier),
    ];
    for (const line of order.lines) {
      const row = [
        ...shared.map(csvText),
        csvText(categoryLabel(line.category)),
        csvText(line.name),
        csvText(line.qty),
        csvNumber(line.unitPrice),
        csvNumber(line.lineTotal),
        line.linePv == null || line.linePv === '' ? '""' : csvText(line.linePv),
        csvNumber(order.membershipFee),
        csvNumber(order.total),
        csvText(order.notes || ''),
      ];
      lines.push(row.join(','));
    }
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
