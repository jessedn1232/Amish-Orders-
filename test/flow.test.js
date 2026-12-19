import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/app.js';
import { formatDay } from '../shared/dates.js';
import { listPrice, summarize, tierFallbacks } from '../shared/pricing.js';
import { toCents } from '../shared/money.js';
import { ordersToCsv, CSV_HEADERS } from '../shared/csv.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amish-orders-'));
const dbPath = path.join(dir, 'test.sqlite');
const app = createApp(dbPath);
const server = app.listen(0, '127.0.0.1');

let base = '';

before(async () => {
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  app.locals.db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function api(url, { method = 'GET', body } = {}) {
  const response = await fetch(`${base}${url}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = null;
  if (text) data = JSON.parse(text);
  return { status: response.status, data, text, headers: response.headers };
}

function byName(items, name) {
  const item = items.find((entry) => entry.name === name);
  assert.ok(item, `missing catalog item ${name}`);
  return item;
}

const customer = {
  repName: 'Martha Miller',
  repContact: '555-0100',
  customerName: 'Yoder, Ada',
  customerPhone: '(260) 555-0142',
  customerEmail: '',
  shipStreet: '123 Church Rd',
  shipCity: 'Shipshewana',
  shipState: 'in',
  shipZip: '46565',
  memberId: '',
  paymentMethod: 'check',
  checkNumber: '1042',
  paymentStatus: 'paid',
  notes: 'Gate code 12, leave with Ruth',
};

describe('amish orders flow', { concurrency: 1 }, () => {
  let items = [];
  let tedetox;
  let basic;
  let immunity;
  let scanner;
  let order;

  it('seeds the authoritative US catalog', async () => {
    const health = await api('/api/health');
    assert.equal(health.status, 200);
    const catalog = await api('/api/catalog');
    assert.equal(catalog.status, 200);
    assert.equal(catalog.data.priceList, 'PL-US-1026');
    items = catalog.data.items;
    assert.equal(items.filter((item) => item.category === 'product').length, 32);
    assert.equal(items.filter((item) => item.category === 'starter_pack').length, 5);
    assert.equal(items.filter((item) => item.category === 'bundle').length, 34);

    scanner = byName(items, 'SCANNER');
    assert.equal(scanner.affiliatePrice, 300);
    assert.equal(scanner.retailPrice, null);
    assert.equal(scanner.influencerPrice, null);
    assert.equal(scanner.loyaltyPrice, null);
    assert.equal(scanner.pv, null);
    assert.equal(listPrice(scanner, 'retail'), null);
    assert.equal(listPrice(scanner, 'affiliate'), 300);
    assert.equal(tierFallbacks(scanner, 'retail')[0].tier, 'affiliate');

    tedetox = byName(items, 'V-TEDETOX');
    assert.equal(toCents(tedetox.retailPrice), 1350);
    assert.equal(toCents(tedetox.affiliatePrice), 900);
    assert.equal(toCents(tedetox.influencerPrice), 260);
    assert.equal(toCents(tedetox.loyaltyPrice), 320);
    assert.equal(tedetox.pv, 6);

    const itadol = byName(items, 'V-ITADOL');
    assert.equal(toCents(itadol.loyaltyPrice), 825);

    basic = byName(items, '01 BASIC');
    assert.equal(basic.retailPrice, 170);
    assert.equal(basic.affiliatePrice, 170);
    assert.equal(basic.influencerPrice, 170);
    assert.equal(basic.loyaltyPrice, 170);
    assert.equal(basic.gv, 120);
    assert.equal(basic.bv, 75);
    assert.equal(basic.itemCount, 9);
    assert.equal(basic.contents.find((row) => row.item === 'V-TEDETOX').qty, 4);
    assert.match(basic.priceNote, /29\.99/);

    const ultra = byName(items, '05 ULTRA + SCANNER');
    assert.equal(ultra.retailPrice, 1240);
    assert.equal(ultra.scanner, true);
    assert.equal(ultra.itemCount, 86);
    assert.equal(ultra.contents.reduce((sum, row) => sum + row.qty, 0), 86);

    for (const name of ['02 ESSENTIAL', '03 PREMIUM', '04 ELITE']) {
      const pack = byName(items, name);
      assert.equal(pack.contents.reduce((sum, row) => sum + row.qty, 0), pack.itemCount);
    }
    assert.equal(byName(items, '02 ESSENTIAL').retailPrice, 330);
    assert.equal(byName(items, '03 PREMIUM').retailPrice, 630);
    assert.equal(byName(items, '04 ELITE').retailPrice, 1240);

    immunity = byName(items, 'IMMUNITY PACK PLUS – USA');
    assert.equal(immunity.retailPrice, 315);
    assert.equal(immunity.affiliatePrice, 210);
    assert.equal(immunity.influencerPrice, 315);
    assert.equal(immunity.loyaltyPrice, null);
    assert.equal(immunity.skuRetail, '16122026303');
    assert.equal(immunity.contents.length, 7);
    assert.equal(listPrice(immunity, 'loyalty'), null);

    const dream = byName(items, 'DREAM PACK VITAL 360');
    assert.equal(dream.influencerPrice, null);
    assert.equal(dream.affiliatePrice, 245);

    const genesis = byName(items, 'Genesis Rising 10 Seat Table Reservation');
    assert.equal(genesis.retailPrice, 1390);
    assert.equal(genesis.affiliatePrice, null);

    assert.equal(items.filter((item) => item.category === 'bundle' && item.loyaltyPrice == null).length, 34);
  });

  it('prices a mixed order and keeps email optional', () => {
    const lines = [
      { category: 'product', qty: 2, unitPrice: 9, pv: 6 },
      { category: 'starter_pack', qty: 1, unitPrice: 170, gv: 120, bv: 75 },
      { category: 'bundle', qty: 1, unitPrice: 210 },
    ];
    const withFee = summarize(lines, true);
    assert.equal(toCents(withFee.total), 42799);
    assert.equal(toCents(withFee.membership), 2999);
    assert.equal(withFee.totalPv, 12);
    assert.equal(withFee.totalGv, 120);
    const withoutFee = summarize(lines, false);
    assert.equal(toCents(withoutFee.membership), 0);
    assert.equal(toCents(withoutFee.total), 39800);
    const noPack = summarize([lines[0]], true);
    assert.equal(noPack.membership, 0);
  });

  it('rejects an N/A price with no override and accepts a custom one', async () => {
    const missing = await api('/api/orders', {
      method: 'POST',
      body: {
        ...customer,
        status: 'draft',
        priceTier: 'retail',
        includeMembership: false,
        lines: [{ catalogItemId: scanner.id, qty: 1, unitPrice: null }],
      },
    });
    assert.equal(missing.status, 400);
    assert.match(missing.data.error, /SCANNER/);

    const custom = await api('/api/orders', {
      method: 'POST',
      body: {
        ...customer,
        customerName: '=Ada',
        status: 'draft',
        priceTier: 'retail',
        includeMembership: true,
        lines: [{ catalogItemId: scanner.id, qty: 1, unitPrice: 300 }],
      },
    });
    assert.equal(custom.status, 201);
    assert.equal(custom.data.lines[0].priceOverridden, true);
    assert.equal(custom.data.lines[0].listPrice, null);
    assert.equal(custom.data.membershipFee, 0);
    assert.equal(custom.data.shipState, 'IN');

    const noPhone = await api('/api/orders', {
      method: 'POST',
      body: { ...customer, customerPhone: '', status: 'draft', priceTier: 'retail', lines: [{ catalogItemId: tedetox.id, qty: 1, unitPrice: 13.5 }] },
    });
    assert.equal(noPhone.status, 400);
  });

  it('creates a product, starter pack, and bundle order', async () => {
    const created = await api('/api/orders', {
      method: 'POST',
      body: {
        ...customer,
        status: 'ready',
        priceTier: 'affiliate',
        includeMembership: true,
        lines: [
          { catalogItemId: tedetox.id, qty: 2, unitPrice: 9 },
          { catalogItemId: basic.id, qty: 1, unitPrice: 170 },
          { catalogItemId: immunity.id, qty: 1, unitPrice: 210 },
        ],
      },
    });
    assert.equal(created.status, 201);
    order = created.data;
    assert.match(order.orderNumber, /^AO-\d{4}-\d{4}$/);
    assert.equal(order.status, 'ready');
    assert.equal(order.customerEmail, '');
    assert.equal(toCents(order.total), 42799);
    assert.equal(toCents(order.membershipFee), 2999);
    assert.equal(order.totalPv, 12);
    assert.equal(order.totalGv, 120);
    assert.equal(order.totalBv, 75);
    assert.equal(order.lines.length, 3);
    const packLine = order.lines.find((line) => line.name === '01 BASIC');
    assert.equal(packLine.contents.find((row) => row.item === 'V-TEDETOX').qty, 4);
    assert.equal(order.lines.find((line) => line.name === 'V-TEDETOX').linePv, 12);

    const loyalty = await api('/api/orders', {
      method: 'POST',
      body: {
        ...customer,
        customerName: 'Loyalty Bundle',
        status: 'draft',
        priceTier: 'loyalty',
        includeMembership: false,
        lines: [{ catalogItemId: immunity.id, qty: 1, unitPrice: null }],
      },
    });
    assert.equal(loyalty.status, 400);
    assert.match(loyalty.data.error, /Loyalty/);
  });

  it('exports csv and an email summary, then marks the order sent', async () => {
    const settings = await api('/api/settings', {
      method: 'PUT',
      body: { repName: 'Martha Miller', repContact: '555-0100', corporateEmail: 'corp-orders@example.com' },
    });
    assert.equal(settings.data.corporateEmail, 'corp-orders@example.com');

    const csvResponse = await fetch(`${base}/api/export.csv?ids=${order.id}`);
    assert.equal(csvResponse.status, 200);
    const bytes = new Uint8Array(await csvResponse.arrayBuffer());
    assert.deepEqual(Array.from(bytes.slice(0, 3)), [0xEF, 0xBB, 0xBF]);
    const csv = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    assert.ok(csv.startsWith('\uFEFF'));
    const header = CSV_HEADERS.map((cell) => `"${cell}"`).join(',');
    assert.ok(csv.includes(header));
    assert.equal(csv.split(order.orderNumber).length - 1, 3);
    assert.ok(csv.includes('"Yoder, Ada"'));
    assert.ok(csv.includes('"01 BASIC"'));
    assert.ok(csv.includes('"V-TEDETOX"'));
    assert.ok(csv.includes('"IMMUNITY PACK PLUS – USA"'));
    assert.ok(csv.includes('"29.99"'));
    assert.ok(csv.includes('"427.99"'));
    assert.ok(csv.includes('"1042"'));
    assert.ok(csv.includes('"Affiliate (Preferred Member)"'));
    assert.ok(csv.includes(formatDay(order.createdAt)));
    assert.ok(csv.includes('Gate code 12, leave with Ruth'));

    const injected = await api('/api/orders?q=' + encodeURIComponent('=Ada'));
    assert.equal(injected.data.orders.length, 1);
    const injectedCsv = ordersToCsv([await (await api(`/api/orders/${injected.data.orders[0].id}`)).data]);
    assert.ok(injectedCsv.includes(`"'=Ada"`));

    const email = await api('/api/email-preview', { method: 'POST', body: { ids: [order.id] } });
    assert.equal(email.data.to, 'corp-orders@example.com');
    assert.match(email.data.subject, new RegExp(order.orderNumber));
    assert.match(email.data.body, /Yoder, Ada/);
    assert.match(email.data.body, /\$29\.99/);
    assert.match(email.data.body, /V-TEDETOX/);
    assert.match(email.data.body, /Preferred Member membership/);
    assert.match(email.data.text, /To: corp-orders@example.com/);

    const metricsBefore = await api('/api/orders');
    assert.ok(metricsBefore.data.metrics.readyCount >= 1);
    assert.ok(toCents(metricsBefore.data.metrics.readyTotal) >= 42799);

    const sent = await api('/api/orders/mark-sent', { method: 'POST', body: { ids: [order.id] } });
    assert.equal(sent.data.orders[0].status, 'sent');
    assert.ok(sent.data.orders[0].sentAt);

    const processed = await api(`/api/orders/${order.id}/status`, { method: 'PATCH', body: { status: 'processed' } });
    assert.equal(processed.data.status, 'processed');
    assert.equal(processed.data.sentAt, sent.data.orders[0].sentAt);

    const readyAgain = await api(`/api/orders/${order.id}/status`, { method: 'PATCH', body: { status: 'ready' } });
    assert.equal(readyAgain.data.status, 'ready');
    assert.equal(readyAgain.data.sentAt, null);

    const found = await api('/api/orders?q=' + encodeURIComponent('Yoder'));
    assert.ok(found.data.orders.some((entry) => entry.id === order.id));
    const missing = await api('/api/orders?q=no-such-customer');
    assert.equal(missing.data.orders.length, 0);
  });

  it('duplicates, edits, and deletes without reusing the order number', async () => {
    const copy = await api(`/api/orders/${order.id}/duplicate`, { method: 'POST' });
    assert.equal(copy.status, 201);
    assert.equal(copy.data.status, 'draft');
    assert.notEqual(copy.data.orderNumber, order.orderNumber);
    assert.equal(copy.data.lines.length, 3);
    assert.equal(toCents(copy.data.total), 42799);

    const updated = await api(`/api/orders/${copy.data.id}`, {
      method: 'PUT',
      body: {
        ...customer,
        customerName: 'Yoder, Ada',
        status: 'draft',
        priceTier: 'affiliate',
        includeMembership: false,
        lines: [{ catalogItemId: tedetox.id, qty: 1, unitPrice: 9 }],
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.orderNumber, copy.data.orderNumber);
    assert.equal(updated.data.membershipFee, 0);
    assert.equal(toCents(updated.data.total), 900);

    const removed = await api(`/api/orders/${copy.data.id}`, { method: 'DELETE' });
    assert.equal(removed.status, 200);
    const gone = await api(`/api/orders/${copy.data.id}`);
    assert.equal(gone.status, 404);
  });

  it('updates catalog prices and can archive a new item', async () => {
    const edited = await api(`/api/catalog/${tedetox.id}`, {
      method: 'PUT',
      body: { ...tedetox, retailPrice: 14 },
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.data.retailPrice, 14);
    const restored = await api(`/api/catalog/${tedetox.id}`, {
      method: 'PUT',
      body: { ...tedetox, retailPrice: 13.5 },
    });
    assert.equal(restored.data.retailPrice, 13.5);

    const created = await api('/api/catalog', {
      method: 'POST',
      body: {
        category: 'product',
        name: 'TEST DROPS',
        retailPrice: 10,
        affiliatePrice: 8,
        contentsText: 'V-TEDETOX x 2',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.contents[0].qty, 2);
    const archived = await api(`/api/catalog/${created.data.id}`, { method: 'DELETE' });
    assert.equal(archived.data.active, false);
    const back = await api(`/api/catalog/${created.data.id}/restore`, { method: 'POST' });
    assert.equal(back.data.active, true);
    await api(`/api/catalog/${created.data.id}`, { method: 'DELETE' });
  });
});
