import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { MembershipToggle } from '../ui.jsx';
import { CATEGORIES, PAYMENT_METHODS, STATES, TIERS, tierLabel } from '@shared/constants.js';
import { formatIsoDate } from '@shared/dates.js';
import { formatMoney, formatPv, toCents } from '@shared/money.js';
import { listPrice, skuFor, summarize, tierFallbacks } from '@shared/pricing.js';
import { contentsSummary, itemHaystack } from '@shared/text.js';

const DRAFT_KEY = 'amish.composer';

function blankForm(rep) {
  const storedTier = localStorage.getItem('amish.tier');
  const tier = TIERS.some((item) => item.id === storedTier) ? storedTier : 'retail';
  return {
    orderId: null,
    priceTier: tier,
    repName: rep?.repName || '',
    repContact: rep?.repContact || '',
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    shipStreet: '',
    shipCity: '',
    shipState: '',
    shipZip: '',
    memberId: '',
    paymentMethod: 'check',
    checkNumber: '',
    paymentStatus: 'pending',
    notes: '',
    includeMembership: true,
    lines: [],
  };
}

function lineFromItem(item, tier, qty, unitPrice, priceOverridden) {
  const list = listPrice(item, tier);
  return {
    catalogItemId: item.id,
    item,
    category: item.category,
    name: item.name,
    qty,
    listPrice: list,
    unitPrice: unitPrice == null ? (list == null ? '' : Number(list).toFixed(2)) : unitPrice,
    priceOverridden: Boolean(priceOverridden),
    sku: skuFor(item, tier),
    pv: item.pv,
    gv: item.gv,
    bv: item.bv,
    contents: item.contents,
    itemCount: item.itemCount,
    scanner: item.scanner,
  };
}

function retarget(form, items) {
  if (!form) return form;
  return {
    ...form,
    lines: form.lines.map((line) => {
      const item = items.find((entry) => entry.id === line.catalogItemId);
      if (!item) return line;
      const list = listPrice(item, form.priceTier);
      const keepCustom = line.priceOverridden;
      const nextUnit = keepCustom ? line.unitPrice : (list == null ? '' : Number(list).toFixed(2));
      return {
        ...line,
        item,
        name: item.name,
        category: item.category,
        pv: item.pv,
        gv: item.gv,
        bv: item.bv,
        contents: item.contents,
        itemCount: item.itemCount,
        scanner: item.scanner,
        sku: skuFor(item, form.priceTier),
        listPrice: list,
        unitPrice: nextUnit,
        priceOverridden: keepCustom && (list == null || toCents(nextUnit) !== toCents(list)),
      };
    }),
  };
}

async function hydrateNew(items) {
  const settings = await api.settings().catch(() => ({ repName: '', repContact: '' }));
  const storedName = localStorage.getItem('amish.repName');
  const storedContact = localStorage.getItem('amish.repContact');
  const base = blankForm({
    repName: storedName === null ? (settings.repName || '') : storedName,
    repContact: storedContact === null ? (settings.repContact || '') : storedContact,
  });
  const raw = sessionStorage.getItem(DRAFT_KEY);
  if (!raw) return base;
  try {
    const saved = JSON.parse(raw);
    const tier = TIERS.some((item) => item.id === saved.priceTier) ? saved.priceTier : base.priceTier;
    const lines = (saved.lines || []).flatMap((line) => {
      const item = items.find((entry) => entry.id === line.catalogItemId && entry.active);
      if (!item) return [];
      return [lineFromItem(item, tier, Number(line.qty) || 1, line.unitPrice ?? '', line.priceOverridden)];
    });
    return {
      ...base,
      ...saved,
      orderId: null,
      priceTier: tier,
      lines,
      repName: saved.repName ?? base.repName,
      repContact: saved.repContact ?? base.repContact,
    };
  } catch {
    return base;
  }
}

function orderToForm(order, items) {
  return {
    orderId: order.id,
    priceTier: order.priceTier,
    repName: order.repName,
    repContact: order.repContact,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail,
    shipStreet: order.shipStreet,
    shipCity: order.shipCity,
    shipState: order.shipState,
    shipZip: order.shipZip,
    memberId: order.memberId,
    paymentMethod: order.paymentMethod,
    checkNumber: order.checkNumber,
    paymentStatus: order.paymentStatus,
    notes: order.notes,
    includeMembership: order.includeMembership,
    lines: order.lines.map((line) => {
      const item = items.find((entry) => entry.id === line.catalogItemId) || line.catalog;
      if (!item) {
        return {
          catalogItemId: line.catalogItemId,
          item: null,
          category: line.category,
          name: line.name,
          qty: line.qty,
          listPrice: line.listPrice,
          unitPrice: Number(line.unitPrice).toFixed(2),
          priceOverridden: line.priceOverridden,
          sku: line.sku,
          pv: line.pv,
          gv: line.gv,
          bv: line.bv,
          contents: line.contents,
          itemCount: line.itemCount,
          scanner: line.scanner,
        };
      }
      return {
        ...lineFromItem(item, order.priceTier, line.qty, Number(line.unitPrice).toFixed(2), line.priceOverridden),
        listPrice: listPrice(item, order.priceTier),
      };
    }),
  };
}

function worthSaving(form) {
  return Boolean(
    form.lines.length
    || form.customerName
    || form.customerPhone
    || form.shipStreet
    || form.notes
    || form.customerEmail
    || form.memberId,
  );
}

function validate(form) {
  const errors = [];
  if (!form.lines.length) errors.push('Add at least one item.');
  for (const line of form.lines) {
    if (toCents(line.unitPrice) == null) {
      errors.push(line.listPrice == null
        ? `${line.name} has no ${tierLabel(form.priceTier)} price. Enter a unit price or use a fallback.`
        : `Enter a unit price for ${line.name}.`);
    } else if (toCents(line.unitPrice) < 0) {
      errors.push(`Unit price for ${line.name} cannot be negative.`);
    }
  }
  if (!form.repName.trim()) errors.push('Sales rep name is required.');
  if (!form.customerName.trim()) errors.push('Customer full name is required.');
  const digits = form.customerPhone.replace(/\D/g, '');
  if (digits.length < 7) errors.push('Enter a customer phone number with at least 7 digits.');
  if (form.customerEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.customerEmail.trim())) {
    errors.push('Email is optional. If you enter one, use a valid address.');
  }
  if (!form.shipStreet.trim()) errors.push('Street address is required.');
  if (!form.shipCity.trim()) errors.push('City is required.');
  if (!form.shipState) errors.push('Choose a state.');
  if (!/^\d{5}(-\d{4})?$/.test(form.shipZip.trim())) errors.push('Enter a 5-digit ZIP code.');
  return errors;
}

function toPayload(form, status) {
  return {
    status,
    priceTier: form.priceTier,
    repName: form.repName,
    repContact: form.repContact,
    customerName: form.customerName,
    customerPhone: form.customerPhone,
    customerEmail: form.customerEmail,
    shipStreet: form.shipStreet,
    shipCity: form.shipCity,
    shipState: form.shipState,
    shipZip: form.shipZip,
    memberId: form.memberId,
    paymentMethod: form.paymentMethod,
    checkNumber: form.paymentMethod === 'check' ? form.checkNumber : '',
    paymentStatus: form.paymentStatus,
    notes: form.notes,
    includeMembership: form.includeMembership,
    lines: form.lines.map((line) => ({
      catalogItemId: line.catalogItemId,
      qty: Number(line.qty),
      unitPrice: line.unitPrice === '' ? null : Number(line.unitPrice),
    })),
  };
}

export default function NewOrder({ orderId, catalogVersion, go, showToast, onSaved }) {
  const [catalog, setCatalog] = useState(null);
  const [meta, setMeta] = useState(null);
  const [form, setForm] = useState(null);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('product');
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState('');
  const [saved, setSaved] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saveVisible, setSaveVisible] = useState(false);
  const formRef = useRef(null);
  const loadedFor = useRef(null);
  formRef.current = form;

  useEffect(() => {
    let cancel = false;
    api.catalog().then((data) => {
      if (cancel) return;
      setCatalog(data.items);
      setMeta(data);
      setLoadError('');
    }).catch((error) => {
      if (!cancel) setLoadError(error.message);
    });
    return () => { cancel = true; };
  }, [catalogVersion]);

  useEffect(() => {
    if (!catalog) return undefined;
    let cancel = false;
    (async () => {
      if (!orderId) {
        loadedFor.current = null;
        const current = formRef.current;
        if (current && !current.orderId) {
          setForm(retarget(current, catalog));
          return;
        }
        const next = await hydrateNew(catalog);
        if (!cancel) {
          setForm(next);
          setSaved(null);
        }
        return;
      }
      if (loadedFor.current === orderId && formRef.current?.orderId === orderId) {
        setForm((current) => retarget(current, catalog));
        return;
      }
      try {
        const order = await api.order(orderId);
        if (cancel) return;
        loadedFor.current = orderId;
        setForm(orderToForm(order, catalog));
        setSaved(null);
        setErrors([]);
      } catch (error) {
        if (!cancel) setLoadError(error.message);
      }
    })();
    return () => { cancel = true; };
  }, [catalog, orderId]);

  useEffect(() => {
    const onSettings = (event) => {
      setForm((current) => {
        if (!current || current.orderId || current.lines.length || current.customerName) return current;
        return {
          ...current,
          repName: current.repName || event.detail.repName || '',
          repContact: current.repContact || event.detail.repContact || '',
        };
      });
    };
    window.addEventListener('amish-settings', onSettings);
    return () => window.removeEventListener('amish-settings', onSettings);
  }, []);

  useEffect(() => {
    if (!form || form.orderId || saved) return;
    if (!worthSaving(form)) {
      sessionStorage.removeItem(DRAFT_KEY);
      return;
    }
    const slim = {
      ...form,
      lines: form.lines.map((line) => ({
        catalogItemId: line.catalogItemId,
        qty: line.qty,
        unitPrice: line.unitPrice,
        priceOverridden: line.priceOverridden,
      })),
    };
    delete slim.item;
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(slim));
  }, [form, saved]);

  useEffect(() => {
    if (saved) return undefined;
    const update = () => {
      const checkout = document.getElementById('checkout');
      if (!checkout) return;
      const top = checkout.getBoundingClientRect().top;
      setSaveVisible(top < window.innerHeight * 0.78);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [form, saved]);

  const activeItems = useMemo(() => (catalog || []).filter((item) => item.active), [catalog]);
  const needle = query.trim().toLowerCase();
  const counts = useMemo(() => {
    const next = { product: 0, starter_pack: 0, bundle: 0 };
    for (const item of activeItems) {
      if (!needle || itemHaystack(item).includes(needle)) next[item.category] += 1;
    }
    return next;
  }, [activeItems, needle]);

  useEffect(() => {
    if (!needle) return;
    if (counts[tab] > 0) return;
    const other = CATEGORIES.find((category) => counts[category.id] > 0);
    if (other) setTab(other.id);
  }, [needle, counts, tab]);

  const shown = activeItems.filter((item) => item.category === tab && (!needle || itemHaystack(item).includes(needle)));
  const summary = summarize(form?.lines || [], Boolean(form?.includeMembership));

  function setField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  function rememberRep(name, value) {
    setField(name, value);
    localStorage.setItem(name === 'repName' ? 'amish.repName' : 'amish.repContact', value);
  }

  function changeTier(next) {
    localStorage.setItem('amish.tier', next);
    setForm((current) => ({
      ...current,
      priceTier: next,
      lines: current.lines.map((line) => {
        if (!line.item) return line;
        const list = listPrice(line.item, next);
        return {
          ...line,
          listPrice: list,
          unitPrice: list == null ? '' : Number(list).toFixed(2),
          priceOverridden: false,
          sku: skuFor(line.item, next),
        };
      }),
    }));
  }

  function setQty(item, qty) {
    setForm((current) => {
      const existing = current.lines.find((line) => line.catalogItemId === item.id);
      let lines;
      if (qty <= 0) lines = current.lines.filter((line) => line.catalogItemId !== item.id);
      else if (existing) lines = current.lines.map((line) => (line.catalogItemId === item.id ? { ...line, qty } : line));
      else lines = [...current.lines, lineFromItem(item, current.priceTier, qty)];
      const hasPack = lines.some((line) => line.category === 'starter_pack' && line.qty > 0);
      return {
        ...current,
        lines,
        includeMembership: hasPack ? current.includeMembership : true,
      };
    });
  }

  function setUnitPrice(id, value) {
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line) => {
        if (line.catalogItemId !== id) return line;
        const cents = toCents(value);
        const listCents = toCents(line.listPrice);
        return {
          ...line,
          unitPrice: value,
          priceOverridden: cents == null || listCents == null || cents !== listCents,
        };
      }),
    }));
  }

  function blurPrice(id) {
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line) => {
        if (line.catalogItemId !== id) return line;
        const cents = toCents(line.unitPrice);
        if (cents == null) return line;
        return { ...line, unitPrice: (cents / 100).toFixed(2) };
      }),
    }));
  }

  function applyFallback(item, price) {
    setForm((current) => {
      const existing = current.lines.find((line) => line.catalogItemId === item.id);
      const unit = Number(price).toFixed(2);
      const list = listPrice(item, current.priceTier);
      const line = {
        ...(existing || lineFromItem(item, current.priceTier, 1)),
        qty: existing ? existing.qty : 1,
        unitPrice: unit,
        listPrice: list,
        priceOverridden: toCents(unit) !== toCents(list),
      };
      const lines = existing
        ? current.lines.map((entry) => (entry.catalogItemId === item.id ? line : entry))
        : [...current.lines, line];
      const hasPack = lines.some((entry) => entry.category === 'starter_pack');
      return { ...current, lines, includeMembership: hasPack ? current.includeMembership : true };
    });
  }

  function resetPrice(id) {
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line) => (
        line.catalogItemId === id && line.listPrice != null
          ? { ...line, unitPrice: Number(line.listPrice).toFixed(2), priceOverridden: false }
          : line
      )),
    }));
  }

  function scrollCheckout() {
    document.getElementById('checkout')?.scrollIntoView({ behavior: 'auto', block: 'start' });
  }

  async function save(status) {
    const nextErrors = validate(form);
    setErrors(nextErrors);
    if (nextErrors.length) {
      document.getElementById('checkout')?.scrollIntoView({ behavior: 'auto', block: 'start' });
      return;
    }
    setSaving(status);
    try {
      const order = form.orderId
        ? await api.updateOrder(form.orderId, toPayload(form, status))
        : await api.createOrder(toPayload(form, status));
      if (!form.orderId) sessionStorage.removeItem(DRAFT_KEY);
      localStorage.setItem('amish.repName', form.repName);
      localStorage.setItem('amish.repContact', form.repContact);
      setSaved(order);
      setErrors([]);
      onSaved?.(order);
      showToast(`${order.orderNumber} saved`);
    } catch (error) {
      setErrors([error.message]);
    } finally {
      setSaving('');
    }
  }

  function startAnother() {
    sessionStorage.removeItem(DRAFT_KEY);
    setSaved(null);
    setErrors([]);
    setQuery('');
    if (orderId) {
      loadedFor.current = null;
      go('#new');
      return;
    }
    const storedName = localStorage.getItem('amish.repName');
    const storedContact = localStorage.getItem('amish.repContact');
    setForm(blankForm({
      repName: storedName === null ? form.repName : storedName,
      repContact: storedContact === null ? form.repContact : storedContact,
    }));
  }

  if (loadError && !catalog) {
    return (
      <section className="page-narrow">
        <h1>New order</h1>
        <div className="banner warn" role="alert">{loadError}</div>
      </section>
    );
  }

  if (!form || !catalog) {
    return (
      <section className="page-narrow">
        <p className="eyebrow">Vital Health Global</p>
        <h1>New order</h1>
        <p className="muted">Loading the price list…</p>
      </section>
    );
  }

  if (saved) {
    return (
      <section className="page-narrow success-card" data-testid="app-ready">
        <p className="eyebrow">Order saved</p>
        <h1 data-testid="order-number">{saved.orderNumber}</h1>
        <p className="lede">
          {saved.customerName} · {formatMoney(saved.total)} · {saved.status === 'ready' ? 'Ready for corporate' : 'Draft'}
        </p>
        <div className="save-row">
          <button type="button" className="btn primary" onClick={() => go(`#order/${saved.id}`)}>View order</button>
          <button type="button" className="btn secondary" onClick={() => go(`#send/${saved.id}`)}>Send this order</button>
          <button type="button" className="btn secondary" data-testid="start-another" onClick={startAnother}>Start another order</button>
        </div>
      </section>
    );
  }

  const qtyOf = (id) => form.lines.find((line) => line.catalogItemId === id)?.qty || 0;

  return (
    <div className="order-page" data-testid="app-ready">
      <header className="page-head">
        <p className="eyebrow">Vital Health Global{meta?.effective ? ` · Price list ${meta.priceList} · ${formatIsoDate(meta.effective)}` : ''}</p>
        <h1>{form.orderId ? `Edit order` : 'New order'}</h1>
        <p className="lede">Write the order on the phone, then save it as a draft or mark it ready for corporate.</p>
      </header>

      <div className="order-layout">
        <section className="catalog-pane">
          <div className="tiers" role="group" aria-label="Price tier">
            {TIERS.map((tier) => (
              <button
                key={tier.id}
                type="button"
                data-testid={`tier-${tier.id}`}
                aria-pressed={form.priceTier === tier.id}
                onClick={() => changeTier(tier.id)}
              >
                {tier.short}
              </button>
            ))}
          </div>
          <p className="tier-hint">
            Charging <strong>{tierLabel(form.priceTier)}</strong>. Changing the tier recalculates every line and clears custom prices.
          </p>

          <label className="search">
            <span className="sr-only">Search the catalog</span>
            <input
              data-testid="catalog-search"
              type="search"
              placeholder="Search products, packs, or bundles"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
            />
          </label>

          <div className="tabs" role="tablist" aria-label="Catalog">
            {CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                role="tab"
                data-testid={`tab-${category.id}`}
                aria-selected={tab === category.id}
                onClick={() => setTab(category.id)}
              >
                {category.short}
                <span>{counts[category.id]}</span>
              </button>
            ))}
          </div>

          {summary.hasPack ? (
            <MembershipToggle
              checked={form.includeMembership}
              onChange={(checked) => setField('includeMembership', checked)}
              testId="membership-toggle"
            />
          ) : null}

          {form.lines.length > 0 ? (
            <div className="in-order" data-testid="in-order">
              {form.lines.map((line) => (
                <button key={line.catalogItemId} type="button" onClick={scrollCheckout}>
                  <span>{line.qty} × {line.name}</span>
                  <strong>{toCents(line.unitPrice) == null ? 'Set price' : formatMoney((toCents(line.unitPrice) * line.qty) / 100)}</strong>
                </button>
              ))}
            </div>
          ) : null}

          <div className="catalog-list">
            {shown.length === 0 ? <p className="empty">Nothing in this tab matches that search.</p> : null}
            {shown.map((item) => {
              const qty = qtyOf(item.id);
              const price = listPrice(item, form.priceTier);
              const line = form.lines.find((entry) => entry.catalogItemId === item.id);
              const fallbacks = price == null ? tierFallbacks(item, form.priceTier) : [];
              return (
                <article
                  key={item.id}
                  className={qty > 0 ? 'product-card in-cart' : 'product-card'}
                  data-testid="catalog-card"
                  data-name={item.name}
                  data-item-id={item.id}
                >
                  <div className="product-top">
                    <div>
                      <h2>{item.name}</h2>
                      <p className="meta">
                        {item.category === 'product' && item.pv != null ? <span>PV {formatPv(item.pv)}</span> : null}
                        {item.category === 'product' && item.scanner ? <span className="badge scanner">Scanner</span> : null}
                        {item.category === 'starter_pack' ? (
                          <span>{item.itemCount} items · GV {formatPv(item.gv)} · BV {formatPv(item.bv)}</span>
                        ) : null}
                        {item.category === 'starter_pack' && item.scanner ? <span className="badge scanner">Includes scanner</span> : null}
                        {item.category === 'bundle' && item.itemCount ? <span>{item.itemCount} included</span> : null}
                        {item.category === 'bundle' && (line?.sku || skuFor(item, form.priceTier)) ? (
                          <span>SKU {line?.sku || skuFor(item, form.priceTier)}</span>
                        ) : null}
                      </p>
                    </div>
                  </div>
                  {item.category === 'starter_pack' ? (
                    <p className="pack-note">Official pack price on every tier. The $29.99 membership is not included.</p>
                  ) : null}
                  {item.category === 'starter_pack' && item.affiliateValue != null ? (
                    <p className="meta">Products inside are worth {formatMoney(item.affiliateValue)} at affiliate prices.</p>
                  ) : null}
                  <div className="price-row">
                    <div className="price-tag" data-testid="card-price">
                      {price == null ? (
                        <>
                          <span className="badge na">N/A</span>
                          <span className="muted">No {TIERS.find((tier) => tier.id === form.priceTier)?.short.toLowerCase()} price</span>
                        </>
                      ) : (
                        <strong>{formatMoney(price)}</strong>
                      )}
                    </div>
                    <div className="stepper">
                      <button
                        type="button"
                        aria-label={`Remove one ${item.name}`}
                        disabled={qty === 0}
                        onClick={() => setQty(item, qty - 1)}
                      >
                        −
                      </button>
                      <input
                        aria-label={`Quantity for ${item.name}`}
                        inputMode="numeric"
                        value={qty}
                        onChange={(event) => {
                          const value = event.target.value.trim();
                          if (/^\d{1,3}$/.test(value)) setQty(item, Math.min(999, Number(value)));
                        }}
                      />
                      <button type="button" aria-label={`Add one ${item.name}`} onClick={() => setQty(item, qty + 1)}>+</button>
                    </div>
                  </div>
                  {price == null ? (
                    <div className="fallbacks">
                      {fallbacks.map((fallback) => (
                        <button
                          key={fallback.tier}
                          type="button"
                          onClick={() => applyFallback(item, fallback.price)}
                        >
                          Use {fallback.label} {formatMoney(fallback.price)}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {line && (line.priceOverridden || line.listPrice == null) ? (
                    <label className="field compact-field">
                      <span>
                        Unit price
                        {line.priceOverridden && line.listPrice != null ? <em className="badge custom">Custom</em> : null}
                        {line.listPrice == null ? <em className="badge na">N/A</em> : null}
                      </span>
                      <input
                        data-price-for={item.id}
                        inputMode="decimal"
                        aria-label={`Unit price for ${item.name}`}
                        value={line.unitPrice}
                        placeholder="0.00"
                        onChange={(event) => setUnitPrice(item.id, event.target.value)}
                        onBlur={() => blurPrice(item.id)}
                      />
                      {line.listPrice != null && line.priceOverridden ? (
                        <button type="button" className="text-btn" onClick={() => resetPrice(item.id)}>
                          Reset to {formatMoney(line.listPrice)}
                        </button>
                      ) : null}
                    </label>
                  ) : null}
                  {item.contents?.length ? (
                    <details>
                      <summary>What's included</summary>
                      <ul>
                        {item.contents.map((row) => <li key={`${row.item}-${row.qty}`}>{row.qty} × {row.item}</li>)}
                      </ul>
                    </details>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>

        <form id="checkout" className="ticket" onSubmit={(event) => event.preventDefault()}>
          <div className="ticket-body">
            <h2>Order details</h2>
            {form.lines.length === 0 ? <p className="empty">No items yet. Add products, a starter pack, or a bundle.</p> : null}
            <div className="ticket-lines">
              {form.lines.map((line) => (
                <div key={line.catalogItemId} className="line-edit">
                  <div className="line-head">
                    <strong>{line.name}</strong>
                    <button type="button" className="text-btn" onClick={() => setQty(line.item || { id: line.catalogItemId, category: line.category }, 0)}>
                      Remove
                    </button>
                  </div>
                  <p className="meta">
                    {line.category === 'starter_pack' ? 'Starter pack' : line.category === 'bundle' ? 'Bundle' : 'Single product'}
                    {line.sku ? ` · SKU ${line.sku}` : ''}
                    {line.pv != null ? ` · PV ${formatPv(line.pv)} each` : ''}
                    {line.gv != null ? ` · GV ${formatPv(line.gv)} · BV ${formatPv(line.bv)}` : ''}
                  </p>
                  <div className="line-controls">
                    <div className="stepper">
                      <button type="button" aria-label={`Remove one ${line.name}`} onClick={() => line.item && setQty(line.item, line.qty - 1)}>−</button>
                      <input aria-label={`Quantity for ${line.name}`} inputMode="numeric" value={line.qty} onChange={(event) => {
                        const value = event.target.value.trim();
                        if (/^\d{1,3}$/.test(value) && line.item) setQty(line.item, Math.min(999, Number(value)));
                      }} />
                      <button type="button" aria-label={`Add one ${line.name}`} onClick={() => line.item && setQty(line.item, line.qty + 1)}>+</button>
                    </div>
                    <label className="field compact-field">
                      <span>
                        Unit price
                        {line.priceOverridden && line.listPrice != null ? <em className="badge custom">Custom</em> : null}
                        {line.listPrice == null ? <em className="badge na">N/A</em> : null}
                      </span>
                      <input
                        inputMode="decimal"
                        aria-label={`Unit price for ${line.name}`}
                        value={line.unitPrice}
                        placeholder="0.00"
                        onChange={(event) => setUnitPrice(line.catalogItemId, event.target.value)}
                        onBlur={() => blurPrice(line.catalogItemId)}
                      />
                    </label>
                    <strong className="line-money">
                      {toCents(line.unitPrice) == null ? '—' : formatMoney((toCents(line.unitPrice) * line.qty) / 100)}
                    </strong>
                  </div>
                  {line.listPrice == null ? (
                    <div className="fallbacks">
                      {tierFallbacks(line.item, form.priceTier).map((fallback) => (
                        <button key={fallback.tier} type="button" onClick={() => line.item && applyFallback(line.item, fallback.price)}>
                          Use {fallback.label} {formatMoney(fallback.price)}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {line.contents?.length ? <p className="contents-inline">{contentsSummary(line.contents)}</p> : null}
                </div>
              ))}
            </div>

            {summary.hasPack ? (
              <MembershipToggle
                checked={form.includeMembership}
                onChange={(checked) => setField('includeMembership', checked)}
                testId="membership-toggle-checkout"
              />
            ) : null}

            <dl className="totals">
              <div><dt>Items</dt><dd>{summary.itemCount}</dd></div>
              <div><dt>Subtotal</dt><dd>{formatMoney(summary.subtotal)}</dd></div>
              <div><dt>Membership</dt><dd>{summary.membership ? formatMoney(summary.membership) : '—'}</dd></div>
              <div><dt>Product PV</dt><dd>{summary.pvKnown ? formatPv(summary.totalPv) : '—'}</dd></div>
              {summary.totalGv ? <div><dt>Pack GV / BV</dt><dd>{formatPv(summary.totalGv)} / {formatPv(summary.totalBv)}</dd></div> : null}
              <div className="grand"><dt>Order total</dt><dd data-testid="order-total">{formatMoney(summary.total)}</dd></div>
            </dl>
            {summary.needsPrice ? (
              <p className="banner warn" data-testid="price-warning">Enter a price for every N/A item before saving.</p>
            ) : null}

            <h3>Sales rep</h3>
            <div className="form-grid">
              <label className="field">
                <span>Sales rep name</span>
                <input data-testid="rep-name" value={form.repName} autoComplete="name" onChange={(event) => rememberRep('repName', event.target.value)} />
              </label>
              <label className="field">
                <span>Rep ID / phone <em>optional</em></span>
                <input data-testid="rep-contact" value={form.repContact} autoComplete="tel" onChange={(event) => rememberRep('repContact', event.target.value)} />
              </label>
            </div>
            <p className="hint">The rep name is remembered on this phone for the next order.</p>

            <h3>Customer</h3>
            <div className="form-grid">
              <label className="field span-2">
                <span>Customer full name</span>
                <input data-testid="customer-name" value={form.customerName} autoComplete="name" onChange={(event) => setField('customerName', event.target.value)} />
              </label>
              <label className="field">
                <span>Phone</span>
                <input data-testid="customer-phone" type="tel" inputMode="tel" autoComplete="tel" value={form.customerPhone} onChange={(event) => setField('customerPhone', event.target.value)} />
              </label>
              <label className="field">
                <span>Email <em>optional</em></span>
                <input data-testid="customer-email" type="email" inputMode="email" autoComplete="email" value={form.customerEmail} onChange={(event) => setField('customerEmail', event.target.value)} />
              </label>
            </div>
            <p className="hint">Leave email blank if the customer does not use email.</p>
            <div className="form-grid">
              <label className="field span-2">
                <span>Street</span>
                <input data-testid="ship-street" autoComplete="street-address" value={form.shipStreet} onChange={(event) => setField('shipStreet', event.target.value)} />
              </label>
              <label className="field">
                <span>City</span>
                <input data-testid="ship-city" autoComplete="address-level2" value={form.shipCity} onChange={(event) => setField('shipCity', event.target.value)} />
              </label>
              <label className="field">
                <span>State</span>
                <select data-testid="ship-state" autoComplete="address-level1" value={form.shipState} onChange={(event) => setField('shipState', event.target.value)}>
                  <option value="">Choose</option>
                  {STATES.map((state) => <option key={state.code} value={state.code}>{state.name}</option>)}
                </select>
              </label>
              <label className="field">
                <span>ZIP</span>
                <input data-testid="ship-zip" inputMode="numeric" autoComplete="postal-code" value={form.shipZip} onChange={(event) => setField('shipZip', event.target.value)} />
              </label>
              <label className="field">
                <span>Member / sponsor ID <em>optional</em></span>
                <input data-testid="member-id" value={form.memberId} onChange={(event) => setField('memberId', event.target.value)} />
              </label>
            </div>

            <h3>Payment</h3>
            <label className="field">
              <span>Payment method</span>
              <select data-testid="payment-method" value={form.paymentMethod} onChange={(event) => setField('paymentMethod', event.target.value)}>
                {PAYMENT_METHODS.map((method) => <option key={method.id} value={method.id}>{method.label}</option>)}
              </select>
            </label>
            {form.paymentMethod === 'check' ? (
              <label className="field">
                <span>Check number <em>optional</em></span>
                <input data-testid="check-number" value={form.checkNumber} onChange={(event) => setField('checkNumber', event.target.value)} />
              </label>
            ) : null}
            {form.paymentMethod === 'card_on_file' ? (
              <p className="hint">Do not enter a card number. Choose Card on File only when corporate already has the customer's card.</p>
            ) : null}
            <div className="seg" role="group" aria-label="Payment status">
              <button type="button" data-testid="payment-status-paid" aria-pressed={form.paymentStatus === 'paid'} onClick={() => setField('paymentStatus', 'paid')}>Paid</button>
              <button type="button" data-testid="payment-status-pending" aria-pressed={form.paymentStatus === 'pending'} onClick={() => setField('paymentStatus', 'pending')}>Pending</button>
            </div>
            <label className="field">
              <span>Order / shipping notes</span>
              <textarea data-testid="notes" rows={3} value={form.notes} onChange={(event) => setField('notes', event.target.value)} />
            </label>

            {errors.length ? (
              <ul className="errors" data-testid="form-errors">
                {errors.map((error) => <li key={error}>{error}</li>)}
              </ul>
            ) : null}
          </div>
          <div className="save-row">
            <button type="button" className="btn secondary" data-testid="save-draft" disabled={Boolean(saving)} onClick={() => save('draft')}>
              {saving === 'draft' ? 'Saving…' : 'Save draft'}
            </button>
            <button type="button" className="btn primary" data-testid="save-ready" disabled={Boolean(saving)} onClick={() => save('ready')}>
              {saving === 'ready' ? 'Saving…' : 'Ready for corporate'}
            </button>
          </div>
        </form>
      </div>

      <div className={saveVisible ? 'sticky-summary is-hidden' : 'sticky-summary'} data-testid="sticky-summary">
        <div className="sticky-main">
          <div>
            <strong data-testid="sticky-count">{summary.itemCount} {summary.itemCount === 1 ? 'item' : 'items'}</strong>
            <span>{summary.pvKnown ? `PV ${formatPv(summary.totalPv)}` : 'PV —'}</span>
          </div>
          <div>
            {summary.membership > 0 ? <span className="sticky-fee">Membership {formatMoney(summary.membership)}</span> : null}
            <strong data-testid="sticky-total">{summary.needsPrice ? 'Price needed' : formatMoney(summary.total)}</strong>
          </div>
        </div>
        {summary.hasPack ? (
          <MembershipToggle
            compact
            checked={form.includeMembership}
            onChange={(checked) => setField('includeMembership', checked)}
            testId="membership-toggle-sticky"
          />
        ) : null}
        <button type="button" className="btn primary" data-testid="review-order" onClick={scrollCheckout}>Customer details</button>
      </div>
    </div>
  );
}
