import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatIsoDate } from '@shared/dates.js';

export default function Settings({ active, showToast }) {
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!active) return undefined;
    let cancel = false;
    api.settings().then((settings) => {
      if (!cancel) {
        setForm(settings);
        setError('');
      }
    }).catch((err) => {
      if (!cancel) setError(err.message);
    });
    return () => { cancel = true; };
  }, [active]);

  function setField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const saved = await api.saveSettings({
        repName: form.repName,
        repContact: form.repContact,
        corporateEmail: form.corporateEmail,
      });
      setForm(saved);
      localStorage.setItem('amish.repName', saved.repName);
      localStorage.setItem('amish.repContact', saved.repContact);
      window.dispatchEvent(new CustomEvent('amish-settings', { detail: saved }));
      showToast('Settings saved');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page-narrow">
      <header className="page-head">
        <p className="eyebrow">This phone and this server</p>
        <h1>Settings</h1>
      </header>
      {!form ? <p className="muted">Loading settings…</p> : (
        <form className="ticket static-ticket" onSubmit={save}>
          <label className="field">
            <span>Default sales rep name</span>
            <input data-testid="settings-rep" value={form.repName} onChange={(event) => setField('repName', event.target.value)} />
          </label>
          <label className="field">
            <span>Default rep ID / phone</span>
            <input data-testid="settings-contact" value={form.repContact} onChange={(event) => setField('repContact', event.target.value)} />
          </label>
          <p className="hint">Saved on the server for new devices, and remembered on this phone.</p>
          <label className="field">
            <span>Corporate processing email</span>
            <input
              data-testid="settings-email"
              type="email"
              inputMode="email"
              placeholder="name@company.com"
              value={form.corporateEmail}
              onChange={(event) => setField('corporateEmail', event.target.value)}
            />
          </label>
          <p className="hint">Used as the To address when you open an order email. Amish Orders does not send mail by itself.</p>
          {error ? <div className="banner warn" role="alert">{error}</div> : null}
          <button type="submit" className="btn primary" data-testid="settings-save" disabled={saving}>
            {saving ? 'Saving…' : 'Save settings'}
          </button>
          <p className="footnote">
            US price list {form.priceList}, effective {formatIsoDate(form.effective)}. Orders are stored in the server database and stay available after you close the app.
          </p>
        </form>
      )}
    </section>
  );
}
