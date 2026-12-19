import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { chromium } from 'playwright-core';

const artifacts = '/opt/cursor/artifacts';
fs.mkdirSync(artifacts, { recursive: true });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amish-ui-'));
const app = createApp(path.join(dir, 'ui.sqlite'));
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  permissions: ['clipboard-read', 'clipboard-write'],
});
const page = await context.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (error) => console.error('PAGE', error));
page.on('console', (message) => {
  if (message.type() === 'error') console.error('CONSOLE', message.text());
});

function card(name) {
  return page.locator('[data-testid="catalog-card"]').filter({ hasText: name }).first();
}

async function shot(name) {
  await page.screenshot({ path: path.join(artifacts, name), fullPage: false });
}

try {
  await page.goto(base);
  await page.getByTestId('app-ready').waitFor();

  await page.getByTestId('tier-retail').click();
  await page.getByTestId('catalog-search').fill('SCANNER');
  const scanner = card('SCANNER');
  await scanner.waitFor();
  assert.match(await scanner.getByTestId('card-price').innerText(), /N\/A/);
  assert.match(await scanner.innerText(), /Use Affiliate/);
  await page.getByTestId('catalog-search').fill('');

  await page.getByTestId('catalog-search').fill('V-TEDETOX');
  const tedetox = card('V-TEDETOX');
  await tedetox.getByRole('button', { name: 'Add one V-TEDETOX' }).click();
  await tedetox.getByRole('button', { name: 'Add one V-TEDETOX' }).click();
  assert.match(await tedetox.getByTestId('card-price').innerText(), /\$13\.50/);
  await page.getByTestId('catalog-search').fill('');

  await page.getByTestId('tab-starter_pack').click();
  const basic = card('01 BASIC');
  await basic.getByRole('button', { name: 'Add one 01 BASIC' }).click();
  await page.getByTestId('membership-toggle').waitFor();
  assert.equal(await page.getByTestId('membership-toggle').isChecked(), true);
  assert.match(await basic.innerText(), /\$29\.99 membership is not included/);
  assert.match(await basic.innerText(), /GV 120/);

  await page.getByTestId('tab-bundle').click();
  await page.getByTestId('catalog-search').fill('IMMUNITY PACK PLUS');
  const immunity = card('IMMUNITY PACK PLUS');
  await immunity.getByRole('button', { name: /Add one IMMUNITY PACK PLUS/ }).click();
  assert.match(await immunity.getByTestId('card-price').innerText(), /\$315\.00/);

  assert.match(await page.getByTestId('sticky-total').innerText(), /\$541\.99/);
  assert.match(await page.getByTestId('sticky-count').innerText(), /4 items/);
  assert.match(await page.getByTestId('order-total').innerText(), /\$541\.99/);
  await shot('amish-mobile-order.png');

  await page.getByTestId('tier-affiliate').click();
  assert.match(await page.getByTestId('order-total').innerText(), /\$427\.99/);
  await page.getByTestId('catalog-search').fill('V-TEDETOX');
  await page.getByTestId('tab-product').click();
  assert.match(await card('V-TEDETOX').getByTestId('card-price').innerText(), /\$9\.00/);

  await page.getByTestId('tier-loyalty').click();
  await page.getByTestId('catalog-search').fill('IMMUNITY PACK PLUS');
  const loyaltyBundle = card('IMMUNITY PACK PLUS');
  await loyaltyBundle.waitFor();
  assert.match(await loyaltyBundle.getByTestId('card-price').innerText(), /N\/A/);
  await page.getByTestId('price-warning').waitFor();
  assert.match(await page.getByTestId('sticky-total').innerText(), /Price needed/);
  await loyaltyBundle.getByRole('button', { name: 'Use Affiliate $210.00' }).click();
  assert.match(await page.getByTestId('order-total').innerText(), /\$416\.39/);

  await page.getByTestId('tier-affiliate').click();
  assert.match(await page.getByTestId('order-total').innerText(), /\$427\.99/);

  const price = page.locator('#checkout').getByRole('textbox', { name: 'Unit price for V-TEDETOX' });
  await price.fill('8.00');
  await price.blur();
  assert.match(await page.getByTestId('order-total').innerText(), /\$425\.99/);
  await page.getByTestId('tier-retail').click();
  assert.match(await page.getByTestId('order-total').innerText(), /\$541\.99/);
  await page.getByTestId('tier-affiliate').click();
  assert.match(await page.getByTestId('order-total').innerText(), /\$427\.99/);

  await page.getByTestId('membership-toggle').uncheck();
  assert.match(await page.getByTestId('order-total').innerText(), /\$398\.00/);
  await page.getByTestId('membership-toggle').check();
  assert.match(await page.getByTestId('order-total').innerText(), /\$427\.99/);

  await page.getByTestId('rep-name').scrollIntoViewIfNeeded();
  await page.getByTestId('rep-name').fill('Martha Miller');
  await page.getByTestId('rep-contact').fill('555-0100');
  await page.getByTestId('customer-name').fill('Yoder, Ada');
  await page.getByTestId('customer-phone').fill('(260) 555-0142');
  await page.getByTestId('ship-street').fill('123 Church Rd');
  await page.getByTestId('ship-city').fill('Shipshewana');
  await page.getByTestId('ship-state').selectOption('IN');
  await page.getByTestId('ship-zip').fill('46565');
  await page.getByTestId('payment-method').selectOption('check');
  await page.getByTestId('check-number').fill('1042');
  await page.getByTestId('payment-status-paid').click();
  await page.getByTestId('notes').fill('Leave with Ruth');
  await shot('amish-mobile-checkout.png');
  await page.getByTestId('save-ready').click();

  const orderNumber = (await page.getByTestId('order-number').innerText()).trim();
  assert.match(orderNumber, /^AO-\d{4}-\d{4}$/);
  await shot('amish-order-saved.png');

  await page.getByTestId('nav-orders').click();
  await page.getByTestId('metric-ready-count').waitFor();
  assert.equal((await page.getByTestId('metric-ready-count').innerText()).trim(), '1');
  assert.match(await page.getByTestId('metric-ready-total').innerText(), /\$427\.99/);
  assert.match(await page.getByTestId('metric-pv').innerText(), /^12$/);
  await page.getByTestId(`order-${orderNumber}`).click();
  await page.getByTestId('order-status').selectOption('processed');
  await page.locator('.status-processed').waitFor();
  await page.getByTestId('order-status').selectOption('ready');
  await page.locator('.status-ready').waitFor();

  await page.getByTestId('edit-order').click();
  await page.getByTestId('customer-name').waitFor();
  assert.equal(await page.getByTestId('customer-name').inputValue(), 'Yoder, Ada');
  assert.equal(await page.getByTestId('customer-email').inputValue(), '');

  await page.getByTestId('nav-settings').click();
  await page.getByTestId('settings-email').fill('corp-orders@example.com');
  await page.getByTestId('settings-rep').fill('Martha Miller');
  await page.getByTestId('settings-save').click();
  await page.getByTestId('toast').waitFor();
  await page.reload();
  await page.getByTestId('settings-email').waitFor();
  assert.equal(await page.getByTestId('settings-email').inputValue(), 'corp-orders@example.com');

  await page.getByTestId('nav-send').click();
  await page.getByTestId('select-all-ready').click();
  const box = page.getByTestId(`select-${orderNumber}`).locator('input');
  await box.waitFor();
  assert.equal(await box.isChecked(), true);
  const csvResponse = page.waitForResponse((response) => response.url().includes('/api/export.csv') && response.status() === 200);
  await page.getByTestId('download-csv').click();
  const csvResult = await csvResponse;
  const nodeCsv = await fetch(csvResult.url());
  assert.equal(nodeCsv.status, 200);
  assert.match(nodeCsv.headers.get('content-type') || '', /text\/csv/);
  const csv = Buffer.from(await nodeCsv.arrayBuffer()).toString('utf8');
  assert.match(csv, new RegExp(orderNumber));
  assert.match(csv, /Yoder, Ada/);
  assert.match(csv, /V-TEDETOX/);
  assert.match(csv, /01 BASIC/);
  assert.match(csv, /IMMUNITY PACK PLUS/);
  assert.match(csv, /29\.99/);
  assert.match(csv, /427\.99/);

  await page.getByTestId('email-preview').waitFor();
  await page.waitForFunction((number) => {
    const node = document.querySelector('[data-testid="email-preview"]');
    return node && node.value.includes(number) && node.value.includes('corp-orders@example.com');
  }, orderNumber);
  const preview = await page.getByTestId('email-preview').inputValue();
  assert.match(preview, /Preferred Member membership/);
  assert.match(preview, /\$427\.99/);
  const mailto = await page.getByTestId('open-email').getAttribute('href');
  assert.match(mailto, /^mailto:corp-orders@example.com\?/);
  await page.getByTestId('copy-email').click();
  await page.getByTestId('toast').waitFor();
  await shot('amish-send.png');

  const marked = page.waitForResponse((response) => response.url().includes('/api/orders/mark-sent') && response.status() === 200);
  await page.getByTestId('mark-sent').click();
  await marked;
  await page.getByTestId('nav-orders').click();
  await page.getByTestId(`order-${orderNumber}`).waitFor();
  assert.match(await page.getByTestId(`order-${orderNumber}`).innerText(), /Sent to Corporate/);
  assert.equal((await page.getByTestId('metric-ready-count').innerText()).trim(), '0');
  assert.equal((await page.getByTestId('metric-sent-count').innerText()).trim(), '1');

  await page.getByTestId('nav-catalog').click();
  await page.getByTestId('catalog-page-search').fill('V-TEDETOX');
  const row = page.locator('[data-testid="catalog-row"]').filter({ hasText: 'V-TEDETOX' }).first();
  await row.getByTestId('edit-catalog').click();
  assert.equal(await page.getByTestId('edit-retail-price').inputValue(), '13.5');
  assert.equal(await page.getByTestId('edit-affiliate-price').inputValue(), '9');
  await page.getByTestId('catalog-back').click();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByTestId('nav-new').click();
  await page.getByTestId('app-ready').waitFor();
  await shot('amish-desktop-new.png');

  console.log(`UI flow passed for ${orderNumber}`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  app.locals.db.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
