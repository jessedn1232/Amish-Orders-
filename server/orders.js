import { mapCatalog, mapLine, mapOrder, withTransaction } from './db.js';
import { httpError } from './http.js';
import { businessYear } from '../shared/dates.js';
import { MEMBERSHIP_CENTS, PAYMENT_METHODS, STATES, STATUSES, tierLabel, TIERS } from '../shared/constants.js';
import { listPrice, skuFor } from '../shared/pricing.js';
import { toCents } from '../shared/money.js';

const STATE_CODES = new Set(STATES.map((state) => state.code));
const PAYMENT_IDS = new Set(PAYMENT_METHODS.map((method) => method.id));
const TIER_IDS = new Set(TIERS.map((tier) => tier.id));
const STATUS_IDS = new Set(STATUSES.map((status) => status.id));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function required(value, label) {
  const text = String(value ?? '').trim();
  if (!text) throw httpError(400, `${label} is required.`);
  return text;
}

function optional(value, max, label) {
  const text = String(value ?? '').trim();
  if (text.length > max) throw httpError(400, `${label} is too long.`);
  return text;
}

export function getOrder(db, id) {
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!row) return null;
  const lineRows = db.prepare('SELECT * FROM order_lines WHERE order_id = ? ORDER BY sort_order, id').all(id);
  const catalogStmt = db.prepare('SELECT * FROM catalog_items WHERE id = ?');
  const lines = lineRows.map((line) => {
    const catalog = line.catalog_item_id ? catalogStmt.get(line.catalog_item_id) : null;
    return mapLine(line, catalog);
  });
  return mapOrder(row, lines);
}

export function listOrders(db, { status = '', q = '' } = {}) {
  const where = [];
  const params = [];
  if (status) {
    if (!STATUS_IDS.has(status)) throw httpError(400, 'Choose a valid status.');
    where.push('o.status = ?');
    params.push(status);
  }
  const query = String(q || '').trim();
  if (query) {
    const like = `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
    where.push(`(
      o.order_number LIKE ? ESCAPE '\\' OR
      o.customer_name LIKE ? ESCAPE '\\' OR
      o.customer_phone LIKE ? ESCAPE '\\' OR
      o.rep_name LIKE ? ESCAPE '\\' OR
      IFNULL(o.customer_email, '') LIKE ? ESCAPE '\\' OR
      IFNULL(o.member_id, '') LIKE ? ESCAPE '\\' OR
      IFNULL(o.notes, '') LIKE ? ESCAPE '\\' OR
      IFNULL(o.check_number, '') LIKE ? ESCAPE '\\'
    )`);
    for (let i = 0; i < 8; i += 1) params.push(like);
  }
  const sql = `
    SELECT o.*,
      (SELECT COUNT(*) FROM order_lines l WHERE l.order_id = o.id) AS line_count,
      (SELECT COALESCE(SUM(l.qty), 0) FROM order_lines l WHERE l.order_id = o.id) AS item_count
    FROM orders o
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 1000
  `;
  return db.prepare(sql).all(...params).map((row) => mapOrder(row));
}

export function orderMetrics(db) {
  const row = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END), 0) AS ready_count,
      COALESCE(SUM(CASE WHEN status = 'ready' THEN total_cents ELSE 0 END), 0) AS ready_cents,
      COALESCE(SUM(CASE WHEN status IN ('sent', 'processed') THEN 1 ELSE 0 END), 0) AS sent_processed_count,
      COALESCE(SUM(total_pv), 0) AS total_pv
    FROM orders
  `).get();
  return {
    readyCount: Number(row.ready_count) || 0,
    readyTotal: (Number(row.ready_cents) || 0) / 100,
    sentProcessedCount: Number(row.sent_processed_count) || 0,
    totalPv: Number(row.total_pv) || 0,
  };
}

function validateBody(db, body, allowedStatuses) {
  const status = String(body.status || '');
  if (!allowedStatuses.includes(status)) {
    throw httpError(400, allowedStatuses.length === 2
      ? 'Save the order as Draft or Ready for Corporate.'
      : 'Choose a valid status.');
  }
  const priceTier = String(body.priceTier || '');
  if (!TIER_IDS.has(priceTier)) throw httpError(400, 'Choose a price tier.');

  const repName = required(body.repName, 'Sales rep name');
  if (repName.length > 120) throw httpError(400, 'Sales rep name is too long.');
  const repContact = optional(body.repContact, 80, 'Rep ID / phone');
  const customerName = required(body.customerName, 'Customer full name');
  if (customerName.length > 160) throw httpError(400, 'Customer name is too long.');

  const customerPhone = required(body.customerPhone, 'Customer phone');
  const digits = customerPhone.replace(/\D/g, '');
  if (customerPhone.length > 40 || digits.length < 7 || digits.length > 15) {
    throw httpError(400, 'Enter a customer phone number with at least 7 digits.');
  }

  const customerEmail = optional(body.customerEmail, 160, 'Email');
  if (customerEmail && !EMAIL.test(customerEmail)) {
    throw httpError(400, 'Email is optional. If you enter one, use a valid address.');
  }

  const shipStreet = required(body.shipStreet, 'Street address');
  if (shipStreet.length > 200) throw httpError(400, 'Street address is too long.');
  const shipCity = required(body.shipCity, 'City');
  if (shipCity.length > 80) throw httpError(400, 'City is too long.');
  const shipState = required(body.shipState, 'State').toUpperCase();
  if (!STATE_CODES.has(shipState)) throw httpError(400, 'Choose a state.');
  const shipZip = required(body.shipZip, 'ZIP code');
  if (!/^\d{5}(-\d{4})?$/.test(shipZip)) throw httpError(400, 'Enter a 5-digit ZIP code.');

  const memberId = optional(body.memberId, 80, 'Member / sponsor ID');
  const paymentMethod = String(body.paymentMethod || '');
  if (!PAYMENT_IDS.has(paymentMethod)) throw httpError(400, 'Choose a payment method.');
  const paymentStatus = String(body.paymentStatus || '');
  if (!['paid', 'pending'].includes(paymentStatus)) throw httpError(400, 'Choose whether payment is paid or pending.');
  const checkNumber = optional(body.checkNumber, 40, 'Check number');
  const notes = optional(body.notes, 4000, 'Notes');

  if (!Array.isArray(body.lines) || body.lines.length === 0) throw httpError(400, 'Add at least one item.');
  if (body.lines.length > 200) throw httpError(400, 'This order has too many lines.');

  const catalogStmt = db.prepare('SELECT * FROM catalog_items WHERE id = ?');
  const lines = [];
  for (const raw of body.lines) {
    const catalogId = Number(raw.catalogItemId);
    const catalogRow = Number.isInteger(catalogId) ? catalogStmt.get(catalogId) : undefined;
    if (!catalogRow) throw httpError(400, 'An item in this order is no longer in the catalog.');
    const item = mapCatalog(catalogRow);
    const qty = Number(raw.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
      throw httpError(400, `Quantity for ${item.name} must be a whole number from 1 to 999.`);
    }
    const list = listPrice(item, priceTier);
    const listCents = toCents(list);
    const unitCents = toCents(raw.unitPrice);
    if (unitCents == null) {
      throw httpError(400, listCents == null
        ? `${item.name} has no ${tierLabel(priceTier)} price. Enter a unit price.`
        : `Enter a unit price for ${item.name}.`);
    }
    if (unitCents < 0 || unitCents > 10_000_000) throw httpError(400, `Unit price for ${item.name} is invalid.`);
    const pv = item.pv == null ? null : Number(item.pv);
    lines.push({
      catalog_item_id: item.id,
      category: item.category,
      name: item.name,
      sku: skuFor(item, priceTier) || null,
      qty,
      unit_cents: unitCents,
      list_cents: listCents,
      price_overridden: listCents == null || unitCents !== listCents ? 1 : 0,
      line_cents: unitCents * qty,
      pv,
      line_pv: pv == null ? null : Math.round(pv * qty * 100) / 100,
      gv: item.gv,
      bv: item.bv,
      item_count: item.itemCount,
      scanner: item.scanner ? 1 : 0,
      contents_json: JSON.stringify(item.contents || []),
    });
  }

  const hasPack = lines.some((line) => line.category === 'starter_pack');
  const include = Boolean(body.includeMembership) && hasPack;
  const membershipCents = include ? MEMBERSHIP_CENTS : 0;
  const subtotalCents = lines.reduce((sum, line) => sum + line.line_cents, 0);
  const totalPv = Math.round(lines.reduce((sum, line) => sum + (line.line_pv || 0), 0) * 100) / 100;
  const totalGv = Math.round(lines.reduce((sum, line) => sum + (line.gv == null ? 0 : Number(line.gv) * line.qty), 0) * 100) / 100;
  const totalBv = Math.round(lines.reduce((sum, line) => sum + (line.bv == null ? 0 : Number(line.bv) * line.qty), 0) * 100) / 100;

  return {
    status,
    priceTier,
    repName,
    repContact,
    customerName,
    customerPhone,
    customerEmail,
    shipStreet,
    shipCity,
    shipState,
    shipZip,
    memberId,
    paymentMethod,
    checkNumber: paymentMethod === 'check' ? checkNumber : '',
    paymentStatus,
    notes,
    include,
    membershipCents,
    subtotalCents,
    totalCents: subtotalCents + membershipCents,
    totalPv,
    totalGv,
    totalBv,
    lines,
  };
}

function nextOrderNumber(db, now = new Date()) {
  const year = businessYear(now);
  db.prepare('INSERT INTO order_seq (year, next_num) VALUES (?, 1) ON CONFLICT(year) DO NOTHING').run(year);
  const row = db.prepare('SELECT next_num FROM order_seq WHERE year = ?').get(year);
  const num = Number(row.next_num);
  db.prepare('UPDATE order_seq SET next_num = ? WHERE year = ?').run(num + 1, year);
  return `AO-${year}-${String(num).padStart(4, '0')}`;
}

function insertLines(db, orderId, lines) {
  const insert = db.prepare(`
    INSERT INTO order_lines (
      order_id, catalog_item_id, category, name, sku, qty,
      unit_cents, list_cents, price_overridden, line_cents,
      pv, line_pv, gv, bv, item_count, scanner, contents_json, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  lines.forEach((line, index) => {
    insert.run(
      orderId, line.catalog_item_id, line.category, line.name, line.sku, line.qty,
      line.unit_cents, line.list_cents, line.price_overridden, line.line_cents,
      line.pv, line.line_pv, line.gv, line.bv, line.item_count, line.scanner, line.contents_json, index,
    );
  });
}

function sentAtFor(existing, status, { refreshSent = false } = {}) {
  if (status === 'sent') {
    if (refreshSent) return new Date().toISOString();
    if (existing?.status === 'sent' && existing.sent_at) return existing.sent_at;
    return new Date().toISOString();
  }
  if (status === 'processed') return existing?.sent_at || new Date().toISOString();
  return null;
}

export function createOrder(db, body) {
  return withTransaction(db, () => {
    const draft = validateBody(db, body, ['draft', 'ready']);
    const now = new Date().toISOString();
    const orderNumber = nextOrderNumber(db);
    const sentAt = sentAtFor(null, draft.status);
    const info = db.prepare(`
      INSERT INTO orders (
        order_number, status, price_tier, rep_name, rep_contact,
        customer_name, customer_phone, customer_email,
        ship_street, ship_city, ship_state, ship_zip, member_id,
        payment_method, check_number, payment_status, notes,
        include_membership, membership_cents, subtotal_cents, total_cents,
        total_pv, total_gv, total_bv, created_at, updated_at, sent_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderNumber, draft.status, draft.priceTier, draft.repName, draft.repContact,
      draft.customerName, draft.customerPhone, draft.customerEmail,
      draft.shipStreet, draft.shipCity, draft.shipState, draft.shipZip, draft.memberId,
      draft.paymentMethod, draft.checkNumber, draft.paymentStatus, draft.notes,
      draft.include ? 1 : 0, draft.membershipCents, draft.subtotalCents, draft.totalCents,
      draft.totalPv, draft.totalGv, draft.totalBv, now, now, sentAt,
    );
    const orderId = Number(info.lastInsertRowid);
    insertLines(db, orderId, draft.lines);
    return getOrder(db, orderId);
  });
}

export function updateOrder(db, id, body) {
  return withTransaction(db, () => {
    const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!existing) throw httpError(404, 'Order not found.');
    const draft = validateBody(db, body, ['draft', 'ready', 'sent', 'processed']);
    const now = new Date().toISOString();
    const sentAt = sentAtFor(existing, draft.status);
    db.prepare(`
      UPDATE orders SET
        status = ?, price_tier = ?, rep_name = ?, rep_contact = ?,
        customer_name = ?, customer_phone = ?, customer_email = ?,
        ship_street = ?, ship_city = ?, ship_state = ?, ship_zip = ?, member_id = ?,
        payment_method = ?, check_number = ?, payment_status = ?, notes = ?,
        include_membership = ?, membership_cents = ?, subtotal_cents = ?, total_cents = ?,
        total_pv = ?, total_gv = ?, total_bv = ?, updated_at = ?, sent_at = ?
      WHERE id = ?
    `).run(
      draft.status, draft.priceTier, draft.repName, draft.repContact,
      draft.customerName, draft.customerPhone, draft.customerEmail,
      draft.shipStreet, draft.shipCity, draft.shipState, draft.shipZip, draft.memberId,
      draft.paymentMethod, draft.checkNumber, draft.paymentStatus, draft.notes,
      draft.include ? 1 : 0, draft.membershipCents, draft.subtotalCents, draft.totalCents,
      draft.totalPv, draft.totalGv, draft.totalBv, now, sentAt, id,
    );
    db.prepare('DELETE FROM order_lines WHERE order_id = ?').run(id);
    insertLines(db, id, draft.lines);
    return getOrder(db, id);
  });
}

export function setStatus(db, id, status, options = {}) {
  if (!STATUS_IDS.has(status)) throw httpError(400, 'Choose a valid status.');
  return withTransaction(db, () => {
    const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!existing) throw httpError(404, 'Order not found.');
    const now = new Date().toISOString();
    const sentAt = sentAtFor(existing, status, options);
    db.prepare('UPDATE orders SET status = ?, sent_at = ?, updated_at = ? WHERE id = ?').run(status, sentAt, now, id);
    return getOrder(db, id);
  });
}

export function duplicateOrder(db, id) {
  const existing = getOrder(db, id);
  if (!existing) throw httpError(404, 'Order not found.');
  return createOrder(db, {
    status: 'draft',
    priceTier: existing.priceTier,
    repName: existing.repName,
    repContact: existing.repContact,
    customerName: existing.customerName,
    customerPhone: existing.customerPhone,
    customerEmail: existing.customerEmail,
    shipStreet: existing.shipStreet,
    shipCity: existing.shipCity,
    shipState: existing.shipState,
    shipZip: existing.shipZip,
    memberId: existing.memberId,
    paymentMethod: existing.paymentMethod,
    checkNumber: existing.checkNumber,
    paymentStatus: existing.paymentStatus,
    notes: existing.notes,
    includeMembership: existing.includeMembership,
    lines: existing.lines.map((line) => ({
      catalogItemId: line.catalogItemId,
      qty: line.qty,
      unitPrice: line.unitPrice,
    })),
  });
}

export function deleteOrder(db, id) {
  const result = db.prepare('DELETE FROM orders WHERE id = ?').run(id);
  if (result.changes === 0) throw httpError(404, 'Order not found.');
}

export function markSent(db, ids) {
  if (!Array.isArray(ids) || ids.length === 0) throw httpError(400, 'Select at least one order.');
  const clean = ids.map((id) => Number(id));
  if (clean.some((id) => !Number.isInteger(id) || id <= 0)) throw httpError(400, 'Select at least one order.');
  return withTransaction(db, () => {
    const now = new Date().toISOString();
    const orders = [];
    for (const id of clean) {
      const existing = db.prepare('SELECT id FROM orders WHERE id = ?').get(id);
      if (!existing) throw httpError(400, 'Some selected orders were not found.');
      db.prepare(`UPDATE orders SET status = 'sent', sent_at = ?, updated_at = ? WHERE id = ?`).run(now, now, id);
      orders.push(getOrder(db, id));
    }
    return orders;
  });
}

export function getOrdersByIds(db, ids) {
  if (!Array.isArray(ids) || ids.length === 0) throw httpError(400, 'Select at least one order.');
  const clean = ids.map((id) => Number(id));
  if (clean.some((id) => !Number.isInteger(id) || id <= 0)) throw httpError(400, 'Select at least one order.');
  return clean.map((id) => {
    const order = getOrder(db, id);
    if (!order) throw httpError(400, 'Some selected orders were not found.');
    return order;
  });
}
