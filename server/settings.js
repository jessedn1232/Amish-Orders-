import { httpError } from './http.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return {
    repName: map.rep_name || '',
    repContact: map.rep_contact || '',
    corporateEmail: map.corporate_email || '',
    priceList: map.price_list || 'PL-US-1026',
    effective: map.effective || '2026-10-12',
    currency: map.currency || 'USD',
  };
}

export function saveSettings(db, body) {
  const repName = String(body.repName || '').trim();
  const repContact = String(body.repContact || '').trim();
  const corporateEmail = String(body.corporateEmail || '').trim();
  if (repName.length > 120) throw httpError(400, 'Rep name is too long.');
  if (repContact.length > 80) throw httpError(400, 'Rep ID / phone is too long.');
  if (corporateEmail && (corporateEmail.length > 160 || !EMAIL.test(corporateEmail))) {
    throw httpError(400, 'Enter a valid corporate processing email, or leave it blank.');
  }
  const upsert = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  upsert.run('rep_name', repName);
  upsert.run('rep_contact', repContact);
  upsert.run('corporate_email', corporateEmail);
  return getSettings(db);
}
