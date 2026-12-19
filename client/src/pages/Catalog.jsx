import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { CATEGORIES, TIERS } from '@shared/constants.js';
import { formatIsoDate } from '@shared/dates.js';
import { formatMoney, formatPv } from '@shared/money.js';
import { formatContents, itemHaystack, parseContents } from '@shared/text.js';

const EMPTY = {
  category: 'product',
  name: '',
  code: '',
  handle: '',
  skuRetail: '',
  skuAffiliate: '',
  skuInfluencer: '',
  skuLoyalty: '',
  retailPrice: '',
  affiliatePrice: '',
  influencerPrice: '',
  loyaltyPrice: '',
  pv: '',
  gv: '',
  bv: '',
  itemCount: '',
  scanner: false,
  affiliateValue: '',
  priceNote: '',
  contentsText: '',
};

function priceInput(value) {
  return value == null || value === '' ? '' : String(value);
}

function fromItem(item) {
  return {
    ...item,
    retailPrice: priceInput(item.retailPrice),
    affiliatePrice: priceInput(item.affiliatePrice),
    influencerPrice: priceInput(item.influencerPrice),
    loyaltyPrice: priceInput(item.loyaltyPrice),
    pv: priceInput(item.pv),
    gv: priceInput(item.gv),
    bv: priceInput(item.bv),
    itemCount: priceInput(item.itemCount),
    affiliateValue: priceInput(item.affiliateValue),
    contentsText: formatContents(item.contents),
    scanner: Boolean(item.scanner),
  };
}

function toBody(form) {
  const blank = (value) => (value === '' || value == null ? null : value);
  return {
    id: form.id,
    category: form.category,
    name: form.name,
    code: form.code,
    handle: form.handle,
    skuRetail: form.skuRetail,
    skuAffiliate: form.skuAffiliate,
    skuInfluencer: form.skuInfluencer,
    skuLoyalty: form.skuLoyalty,
    retailPrice: blank(form.retailPrice),
    affiliatePrice: blank(form.affiliatePrice),
    influencerPrice: blank(form.influencerPrice),
    loyaltyPrice: blank(form.loyaltyPrice),
    pv: blank(form.pv),
    gv: blank(form.gv),
    bv: blank(form.bv),
    itemCount: blank(form.itemCount),
    scanner: Boolean(form.scanner),
    affiliateValue: blank(form.affiliateValue),
    priceNote: form.priceNote,
    contents: parseContents(form.contentsText),
  };
}

export default function Catalog({ active, catalogVersion, onChanged, showToast }) {
  const [items, setItems] = useState(null);
  const [meta, setMeta] = useState(null);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('product');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!active && catalogVersion === 0) return undefined;
    let cancel = false;
    api.catalog().then((data) => {
      if (cancel) return;
      setItems(data.items);
      setMeta(data);
      setError('');
    }).catch((err) => {
      if (!cancel) setError(err.message);
    });
    return () => { cancel = true; };
  }, [active, catalogVersion]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (items || []).filter((item) => {
      if (!showArchived && !item.active) return false;
      if (item.category !== tab) return false;
      if (needle && !itemHaystack(item).includes(needle)) return false;
      return true;
    });
  }, [items, query, tab, showArchived]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.saveCatalog(toBody(editing));
      showToast(editing.id ? 'Catalog item updated' : 'Catalog item added');
      setEditing(null);
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function archive(item) {
    setError('');
    try {
      await api.archiveCatalog(item.id);
      showToast(`${item.name} archived`);
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
  }

  async function restore(item) {
    try {
      await api.restoreCatalog(item.id);
      showToast(`${item.name} restored`);
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
  }

  if (editing) {
    return (
      <section className="page-narrow">
        <button type="button" className="text-btn back" data-testid="catalog-back" onClick={() => { setEditing(null); setError(''); }}>
          Back to catalog
        </button>
        <header className="page-head">
          <p className="eyebrow">{editing.id ? 'Update prices' : 'New catalog item'}</p>
          <h1>{editing.id ? editing.name || 'Edit item' : 'Add item'}</h1>
        </header>
        <form className="ticket static-ticket" onSubmit={save}>
          <label className="field">
            <span>Category</span>
            <select value={editing.category} onChange={(event) => setEditing({ ...editing, category: event.target.value })}>
              {CATEGORIES.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Name</span>
            <input data-testid="edit-name" value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
          </label>
          <label className="field">
            <span>Code <em>optional</em></span>
            <input value={editing.code || ''} onChange={(event) => setEditing({ ...editing, code: event.target.value })} />
          </label>
          <div className="price-grid">
            {TIERS.map((tier) => {
              const field = `${tier.id}Price`;
              return (
                <label key={tier.id} className="field">
                  <span>{tier.label}</span>
                  <input
                    data-testid={`edit-${tier.id}-price`}
                    inputMode="decimal"
                    placeholder="N/A"
                    value={editing[field]}
                    onChange={(event) => setEditing({ ...editing, [field]: event.target.value })}
                  />
                </label>
              );
            })}
          </div>
          <p className="hint">Leave a price blank when that tier is N/A. Reps can type a custom price on the order.</p>
          <div className="form-grid">
            <label className="field"><span>PV</span><input inputMode="decimal" value={editing.pv} onChange={(event) => setEditing({ ...editing, pv: event.target.value })} /></label>
            <label className="field"><span>GV</span><input inputMode="decimal" value={editing.gv} onChange={(event) => setEditing({ ...editing, gv: event.target.value })} /></label>
            <label className="field"><span>BV</span><input inputMode="decimal" value={editing.bv} onChange={(event) => setEditing({ ...editing, bv: event.target.value })} /></label>
            <label className="field"><span>Item count</span><input inputMode="numeric" value={editing.itemCount} onChange={(event) => setEditing({ ...editing, itemCount: event.target.value })} /></label>
          </div>
          <div className="form-grid">
            <label className="field"><span>Retail SKU</span><input value={editing.skuRetail || ''} onChange={(event) => setEditing({ ...editing, skuRetail: event.target.value })} /></label>
            <label className="field"><span>Affiliate SKU</span><input value={editing.skuAffiliate || ''} onChange={(event) => setEditing({ ...editing, skuAffiliate: event.target.value })} /></label>
            <label className="field"><span>Influencer SKU</span><input value={editing.skuInfluencer || ''} onChange={(event) => setEditing({ ...editing, skuInfluencer: event.target.value })} /></label>
            <label className="field"><span>Loyalty SKU</span><input value={editing.skuLoyalty || ''} onChange={(event) => setEditing({ ...editing, skuLoyalty: event.target.value })} /></label>
          </div>
          <label className="switch">
            <input type="checkbox" checked={Boolean(editing.scanner)} onChange={(event) => setEditing({ ...editing, scanner: event.target.checked })} />
            <span className="switch-copy"><strong>Includes or is a scanner</strong></span>
          </label>
          <label className="field">
            <span>Note</span>
            <textarea rows={3} value={editing.priceNote || ''} onChange={(event) => setEditing({ ...editing, priceNote: event.target.value })} />
          </label>
          <label className="field">
            <span>Contents, one per line</span>
            <textarea rows={8} value={editing.contentsText} onChange={(event) => setEditing({ ...editing, contentsText: event.target.value })} placeholder={'V-TEDETOX x 4'} />
          </label>
          {editing.handle ? <p className="hint">Shopify handle: {editing.handle}</p> : null}
          {error ? <div className="banner warn" role="alert">{error}</div> : null}
          <div className="save-row">
            <button type="submit" className="btn primary" data-testid="catalog-save" disabled={saving}>{saving ? 'Saving…' : 'Save item'}</button>
            {editing.id && editing.active ? (
              <button type="button" className="btn danger" onClick={() => archive(editing).then(() => setEditing(null))}>Archive</button>
            ) : null}
          </div>
        </form>
      </section>
    );
  }

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">{meta ? `${meta.priceList} · effective ${formatIsoDate(meta.effective)}` : 'Price list'}</p>
        <h1>Catalog</h1>
        <p className="lede">Search the full US price list. Update a price here when corporate publishes a change.</p>
      </header>
      {error ? <div className="banner warn" role="alert">{error}</div> : null}
      <div className="send-toolbar">
        <button type="button" className="btn primary" data-testid="add-catalog" onClick={() => { setEditing({ ...EMPTY }); setError(''); }}>
          Add item
        </button>
        <label className="check-inline">
          <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
          Show archived
        </label>
      </div>
      <label className="search">
        <span className="sr-only">Search catalog</span>
        <input data-testid="catalog-page-search" type="search" placeholder="Search the price list" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="tabs">
        {CATEGORIES.map((category) => (
          <button key={category.id} type="button" aria-selected={tab === category.id} onClick={() => setTab(category.id)}>
            {category.short}
          </button>
        ))}
      </div>
      {!items ? <p className="muted">Loading catalog…</p> : null}
      <div className="catalog-list">
        {shown.map((item) => (
          <article key={item.id} className={item.active ? 'product-card' : 'product-card archived'} data-testid="catalog-row" data-name={item.name}>
            <div className="product-top">
              <div>
                <h2>{item.name}</h2>
                <p className="meta">
                  {!item.active ? <span className="badge">Archived</span> : null}
                  {item.pv != null ? <span>PV {formatPv(item.pv)}</span> : null}
                  {item.gv != null ? <span>GV {formatPv(item.gv)} · BV {formatPv(item.bv)}</span> : null}
                  {item.skuAffiliate || item.skuRetail ? <span>SKU {item.skuAffiliate || item.skuRetail}</span> : null}
                </p>
              </div>
              <button type="button" className="btn secondary" data-testid="edit-catalog" onClick={() => { setEditing(fromItem(item)); setError(''); }}>
                Edit
              </button>
            </div>
            <div className="tier-prices">
              {TIERS.map((tier) => {
                const value = item[`${tier.id}Price`];
                return (
                  <span key={tier.id}>
                    <small>{tier.short}</small>
                    {value == null ? <em className="badge na">N/A</em> : <strong>{formatMoney(value)}</strong>}
                  </span>
                );
              })}
            </div>
            {item.priceNote ? <p className="hint">{item.priceNote}</p> : null}
            {item.contents?.length ? (
              <details>
                <summary>What's included ({item.contents.length})</summary>
                <ul>{item.contents.map((row) => <li key={`${row.item}-${row.qty}`}>{row.qty} × {row.item}</li>)}</ul>
              </details>
            ) : null}
            {!item.active ? <button type="button" className="text-btn" onClick={() => restore(item)}>Restore</button> : null}
          </article>
        ))}
      </div>
    </section>
  );
}
