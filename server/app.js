import express from 'express';
import fs from 'fs';
import path from 'path';
import { defaultDbPath, openDatabase, rootDir } from './db.js';
import { httpError } from './http.js';
import * as catalog from './catalog.js';
import * as orders from './orders.js';
import { getSettings, saveSettings } from './settings.js';
import { ordersToCsv } from '../shared/csv.js';
import { buildEmail } from '../shared/email.js';
import { formatDay } from '../shared/dates.js';

const distDir = path.join(rootDir, 'client', 'dist');

function route(fn) {
  return (req, res, next) => {
    try {
      fn(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

function numericId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw httpError(404, 'Not found.');
  return id;
}

export function createApp(dbPath = defaultDbPath()) {
  const db = openDatabase(dbPath);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'amish-orders' });
  });

  app.get('/api/catalog', route((req, res) => {
    const settings = getSettings(db);
    res.json({
      items: catalog.listCatalog(db),
      priceList: settings.priceList,
      effective: settings.effective,
      currency: settings.currency,
    });
  }));

  app.post('/api/catalog', route((req, res) => {
    res.status(201).json(catalog.createCatalogItem(db, req.body || {}));
  }));

  app.put('/api/catalog/:id', route((req, res) => {
    res.json(catalog.updateCatalogItem(db, numericId(req), req.body || {}));
  }));

  app.delete('/api/catalog/:id', route((req, res) => {
    res.json(catalog.setCatalogActive(db, numericId(req), false));
  }));

  app.post('/api/catalog/:id/restore', route((req, res) => {
    res.json(catalog.setCatalogActive(db, numericId(req), true));
  }));

  app.get('/api/settings', route((req, res) => {
    res.json(getSettings(db));
  }));

  app.put('/api/settings', route((req, res) => {
    res.json(saveSettings(db, req.body || {}));
  }));

  app.get('/api/orders', route((req, res) => {
    res.json({
      metrics: orders.orderMetrics(db),
      orders: orders.listOrders(db, { status: req.query.status || '', q: req.query.q || '' }),
    });
  }));

  app.post('/api/orders', route((req, res) => {
    res.status(201).json(orders.createOrder(db, req.body || {}));
  }));

  app.post('/api/orders/mark-sent', route((req, res) => {
    res.json({ orders: orders.markSent(db, req.body?.ids) });
  }));

  app.post('/api/email-preview', route((req, res) => {
    const selected = orders.getOrdersByIds(db, req.body?.ids);
    const settings = getSettings(db);
    res.json(buildEmail(selected, settings.corporateEmail));
  }));

  app.get('/api/export.csv', route((req, res) => {
    const ids = String(req.query.ids || '').split(',').map((part) => part.trim()).filter(Boolean);
    const selected = orders.getOrdersByIds(db, ids);
    const csv = ordersToCsv(selected);
    const filename = `amish-orders-${formatDay(new Date().toISOString())}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }));

  app.get('/api/orders/:id', route((req, res) => {
    const order = orders.getOrder(db, numericId(req));
    if (!order) throw httpError(404, 'Order not found.');
    res.json(order);
  }));

  app.put('/api/orders/:id', route((req, res) => {
    res.json(orders.updateOrder(db, numericId(req), req.body || {}));
  }));

  app.patch('/api/orders/:id/status', route((req, res) => {
    res.json(orders.setStatus(db, numericId(req), req.body?.status));
  }));

  app.post('/api/orders/:id/duplicate', route((req, res) => {
    res.status(201).json(orders.duplicateOrder(db, numericId(req)));
  }));

  app.delete('/api/orders/:id', route((req, res) => {
    orders.deleteOrder(db, numericId(req));
    res.json({ ok: true });
  }));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  const indexFile = path.join(distDir, 'index.html');
  if (fs.existsSync(indexFile)) {
    app.use(express.static(distDir, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.sendFile(indexFile);
    });
  }

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'The request could not be read.' });
    }
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    const message = status >= 500 ? 'Something went wrong. Please try again.' : err.message;
    res.status(status).json({ error: message });
  });

  app.locals.db = db;
  return app;
}
