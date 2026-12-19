import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';
import { fromCents, toCents } from '../shared/money.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const rootDir = path.resolve(__dirname, '..');
const seedPath = path.join(rootDir, 'data', 'catalog-seed.json');

export function defaultDbPath() {
  if (process.env.DATABASE_PATH) return path.resolve(process.env.DATABASE_PATH);
  return path.join(rootDir, 'data', 'amish-orders.sqlite');
}

export function openDatabase(dbPath = defaultDbPath()) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
  db.prepare('PRAGMA journal_mode = WAL').get();
  db.exec(`
    CREATE TABLE IF NOT EXISTS catalog_items (
      id INTEGER PRIMARY KEY,
      category TEXT NOT NULL CHECK (category IN ('product', 'starter_pack', 'bundle')),
      name TEXT NOT NULL,
      code TEXT,
      handle TEXT,
      sku_retail TEXT,
      sku_affiliate TEXT,
      sku_influencer TEXT,
      sku_loyalty TEXT,
      pv REAL,
      gv REAL,
      bv REAL,
      item_count INTEGER,
      scanner INTEGER NOT NULL DEFAULT 0,
      affiliate_value_cents INTEGER,
      contents_json TEXT NOT NULL DEFAULT '[]',
      retail_cents INTEGER,
      affiliate_cents INTEGER,
      influencer_cents INTEGER,
      loyalty_cents INTEGER,
      price_note TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('draft', 'ready', 'sent', 'processed')),
      price_tier TEXT NOT NULL CHECK (price_tier IN ('retail', 'affiliate', 'influencer', 'loyalty')),
      rep_name TEXT NOT NULL,
      rep_contact TEXT,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_email TEXT,
      ship_street TEXT NOT NULL,
      ship_city TEXT NOT NULL,
      ship_state TEXT NOT NULL,
      ship_zip TEXT NOT NULL,
      member_id TEXT,
      payment_method TEXT NOT NULL,
      check_number TEXT,
      payment_status TEXT NOT NULL CHECK (payment_status IN ('paid', 'pending')),
      notes TEXT,
      include_membership INTEGER NOT NULL DEFAULT 0,
      membership_cents INTEGER NOT NULL DEFAULT 0,
      subtotal_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      total_pv REAL NOT NULL DEFAULT 0,
      total_gv REAL NOT NULL DEFAULT 0,
      total_bv REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sent_at TEXT
    );

    CREATE TABLE IF NOT EXISTS order_lines (
      id INTEGER PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      catalog_item_id INTEGER REFERENCES catalog_items(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      sku TEXT,
      qty INTEGER NOT NULL,
      unit_cents INTEGER NOT NULL,
      list_cents INTEGER,
      price_overridden INTEGER NOT NULL DEFAULT 0,
      line_cents INTEGER NOT NULL,
      pv REAL,
      line_pv REAL,
      gv REAL,
      bv REAL,
      item_count INTEGER,
      scanner INTEGER NOT NULL DEFAULT 0,
      contents_json TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_seq (
      year INTEGER PRIMARY KEY,
      next_num INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
    CREATE INDEX IF NOT EXISTS idx_lines_order ON order_lines(order_id);
  `);
  seedIfEmpty(db);
  return db;
}

function seedIfEmpty(db) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM catalog_items').get().n;
  if (count > 0) return;
  const raw = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const insert = db.prepare(`
    INSERT INTO catalog_items (
      category, name, code, handle,
      sku_retail, sku_affiliate, sku_influencer, sku_loyalty,
      pv, gv, bv, item_count, scanner, affiliate_value_cents, contents_json,
      retail_cents, affiliate_cents, influencer_cents, loyalty_cents,
      price_note, active, sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const item of raw.items) {
      insert.run(
        item.category,
        item.name,
        item.code,
        item.handle,
        item.skuRetail,
        item.skuAffiliate,
        item.skuInfluencer,
        item.skuLoyalty,
        item.pv,
        item.gv,
        item.bv,
        item.itemCount,
        item.scanner ? 1 : 0,
        toCents(item.affiliateValue),
        JSON.stringify(item.contents || []),
        toCents(item.retailPrice),
        toCents(item.affiliatePrice),
        toCents(item.influencerPrice),
        toCents(item.loyaltyPrice),
        item.priceNote,
        1,
        item.sortOrder || 0,
        now,
        now,
      );
    }
    const setting = db.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);
    setting.run('price_list', raw.priceList || 'PL-US-1026');
    setting.run('effective', raw.effective || '2026-10-12');
    setting.run('currency', raw.currency || 'USD');
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* already closed */ }
    throw error;
  }
}

export function mapCatalog(row) {
  if (!row) return null;
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    code: row.code || '',
    handle: row.handle || '',
    skuRetail: row.sku_retail || '',
    skuAffiliate: row.sku_affiliate || '',
    skuInfluencer: row.sku_influencer || '',
    skuLoyalty: row.sku_loyalty || '',
    pv: row.pv,
    gv: row.gv,
    bv: row.bv,
    itemCount: row.item_count,
    scanner: Boolean(row.scanner),
    affiliateValue: fromCents(row.affiliate_value_cents),
    contents: JSON.parse(row.contents_json || '[]'),
    retailPrice: fromCents(row.retail_cents),
    affiliatePrice: fromCents(row.affiliate_cents),
    influencerPrice: fromCents(row.influencer_cents),
    loyaltyPrice: fromCents(row.loyalty_cents),
    priceNote: row.price_note || '',
    active: Boolean(row.active),
    sortOrder: row.sort_order,
  };
}

export function mapLine(row, catalog) {
  return {
    id: row.id,
    catalogItemId: row.catalog_item_id,
    category: row.category,
    name: row.name,
    sku: row.sku || '',
    qty: row.qty,
    unitPrice: fromCents(row.unit_cents),
    listPrice: fromCents(row.list_cents),
    priceOverridden: Boolean(row.price_overridden),
    lineTotal: fromCents(row.line_cents),
    pv: row.pv,
    linePv: row.line_pv,
    gv: row.gv,
    bv: row.bv,
    itemCount: row.item_count,
    scanner: Boolean(row.scanner),
    contents: JSON.parse(row.contents_json || '[]'),
    catalog: catalog ? mapCatalog(catalog) : null,
  };
}

export function mapOrder(row, lines) {
  const order = {
    id: row.id,
    orderNumber: row.order_number,
    status: row.status,
    priceTier: row.price_tier,
    repName: row.rep_name,
    repContact: row.rep_contact || '',
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email || '',
    shipStreet: row.ship_street,
    shipCity: row.ship_city,
    shipState: row.ship_state,
    shipZip: row.ship_zip,
    memberId: row.member_id || '',
    paymentMethod: row.payment_method,
    checkNumber: row.check_number || '',
    paymentStatus: row.payment_status,
    notes: row.notes || '',
    includeMembership: Boolean(row.include_membership),
    membershipFee: fromCents(row.membership_cents) || 0,
    subtotal: fromCents(row.subtotal_cents) || 0,
    total: fromCents(row.total_cents) || 0,
    totalPv: row.total_pv || 0,
    totalGv: row.total_gv || 0,
    totalBv: row.total_bv || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sentAt: row.sent_at,
    pieceCount: row.item_count ?? null,
    lineCount: row.line_count ?? null,
  };
  if (lines) {
    order.lines = lines;
    order.pieceCount = lines.reduce((sum, line) => sum + line.qty, 0);
    order.lineCount = lines.length;
  }
  return order;
}

export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }
}
