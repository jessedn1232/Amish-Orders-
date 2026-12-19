export function formatAddress(order) {
  const region = [order.shipState, order.shipZip].filter(Boolean).join(' ');
  const city = [order.shipCity, region].filter(Boolean).join(', ');
  return [order.shipStreet, city].filter(Boolean).join(', ');
}

export function formatContents(contents) {
  return (contents || []).map((row) => `${row.item} x ${row.qty}`).join('\n');
}

export function contentsSummary(contents) {
  return (contents || []).map((row) => `${row.item} x${row.qty}`).join(', ');
}

export function parseContents(text) {
  const rows = [];
  for (const raw of String(text || '').split(/\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = line.match(/^(.*?)(?:\s+x\s*|\s*×\s*)(\d+)\s*$/i);
    if (match && match[1].trim()) rows.push({ item: match[1].trim(), qty: Number(match[2]) });
    else rows.push({ item: line, qty: 1 });
  }
  return rows;
}

export function itemHaystack(item) {
  const bits = [
    item.name,
    item.code,
    item.handle,
    item.skuRetail,
    item.skuAffiliate,
    item.skuInfluencer,
    item.skuLoyalty,
    item.priceNote,
  ];
  for (const row of item.contents || []) bits.push(row.item);
  return bits.filter(Boolean).join(' ').toLowerCase();
}
