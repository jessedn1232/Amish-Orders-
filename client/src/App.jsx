import { useEffect, useState } from 'react';
import { Icon, Logo } from './ui.jsx';
import NewOrder from './pages/NewOrder.jsx';
import Orders from './pages/Orders.jsx';
import Send from './pages/Send.jsx';
import Catalog from './pages/Catalog.jsx';
import Settings from './pages/Settings.jsx';

const TITLES = {
  new: 'New order',
  edit: 'Edit order',
  orders: 'Orders',
  order: 'Order',
  send: 'Send to corporate',
  catalog: 'Catalog',
  settings: 'Settings',
};

function parseHash() {
  const raw = (window.location.hash || '#new').replace(/^#/, '');
  const [path, arg = ''] = raw.split('/');
  const id = Number(arg);
  if (path === 'edit' && Number.isInteger(id) && id > 0) return { view: 'edit', id, arg };
  if (path === 'order' && Number.isInteger(id) && id > 0) return { view: 'order', id, arg };
  if (path === 'send') return { view: 'send', id: null, arg };
  if (['new', 'orders', 'catalog', 'settings'].includes(path)) return { view: path, id: null, arg: '' };
  return { view: 'new', id: null, arg: '' };
}

const NAV = [
  { hash: '#new', view: 'new', label: 'New', icon: 'new', testId: 'nav-new' },
  { hash: '#orders', view: 'orders', label: 'Orders', icon: 'orders', testId: 'nav-orders' },
  { hash: '#send', view: 'send', label: 'Send', icon: 'send', testId: 'nav-send' },
  { hash: '#catalog', view: 'catalog', label: 'Catalog', icon: 'catalog', testId: 'nav-catalog' },
  { hash: '#settings', view: 'settings', label: 'Settings', icon: 'settings', testId: 'nav-settings' },
];

export default function App() {
  const [route, setRoute] = useState(parseHash);
  const [toast, setToast] = useState('');
  const [dataTick, setDataTick] = useState(0);
  const [catalogTick, setCatalogTick] = useState(0);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    if (!window.location.hash) window.location.hash = '#new';
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.title = `${TITLES[route.view] || 'Amish Orders'} · Amish Orders`;
  }, [route.view]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 3400);
    return () => clearTimeout(timer);
  }, [toast]);

  function go(hash) {
    if (window.location.hash === hash) setRoute(parseHash());
    else window.location.hash = hash;
  }

  function showToast(message) {
    setToast(message);
  }

  const ordersActive = route.view === 'orders' || route.view === 'order';
  const newActive = route.view === 'new' || route.view === 'edit';

  return (
    <div className="shell">
      <a className="skip" href="#content">Skip to content</a>
      <nav className="nav" aria-label="Primary">
        <div className="nav-brand">
          <Logo />
          <div>
            <strong>Amish Orders</strong>
            <span>Vital Health Global</span>
          </div>
        </div>
        <div className="nav-links">
          {NAV.map((item) => {
            const active = item.view === 'new'
              ? newActive
              : item.view === 'orders'
                ? ordersActive
                : route.view === item.view;
            return (
              <button
                key={item.hash}
                type="button"
                className={active ? 'active' : ''}
                aria-current={active ? 'page' : undefined}
                data-testid={item.testId}
                onClick={() => go(item.hash)}
              >
                <Icon name={item.icon} />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>
      <main id="content" className="app-main">
        <div hidden={!newActive}>
          <NewOrder
            orderId={route.view === 'edit' ? route.id : null}
            catalogVersion={catalogTick}
            go={go}
            showToast={showToast}
            onSaved={() => setDataTick((value) => value + 1)}
          />
        </div>
        <div hidden={!ordersActive}>
          <Orders
            active={ordersActive}
            orderId={route.view === 'order' ? route.id : null}
            tick={dataTick}
            go={go}
            showToast={showToast}
            onChanged={() => setDataTick((value) => value + 1)}
          />
        </div>
        <div hidden={route.view !== 'send'}>
          <Send
            active={route.view === 'send'}
            preselect={route.view === 'send' ? route.arg : ''}
            tick={dataTick}
            go={go}
            showToast={showToast}
            onChanged={() => setDataTick((value) => value + 1)}
          />
        </div>
        <div hidden={route.view !== 'catalog'}>
          <Catalog
            active={route.view === 'catalog'}
            catalogVersion={catalogTick}
            onChanged={() => setCatalogTick((value) => value + 1)}
            showToast={showToast}
          />
        </div>
        <div hidden={route.view !== 'settings'}>
          <Settings active={route.view === 'settings'} showToast={showToast} />
        </div>
      </main>
      {toast ? <div className="toast" data-testid="toast" role="status">{toast}</div> : null}
    </div>
  );
}
