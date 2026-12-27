/**
 * Place.jsx — the page of Orkosi in front, as a screen of the app. Each page of the bar has its screen in
 * `screens/<group>/<page id>.jsx` (a `:` of an id is written `-`), read when the page is first opened. A page whose
 * screen is not in the app yet says so and offers the page on the website in the person's browser.
 * The frame over every screen carries the two meters of a free workspace (the chat messages and the credits of
 * the day) and holds the one wall a limit of the plan opens (Wall.jsx), handed to the screens through the context.
 */
import { Component, Suspense, lazy, useMemo } from 'react';
import { Icon } from '../icons.jsx';
import { OrkosiContext } from './context.js';
import { fileOf, groupOf, webPathOf, webDestination, maySee } from './nav.js';
import { Empty, InBrowser, Out, Loading, Page } from './kit.jsx';
import { setCurrency } from './format.js';
import { NotificationBell, NotificationsProvider } from './NotificationBell.jsx';
import { LiveMark } from './LiveMark.jsx';
import { FrameMeters, useWall } from './Wall.jsx';
import { CopyLink } from './CopyLink.jsx';
import { pageIdFor } from '../app-links.js';

const files = import.meta.glob('./screens/*/*.jsx');
const loaders = new Map(
  Object.entries(files).map(([file, load]) => [
    file
      .split('/')
      .pop()
      .replace(/\.jsx$/, ''),
    load,
  ]),
);
const made = new Map();
/** The screen of a page, or null when the app has none for it yet. */
function screenOf(pageId) {
  const name = fileOf(pageId);
  if (!loaders.has(name)) return null;
  if (!made.has(name)) made.set(name, lazy(loaders.get(name)));
  return made.get(name);
}
/** Whether the app has a screen of its own for a page. */
export const hasScreen = (pageId) => loaders.has(fileOf(pageId));

/** A screen that stopped is said in its place; the rest of the app goes on. */
class Guard extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Page>
        <div className="ok-empty ok-failed" role="alert">
          <Icon name="circle-alert" size={22} />
          <h3>This screen stopped</h3>
          <p className="muted">{String(this.state.error?.message || this.state.error)}</p>
          <button type="button" className="btn btn-sm" onClick={() => this.setState({ error: null })}>
            <Icon name="rotate-cw" /> Open it again
          </button>
        </div>
      </Page>
    );
  }
}

/**
 * @param {{ page: any, params: Record<string, any>, orkosi: Omit<import('./context.js').Orkosi, 'page'|'params'>, stage: { id: string, label: string } }} props
 */
export default function Place({ page, params, orkosi, stage }) {
  const wall = useWall();
  const value = useMemo(
    () => ({ ...orkosi, page, params, wall: wall.show, openWall: wall.open }),
    [orkosi, page, params, wall.show, wall.open],
  );
  // an amount with no currency of its own is written in the account's: the product's, else the workspace's
  setCurrency(orkosi.product?.currency || orkosi.me?.company?.currency || orkosi.me?.currency);
  const group = groupOf(page.group);
  const Screen = screenOf(page.id);
  const destination = webDestination(page, params, orkosi.product, orkosi.role);
  const needsProduct = page.scope === 'product' && !orkosi.product;
  return (
    <OrkosiContext.Provider value={value}>
      <NotificationsProvider key={JSON.stringify([orkosi.me?.id, orkosi.me?.active_tenant_id || orkosi.me?.tenant_id])}>
        <section className="ok-place pane">
          <header className="bar drag">
            <div className="ok-crumb">
              {orkosi.product && page.scope === 'product' && (
                <>
                  <span>{orkosi.product.name}</span>
                  <Icon name="chevron-right" size={10} />
                </>
              )}
              {group && group.label !== page.label && (
                <>
                  <span>{group.label}</span>
                  <Icon name="chevron-right" size={10} />
                </>
              )}
              <strong>{page.label}</strong>
            </div>
            <FrameMeters />
            {/* the link that opens the app on this page (a product's page carries the product; a merged page its own id) */}
            {(page.scope !== 'product' || orkosi.product) && (
              <CopyLink
                target={
                  page.scope === 'product'
                    ? { kind: 'product', slug: orkosi.product.slug, page: pageIdFor(page, params) }
                    : { kind: 'page', page: pageIdFor(page, params) }
                }
              />
            )}
            <LiveMark />
            <button
              type="button"
              className="btn btn-sm btn-ghost no-drag"
              aria-label="Orkosi chat"
              title="Orkosi chat"
              onClick={() => orkosi.go('assistant', { conversations: true })}
            >
              <Icon name="message-circle" />
            </button>
            <NotificationBell />
            {destination && (
              <div className="no-drag">
                <Out href={orkosi.origin + destination}>Open on web</Out>
              </div>
            )}
            {stage.id !== 'production' && <span className="chip chip-warn no-drag">{stage.label}</span>}
          </header>
          <Guard key={`${orkosi.me?.active_tenant_id || orkosi.me?.tenant_id || ''}:${page.id}:${orkosi.product?.id || ''}`}>
            {!maySee(page, orkosi.role) ? (
              <Page>
                <Empty title="This page is unavailable for your workspace role" icon="lock" />
              </Page>
            ) : needsProduct ? (
              <Page>
                <Empty icon="package" title="No product yet">
                  This page is about one product. Start your first one and it opens here.
                </Empty>
              </Page>
            ) : Screen ? (
              <Suspense
                fallback={
                  <Page>
                    <Loading />
                  </Page>
                }
              >
                <Screen />
              </Suspense>
            ) : (
              <Page>
                <InBrowser what="This page is not a screen of the app yet" path={webPathOf(page, orkosi.product)}>
                  {page.hint}
                </InBrowser>
              </Page>
            )}
          </Guard>
          {wall.shown}
        </section>
      </NotificationsProvider>
    </OrkosiContext.Provider>
  );
}
