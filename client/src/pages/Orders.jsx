import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { StatusBadge } from '../ui.jsx';
import { STATUSES, paymentLabel, paymentStatusLabel, tierLabel } from '@shared/constants.js';
import { formatWhen } from '@shared/dates.js';
import { formatMoney, formatPv } from '@shared/money.js';
import { contentsSummary, formatAddress } from '@shared/text.js';

const FILTERS = [
  { id: '', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'ready', label: 'Ready' },
  { id: 'sent', label: 'Sent' },
  { id: 'processed', label: 'Processed' },
];

export default function Orders({ active, orderId, tick, go, showToast, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!active) return undefined;
    let cancel = false;
    api.orders().then((payload) => {
      if (!cancel) {
        setData(payload);
        setError('');
      }
    }).catch((err) => {
      if (!cancel) setError(err.message);
    });
    return () => { cancel = true; };
  }, [active, tick]);

  const orders = data?.orders || [];
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return orders.filter((order) => {
      if (filter && order.status !== filter) return false;
      if (!needle) return true;
      const hay = [order.orderNumber, order.customerName, order.customerPhone, order.repName, order.customerEmail, order.notes, order.memberId, order.checkNumber]
        .filter(Boolean).join(' ').toLowerCase();
      return hay.includes(needle);
    });
  }, [orders, filter, query]);

  if (orderId) {
    return <OrderDetail id={orderId} go={go} showToast={showToast} onChanged={onChanged} />;
  }

  const metrics = data?.metrics;

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">Track every order</p>
        <h1>Orders</h1>
      </header>
      {error ? <div className="banner warn" role="alert">{error}</div> : null}
      <div className="metrics">
        <article>
          <span>Ready to send</span>
          <strong data-testid="metric-ready-count">{metrics ? metrics.readyCount : '—'}</strong>
          <em data-testid="metric-ready-total">{metrics ? formatMoney(metrics.readyTotal) : ''}</em>
        </article>
        <article>
          <span>Sent / processed</span>
          <strong data-testid="metric-sent-count">{metrics ? metrics.sentProcessedCount : '—'}</strong>
          <em>orders</em>
        </article>
        <article>
          <span>Total PV</span>
          <strong data-testid="metric-pv">{metrics ? formatPv(metrics.totalPv) : '—'}</strong>
          <em>all orders</em>
        </article>
      </div>
      <label className="search">
        <span className="sr-only">Search orders</span>
        <input
          data-testid="order-search"
          type="search"
          placeholder="Search name, phone, or order #"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="tabs" role="tablist" aria-label="Filter orders">
        {FILTERS.map((item) => (
          <button key={item.id || 'all'} type="button" aria-selected={filter === item.id} onClick={() => setFilter(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      {!data ? <p className="muted">Loading orders…</p> : null}
      {data && visible.length === 0 ? (
        <p className="empty">{orders.length === 0 ? 'No orders yet. Write a new order and it will stay here after you close the app.' : 'No orders match that search.'}</p>
      ) : null}
      <div className="order-list">
        {visible.map((order) => (
          <button
            key={order.id}
            type="button"
            className="order-card"
            data-testid={`order-${order.orderNumber}`}
            onClick={() => go(`#order/${order.id}`)}
          >
            <span className="order-card-top">
              <strong>{order.orderNumber}</strong>
              <StatusBadge status={order.status} />
            </span>
            <span className="order-card-name">{order.customerName}</span>
            <span className="meta">
              {formatWhen(order.createdAt)} · {formatMoney(order.total)} · PV {formatPv(order.totalPv)}
            </span>
            <span className="meta">{order.repName} · {paymentLabel(order.paymentMethod)} · {paymentStatusLabel(order.paymentStatus)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function OrderDetail({ id, go, showToast, onChanged }) {
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancel = false;
    api.order(id).then((payload) => {
      if (!cancel) {
        setOrder(payload);
        setError('');
      }
    }).catch((err) => {
      if (!cancel) setError(err.message);
    });
    return () => { cancel = true; };
  }, [id]);

  async function changeStatus(status) {
    setBusy(true);
    try {
      const next = await api.setStatus(id, status);
      setOrder(next);
      onChanged?.();
      showToast(`${next.orderNumber} is ${status === 'ready' ? 'ready for corporate' : status}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function duplicate() {
    setBusy(true);
    try {
      const copy = await api.duplicate(id);
      onChanged?.();
      showToast(`Duplicated as ${copy.orderNumber}`);
      go(`#edit/${copy.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.removeOrder(id);
      onChanged?.();
      showToast('Order deleted');
      go('#orders');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function download() {
    try {
      const { blob, filename } = await api.csv([id]);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  if (error && !order) return <div className="banner warn" role="alert">{error}</div>;
  if (!order) return <p className="muted">Loading order…</p>;

  return (
    <section className="detail">
      <button type="button" className="text-btn back" onClick={() => go('#orders')}>Back to orders</button>
      <header className="page-head">
        <p className="eyebrow">{formatWhen(order.createdAt)}</p>
        <h1>{order.orderNumber}</h1>
        <StatusBadge status={order.status} />
        {order.sentAt ? <p className="hint">Sent {formatWhen(order.sentAt)}</p> : null}
      </header>
      {error ? <div className="banner warn" role="alert">{error}</div> : null}
      <label className="field">
        <span>Status</span>
        <select data-testid="order-status" value={order.status} disabled={busy} onChange={(event) => changeStatus(event.target.value)}>
          {STATUSES.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}
        </select>
      </label>
      <p className="hint">Changing the status saves immediately.</p>

      <div className="detail-grid">
        <article>
          <h2>Customer</h2>
          <p><strong>{order.customerName}</strong></p>
          <p>{order.customerPhone}</p>
          <p>{order.customerEmail || 'No email'}</p>
          <p>{formatAddress(order)}</p>
          {order.memberId ? <p>Member / sponsor ID {order.memberId}</p> : null}
        </article>
        <article>
          <h2>Rep & payment</h2>
          <p>{order.repName}{order.repContact ? ` · ${order.repContact}` : ''}</p>
          <p>{tierLabel(order.priceTier)}</p>
          <p>
            {paymentLabel(order.paymentMethod)}
            {order.paymentMethod === 'check' && order.checkNumber ? ` #${order.checkNumber}` : ''}
            {' · '}{paymentStatusLabel(order.paymentStatus)}
          </p>
          {order.notes ? <p>Notes: {order.notes}</p> : null}
        </article>
      </div>

      <h2>Items</h2>
      <div className="ticket-lines">
        {order.lines.map((line) => (
          <article key={line.id} className="line-edit">
            <div className="line-head">
              <strong>{line.qty} × {line.name}</strong>
              <strong>{formatMoney(line.lineTotal)}</strong>
            </div>
            <p className="meta">
              {formatMoney(line.unitPrice)} each
              {line.priceOverridden ? ' · Custom price' : ''}
              {line.listPrice == null ? ' · No list price for this tier' : ''}
              {line.linePv != null ? ` · PV ${formatPv(line.linePv)}` : ''}
              {line.gv != null ? ` · GV ${formatPv(line.gv)} · BV ${formatPv(line.bv)}` : ''}
              {line.sku ? ` · SKU ${line.sku}` : ''}
            </p>
            {line.scanner ? <p className="meta">Includes a scanner</p> : null}
            {line.contents?.length ? <p className="contents-inline">{contentsSummary(line.contents)}</p> : null}
          </article>
        ))}
      </div>
      <dl className="totals">
        <div><dt>Subtotal</dt><dd>{formatMoney(order.subtotal)}</dd></div>
        <div><dt>Membership</dt><dd>{order.membershipFee ? formatMoney(order.membershipFee) : '—'}</dd></div>
        <div><dt>Product PV</dt><dd>{formatPv(order.totalPv)}</dd></div>
        {order.totalGv ? <div><dt>Pack GV / BV</dt><dd>{formatPv(order.totalGv)} / {formatPv(order.totalBv)}</dd></div> : null}
        <div className="grand"><dt>Order total</dt><dd>{formatMoney(order.total)}</dd></div>
      </dl>

      <div className="save-row">
        <button type="button" className="btn primary" data-testid="edit-order" onClick={() => go(`#edit/${order.id}`)}>Edit</button>
        <button type="button" className="btn secondary" data-testid="duplicate-order" disabled={busy} onClick={duplicate}>Duplicate</button>
        <button type="button" className="btn secondary" onClick={download}>Download CSV</button>
        <button type="button" className="btn secondary" onClick={() => go(`#send/${order.id}`)}>Email / send</button>
        <button type="button" className="btn danger" data-testid="delete-order" onClick={() => setConfirming(true)}>Delete</button>
      </div>

      {confirming ? (
        <div className="modal-back" data-testid="confirm-delete">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="delete-title">
            <h3 id="delete-title">Delete {order.orderNumber}?</h3>
            <p>This permanently removes the order from Amish Orders.</p>
            <div className="save-row">
              <button type="button" className="btn danger" data-testid="confirm-delete-yes" disabled={busy} onClick={remove}>Delete order</button>
              <button type="button" className="btn secondary" data-testid="confirm-delete-no" onClick={() => setConfirming(false)}>Keep order</button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
