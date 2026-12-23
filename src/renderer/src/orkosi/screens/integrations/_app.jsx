/**
 * _app.jsx — what the pages of Integrations and of Widgets start from: the hosting of the product in front (the
 * routes under `/customer-apps/:appId` name the hosting, not the product; it is found by the product's own slug),
 * and the page of the bar a path of the website is.
 *
 *   GET /api/apps      the products that have hosting: { data: [{ id, slug, … }] }
 */
import { useCallback } from 'react';
import { call } from '../../../desktop.js';
import { api, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Copy, Empty, Failed, Icon, Loading, useAct, useLoad } from '../../kit.jsx';
import { PAGES } from '../../nav.js';

/** `{ base, ready, error, reload }`: `base` is '/customer-apps/<id>', or null for a product with no hosting. */
export function useApp() {
  const { product } = useOrkosi();
  const apps = useLoad(() => api.get('/apps', { limit: 200 }), [product.id]);
  const app = listOf(apps.data, 'apps').find((a) => a.slug === product.slug);
  return { base: app ? `/customer-apps/${seg(app.id)}` : null, ready: apps.data !== undefined, error: apps.error, reload: apps.reload };
}

/** What a page about the hosting shows while it is looked for, when that is refused, and when there is none. */
export function WithApp({ app, none, children }) {
  if (app.error) return <Failed error={app.error} onRetry={app.reload} />;
  if (!app.ready) return <Loading />;
  if (!app.base)
    return (
      <Empty icon="server" title="No app of this product yet">
        {none}
      </Empty>
    );
  return children;
}

/** Pages of the website the app has under another name: a product's settings hold its template, its changes are code. */
const ELSEWHERE = { settings: 'environments', 'pull-requests': 'code' };

/** The page of the bar a path of the website is (`marketing/blog/publishing` → the Blog page), or null. */
export function pageForPath(path) {
  const plain = String(path || '')
    .replace(/#.*$/, '')
    .replace(/^\/+|\/+$/g, '');
  if (!plain) return null;
  if (ELSEWHERE[plain]) return PAGES.find((p) => p.id === ELSEWHERE[plain]) || null;
  const parts = plain.split('/');
  while (parts.length) {
    const here = parts.join('/');
    const page = PAGES.find((p) => p.scope === 'product' && p.path === here);
    if (page) return page;
    parts.pop();
  }
  return null;
}

/**
 * Something that is finished on another service's own page: the address is asked for, opened in the person's
 * browser, and the state is read again when they come back. `ask` answers the address.
 */
export function useBrowserStep() {
  const { run, busy } = useAct();
  const open = useCallback(
    (ask) =>
      run(async () => {
        const url = await ask();
        if (!/^https:/i.test(String(url || ''))) throw new Error('Orkosi did not answer an address to open.');
        await call('open:external', url);
        return url;
      }, 'Opened in your browser. Come back here when you are done.'),
    [run],
  );
  return { open, busy };
}

/** Words to paste somewhere else, in the mono face, with their copy button. */
export function Snippet({ text, label = 'Copy', title }) {
  return (
    <div className="in-snippet">
      {title && <span className="muted">{title}</span>}
      <pre className="mono">{text}</pre>
      <Copy text={text} label={label} />
    </div>
  );
}

/** A line that explains or warns, inside a panel: `tone` 'warn' | 'bad' | 'ok'. */
export function Note({ tone = '', icon = 'info', children, action }) {
  return (
    <div className={`in-note ${tone ? `is-${tone}` : ''}`} role={tone === 'bad' ? 'alert' : undefined}>
      <Icon name={icon} size={15} />
      <div>{children}</div>
      {action}
    </div>
  );
}

/** One of a few choices, side by side: `[{ id, label, hint? }]`. */
export function Choice({ label, items, value, onChange, disabled }) {
  return (
    <div className="in-choice" role="radiogroup" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="radio"
          aria-checked={item.id === value}
          className={item.id === value ? 'is-on' : ''}
          disabled={disabled}
          onClick={() => onChange(item.id)}
        >
          <span>{item.label}</span>
          {item.hint && <span className="muted">{item.hint}</span>}
        </button>
      ))}
    </div>
  );
}
