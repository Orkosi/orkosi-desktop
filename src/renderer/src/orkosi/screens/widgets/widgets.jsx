/**
 * Widgets — every add-on of the product's site as a card: its name, what it does, its state for this product and its
 * switch. A card opens that widget's own page (settings, preview, where it runs: _parts.jsx) inside this same screen;
 * the widget in front is kept in the page's params (`tab`, its id), so the arrows and `go('widget-messenger')` land
 * on it (nav-desktop.json `merged`).
 *
 *   GET   /api/customer-apps/:appId/widgets        PATCH /api/customer-apps/:appId/widgets/:id { enabled }
 */
import { listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Columns, Empty, Icon, Load, Page, Skeleton, useTab } from '../../kit.jsx';
import { FINDABLE } from '../../nav.js';
import { Note, WithApp, pageForPath } from '../integrations/_app.jsx';
import '../integrations/r2-integ.css';
import { Cards, Figures } from './_cards.jsx';
import { WidgetDetail, useSwitch, useWidgets } from './_parts.jsx';
import { OWN_PAGES, staleLine, surfaceOf } from './_words.js';

const ALL = 'all';
const PAGED = Object.keys(OWN_PAGES);

export default function Widgets() {
  const { go } = useOrkosi();
  const { app, state, change, busy } = useWidgets();
  const [turn, asking] = useSwitch(change);
  const list = listOf(state.data);
  // (the cards, or one widget: the eight with a page on the website and whatever else the product's list holds)
  const tabs = [ALL, ...new Set([...PAGED, ...list.map((w) => w.id)])];
  const [tab, setTab] = useTab(tabs, ALL);
  const one = tab !== ALL;
  const widget = one ? list.find((w) => w.id === tab) : null;
  const web = one ? FINDABLE.find((p) => p.id === `widget-${tab}`) : null;
  const own = (widget && OWN_PAGES[widget.id]) || {};
  const surface = widget && pageForPath(surfaceOf(widget));
  const stale = state.data?.meta?.stale;
  return (
    <Page
      title={one ? widget?.name || web?.label || undefined : undefined}
      hint={
        one
          ? web?.hint || ''
          : 'The add-ons of your template, on or off per product. Off keeps your data. A change is checked and built before it goes live, a few minutes.'
      }
      back={one ? { label: 'All widgets', onClick: () => setTab(ALL) } : undefined}
      actions={
        one
          ? surface && (
              <button type="button" className="btn" onClick={() => go(surface.id)}>
                {own.openLabel || `Open ${surface.label}`}
              </button>
            )
          : app.base && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => state.reload()}>
                <Icon name="refresh-cw" /> Refresh
              </button>
            )
      }
    >
      {asking}
      <WithApp app={app} none="Widgets appear once the product is set up.">
        <Load
          state={state}
          skeleton={
            one ? (
              <Columns wide>
                <Skeleton card />
                <Skeleton height={280} />
              </Columns>
            ) : (
              <div className="ok-stack">
                <Skeleton tiles={4} />
                <Skeleton rows={6} cols={3} />
              </div>
            )
          }
          isEmpty={(body) => (one ? !widget : !listOf(body).length)}
          empty={
            one ? (
              <Empty icon="blocks" title="Not on this product">
                This product&apos;s template has no such widget.
              </Empty>
            ) : (
              <Empty icon="blocks" title="No widgets for this product type yet">
                Its template has no add-ons to switch on or off.
              </Empty>
            )
          }
        >
          {(body) => (
            <>
              {stale && <Note icon="clock">{staleLine(stale)}</Note>}
              {one ? (
                <WidgetDetail widget={widget} app={app} busy={busy} change={change} turn={turn} part={own.part} />
              ) : (
                <>
                  <Figures body={body} />
                  <Cards body={body} busy={busy} change={change} turn={turn} onOpen={setTab} />
                </>
              )}
            </>
          )}
        </Load>
      </WithApp>
    </Page>
  );
}
