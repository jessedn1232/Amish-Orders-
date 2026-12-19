import { mapCatalog } from './db.js';
import { httpError } from './http.js';
import { toCents } from '../shared/money.js';
import { parseContents } from '../shared/text.js';

const CATEGORIES = new Set(['product', 'starter_pack', 'bundle']);

function optionalText(value, max, label) {
  const text = String(value || '').trim();
  if (text.length > max) throw httpError(400, `${label} is too long.`);
  return text;
}

function optionalPrice(value, label) {
  if (value == null || value === '') return null;
  const cents = toCents(value);
  if (cents == null) throw httpError(400, `Enter a valid ${label}, or leave it blank for N/A.`);
  if (cents < 0) throw httpError(400, `${label} cannot be negative.`);
  if (cents > 10_000_000) throw httpError(400, `${label} is too large.`);
  return cents;
}

function optionalMeasure(value, label) {
  if (value == null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 1_000_000) {
    throw httpError(400, `Enter a valid ${label}, or leave it blank.`);
  }
  return Math.round(number * 100) / 100;
}

function optionalCount(value, label) {
  if (value == null || value === '') return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 100_000) {
    throw httpError(400, `Enter a valid ${label}, or leave it blank.`);
  }
  return number;
}

function cleanContents(body) {
  let contents = body.contents;
  if ((!Array.isArray(contents) || contents.length === 0) && typeof body.contentsText === 'string') {
    contents = parseContents(body.contentsText);
  }
  if (!Array.isArray(contents)) contents = [];
  const clean = [];
  for (const row of contents) {
    const item = String(row?.item || '').trim();
    if (!item) continue;
    const qty = Number(row.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
      throw httpError(400, `Quantity for "${item}" in the contents list needs to be a whole number from 1 to 999.`);
    }
    if (item.length > 160) throw httpError(400, 'A contents item name is too long.');
    clean.push({ item, qty });
  }
  if (clean.length > 200) throw httpError(400, 'The contents list is too long.');
  return clean;
}

export function validateCatalog(body) {
  const category = String(body.category || '');
  if (!CATEGORIES.has(category)) throw httpError(400, 'Choose a category.');
  const name = optionalText(body.name, 180, 'Name');
  if (!name) throw httpError(400, 'Name is required.');
  return {
    category,
    name,
    code: optionalText(body.code, 20, 'Code') || null,
    handle: optionalText(body.handle, 180, 'Handle') || null,
    sku_retail: optionalText(body.skuRetail, 80, 'Retail SKU') || null,
    sku_affiliate: optionalText(body.skuAffiliate, 80, 'Affiliate SKU') || null,
    sku_influencer: optionalText(body.skuInfluencer, 80, 'Influencer SKU') || null,
    sku_loyalty: optionalText(body.skuLoyalty, 80, 'Loyalty SKU') || null,
    pv: optionalMeasure(body.pv, 'PV'),
    gv: optionalMeasure(body.gv, 'GV'),
    bv: optionalMeasure(body.bv, 'BV'),
    item_count: optionalCount(body.itemCount, 'item count'),
    scanner: body.scanner ? 1 : 0,
    affiliate_value_cents: optionalPrice(body.affiliateValue, 'affiliate value'),
    contents_json: JSON.stringify(cleanContents(body)),
    retail_cents: optionalPrice(body.retailPrice, 'retail price'),
    affiliate_cents: optionalPrice(body.affiliatePrice, 'affiliate price'),
    influencer_cents: optionalPrice(body.influencerPrice, 'influencer price'),
    loyalty_cents: optionalPrice(body.loyaltyPrice, 'loyalty price'),
    price_note: optionalText(body.priceNote, 500, 'Note') || null,
  };
}

export function listCatalog(db) {
  return db.prepare('SELECT * FROM catalog_items ORDER BY sort_order, id').all().map(mapCatalog);
}

export function createCatalogItem(db, body) {
  const row = validateCatalog(body);
  const now = new Date().toISOString();
  const max = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS max FROM catalog_items').get().max;
  const info = db.prepare(`
    INSERT INTO catalog_items (
      category, name, code, handle,
      sku_retail, sku_affiliate, sku_influencer, sku_loyalty,
      pv, gv, bv, item_count, scanner, affiliate_value_cents, contents_json,
      retail_cents, affiliate_cents, influencer_cents, loyalty_cents,
      price_note, active, sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `).run(
    row.category, row.name, row.code, row.handle,
    row.sku_retail, row.sku_affiliate, row.sku_influencer, row.sku_loyalty,
    row.pv, row.gv, row.bv, row.item_count, row.scanner, row.affiliate_value_cents, row.contents_json,
    row.retail_cents, row.affiliate_cents, row.influencer_cents, row.loyalty_cents,
    row.price_note, Number(max) + 1, now, now,
  );
  return mapCatalog(db.prepare('SELECT * FROM catalog_items WHERE id = ?').get(Number(info.lastInsertRowid)));
}

export function updateCatalogItem(db, id, body) {
  const existing = db.prepare('SELECT * FROM catalog_items WHERE id = ?').get(id);
  if (!existing) throw httpError(404, 'Catalog item not found.');
  const row = validateCatalog(body);
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE catalog_items SET
      category = ?, name = ?, code = ?, handle = ?,
      sku_retail = ?, sku_affiliate = ?, sku_influencer = ?, sku_loyalty = ?,
      pv = ?, gv = ?, bv = ?, item_count = ?, scanner = ?, affiliate_value_cents = ?, contents_json = ?,
      retail_cents = ?, affiliate_cents = ?, influencer_cents = ?, loyalty_cents = ?,
      price_note = ?, updated_at = ?
    WHERE id = ?
  `).run(
    row.category, row.name, row.code, row.handle,
    row.sku_retail, row.sku_affiliate, row.sku_influencer, row.sku_loyalty,
    row.pv, row.gv, row.bv, row.item_count, row.scanner, row.affiliate_value_cents, row.contents_json,
    row.retail_cents, row.affiliate_cents, row.influencer_cents, row.loyalty_cents,
    row.price_note, now, id,
  );
  return mapCatalog(db.prepare('SELECT * FROM catalog_items WHERE id = ?').get(id));
}

export function setCatalogActive(db, id, active) {
  const now = new Date().toISOString();
  const result = db.prepare('UPDATE catalog_items SET active = ?, updated_at = ? WHERE id = ?').run(active ? 1 : 0, now, id);
  if (result.changes === 0) throw httpError(404, 'Catalog item not found.');
  return mapCatalog(db.prepare('SELECT * FROM catalog_items WHERE id = ?').get(id));
}
