import { useEffect, useMemo, useState } from 'react';
import { api, copyText } from '../api.js';
import { StatusBadge } from '../ui.jsx';
import { formatMoney } from '@shared/money.js';
import { toCents } from '@shared/money.js';

function parseIds(value) {
  return String(value || '').split(',').map((part) => Number(part)).filter((id) => Number.isInteger(id) && id > 0);
}

function mailtoHref(preview) {
  if (!preview) return '#';
  const to = preview.to || '';
  return `mailto:${to}?subject=${encodeURIComponent(preview.subject)}&body=${encodeURIComponent(preview.body)}`;
}

export default function Send({ active, preselect, tick, go, showToast, onChanged }) {
  const [orders, setOrders] = useState(null);
  const [settings, setSettings] = useState(null);
  const [selected, setSelected] = useState(() => parseIds(preselect));
  const [filter, setFilter] = useState('ready');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    setSelected(parseIds(preselect));
    if (preselect) setFilter('');
  }, [preselect]);

  useEffect(() => {
    if (!active) return undefined;
    let cancel = false;
    Promise.all([api.orders(), api.settings()]).then(([payload, prefs]) => {
      if (cancel) return;
      setOrders(payload.orders);
      setSettings(prefs);
      setError('');
    }).catch((err) => {
      if (!cancel) setError(err.message);
    });
    return () => { cancel = true; };
  }, [active, tick]);

  const visible = useMemo(() => {
    const list = orders || [];
    if (!filter) return list;
    return list.filter((order) => order.status === filter);
  }, [orders, filter]);

  const selectedKey = selected.join(',');

  useEffect(() => {
    if (!active || selected.length === 0) {
      setPreview(null);
      return undefined;
    }
    let cancel = false;
    const timer = setTimeout(() => {
      api.emailPreview(selected).then((data) => {
        if (!cancel) setPreview(data);
      }).catch((err) => {
        if (!cancel) setError(err.message);
      });
    }, 180);
    return () => {
      cancel = true;
      clearTimeout(timer);
    };
  }, [active, selectedKey]);

  function toggle(id) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function selectAllReady() {
    const ids = (orders || []).filter((order) => order.status === 'ready').map((order) => order.id);
    setSelected(ids);
    setFilter('ready');
  }

  const selectedOrders = (orders || []).filter((order) => selected.includes(order.id));
  const selectedCents = selectedOrders.reduce((sum, order) => sum + (toCents(order.total) || 0), 0);

  async function download() {
    setBusy('csv');
    setError('');
    try {
      const { blob, filename } = await api.csv(selected);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast('Spreadsheet downloaded');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function copyEmail() {
    setBusy('copy');
    setError('');
    try {
      const data = preview || await api.emailPreview(selected);
      setPreview(data);
      const ok = await copyText(data.text);
      showToast(ok ? 'Email summary copied' : 'Could not copy. Select the summary and copy it manually.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function markSent() {
    setBusy('sent');
    setError('');
    try {
      const result = await api.markSent(selected);
      showToast(`Marked ${result.orders.length} as sent to corporate`);
      onChanged?.();
      const payload = await api.orders();
      setOrders(payload.orders);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">Corporate processing</p>
        <h1>Send to corporate</h1>
        <p className="lede">Export a spreadsheet, copy an email summary, then mark the orders sent so they are not submitted twice.</p>
      </header>
      {error ? <div className="banner warn" role="alert">{error}</div> : null}
      {settings && !settings.corporateEmail ? (
        <div className="banner" data-testid="missing-email">
          <p>Add the corporate processing email in Settings so Open in email fills the To line.</p>
          <button type="button" className="btn secondary" onClick={() => go('#settings')}>Open settings</button>
        </div>
      ) : null}
      <div className="send-toolbar">
        <button type="button" className="btn secondary" data-testid="select-all-ready" onClick={selectAllReady}>
          Select all Ready for Corporate
        </button>
        <p className="meta" data-testid="selected-summary">
          {selected.length} selected · {formatMoney(selectedCents / 100)}
        </p>
      </div>
      <div className="tabs" role="tablist" aria-label="Which orders to show">
        {[
          ['ready', 'Ready'],
          ['draft', 'Draft'],
          ['sent', 'Sent'],
          ['', 'All'],
        ].map(([id, label]) => (
          <button key={label} type="button" aria-selected={filter === id} onClick={() => setFilter(id)}>{label}</button>
        ))}
      </div>
      {!orders ? <p className="muted">Loading orders…</p> : null}
      {orders && visible.length === 0 ? (
        <p className="empty">{filter === 'ready' ? 'Nothing is waiting. Orders marked Ready for Corporate show up here.' : 'No orders in this view.'}</p>
      ) : null}
      <div className="order-list">
        {visible.map((order) => (
          <label key={order.id} className="check-row" data-testid={`select-${order.orderNumber}`}>
            <input
              type="checkbox"
              checked={selected.includes(order.id)}
              onChange={() => toggle(order.id)}
              aria-label={`Select ${order.orderNumber}`}
            />
            <span>
              <span className="order-card-top">
                <strong>{order.orderNumber}</strong>
                <StatusBadge status={order.status} />
              </span>
              <span className="order-card-name">{order.customerName}</span>
              <span className="meta">{order.repName} · {formatMoney(order.total)}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="save-row">
        <button type="button" className="btn secondary" data-testid="download-csv" disabled={!selected.length || busy === 'csv'} onClick={download}>
          {busy === 'csv' ? 'Preparing…' : 'Download CSV'}
        </button>
        <button type="button" className="btn secondary" data-testid="copy-email" disabled={!selected.length || busy === 'copy'} onClick={copyEmail}>
          {busy === 'copy' ? 'Copying…' : 'Copy email summary'}
        </button>
        {preview && selected.length ? (
          <a className="btn secondary" data-testid="open-email" href={mailtoHref(preview)}>Open in email</a>
        ) : (
          <button type="button" className="btn secondary" disabled>Open in email</button>
        )}
        <button type="button" className="btn primary" data-testid="mark-sent" disabled={!selected.length || busy === 'sent'} onClick={markSent}>
          {busy === 'sent' ? 'Saving…' : 'Mark selected as sent to corporate'}
        </button>
      </div>
      <p className="hint">If a long batch is too big for your email app, use Copy email summary instead of Open in email.</p>
      <label className="field">
        <span>Email summary</span>
        <textarea data-testid="email-preview" readOnly rows={14} value={preview?.text || ''} placeholder="Select an order to preview the email." />
      </label>
    </section>
  );
}
