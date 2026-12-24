/**
 * _widgets-section.jsx — the last section of Home › Overview, the website's Home › Widgets page: the widgets the person
 * picked, in their order, over a period they choose. What is picked is kept with their preferences, so the website
 * shows the same page. What the Overview already shows above is drawn once: the two panels it has (ALREADY) are not
 * drawn again, and the figures its tiles carry are left out of a widget that repeats them (WITHOUT).
 * `go('home-widgets')` lands on the Overview with `tab: 'widgets'` (nav-desktop.json), and the section scrolls into view.
 *
 *   GET   /api/settings/preferences       { data: { preferences: { dashboard_widgets: [id], dashboard_widgets_seen } } }
 *   PATCH /api/settings/preferences       { dashboard_widgets, dashboard_widgets_seen }
 *   GET   /api/customer-apps/:appId/insights?range=7d|30d|90d
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Load, Loading, Modal, Panel, Tabs, useAct, useLoad } from '../../kit.jsx';
import { NEEDS_NUMBERS, NoWidgets, WIDGETS } from './_widgets.jsx';

const RANGES = [
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: '90d', label: '90 days' },
];
/** The most the server keeps. */
const MOST = 20;
const USUAL = WIDGETS.filter((w) => w.on).map((w) => w.id);
/** The widgets whose panel the Overview shows above this section, as it is: not drawn a second time. */
const ALREADY = new Set(['next-steps', 'improve']);
/** The figures the Overview's own tiles carry (waits for you, being built, done, credits): a widget leaves them out. */
const WITHOUT = new Set(['credits', 'running', 'needs_you', 'done']);

export function WidgetsSection({ base }) {
  const { params } = useOrkosi();
  const [range, setRange] = useState('30d');
  const [picking, setPicking] = useState(false);
  const kept = useLoad(() => api.get('/settings/preferences'), []);
  const saved = itemOf(kept.data)?.preferences?.dashboard_widgets;
  const ids = (Array.isArray(saved) ? saved : USUAL).filter((id) => WIDGETS.some((w) => w.id === id));
  const here = useRef(null);
  const asked = params?.tab === 'widgets';
  useEffect(() => {
    const el = here.current;
    if (!asked || !el) return undefined;
    const put = () => el.scrollIntoView({ block: 'start' });
    put();
    // (what the Overview reads above arrives after this section is drawn and pushes it down: follow it for a moment)
    const watch = new ResizeObserver(put);
    watch.observe(el.parentElement);
    const stop = setTimeout(() => watch.disconnect(), 3000);
    return () => {
      clearTimeout(stop);
      watch.disconnect();
    };
  }, [asked]);
  return (
    <section className="hm-section" aria-labelledby="hm-widgets-title" data-testid="hm-widgets" ref={here}>
      <header className="hm-section-head">
        <div>
          <h2 id="hm-widgets-title" className="hm-head">
            Your widgets
          </h2>
          <p className="muted">The cards you pick: launch, money, health and reach at a glance.</p>
        </div>
        <div className="ok-actions">
          <Tabs label="Period" items={RANGES} value={range} onChange={setRange} />
          <button type="button" className="btn" disabled={!kept.data} onClick={() => setPicking(true)}>
            <Icon name="settings-2" /> Customize dashboard
          </button>
        </div>
      </header>
      <Load state={kept}>
        {() => {
          const drawn = ids.filter((id) => !ALREADY.has(id));
          if (!ids.length) return <NoWidgets onPick={() => setPicking(true)} />;
          if (!drawn.length) return <p className="muted">The widgets you picked are the panels shown above.</p>;
          return <Widgets base={base} ids={drawn} range={range} />;
        }}
      </Load>
      {picking && (
        <Pick
          ids={ids}
          onClose={() => setPicking(false)}
          onSaved={() => {
            setPicking(false);
            kept.reload(true);
          }}
        />
      )}
    </section>
  );
}

function Widgets({ base, ids, range }) {
  const { role } = useOrkosi();
  const read = useLoad(() => api.get(`${base}/insights`, { range }), [base, range]);
  const shown = ids.map((id) => WIDGETS.find((w) => w.id === id));
  const data = itemOf(read.data);
  const links = shown.filter((w) => w.link);
  return (
    <>
      {links.length > 0 && (
        <div className="hm-shortcuts">
          {links.map(({ id, label, hint, Draw }) => (
            <Draw key={id} label={label} hint={hint} />
          ))}
        </div>
      )}
      <div className="hm-widgets">
        {shown
          .filter((w) => !w.link)
          .map(({ id, label, Draw }) => (
            <div key={id} data-widget={id}>
              {!NEEDS_NUMBERS.has(id) ? (
                <Draw base={base} data={data} canEdit={role !== 'viewer'} title={label} />
              ) : data ? (
                <Draw data={data} without={WITHOUT} />
              ) : (
                <Panel title={label}>{read.error ? <p className="muted">{read.error.message}</p> : <Loading />}</Panel>
              )}
            </div>
          ))}
      </div>
    </>
  );
}

/** Which widgets are on and in which order. */
function Pick({ ids, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [list, setList] = useState(ids);
  const move = (n, by) =>
    setList((now) => {
      const next = [...now];
      [next[n], next[n + by]] = [next[n + by], next[n]];
      return next;
    });
  const save = async () => {
    // (`seen` tells the website that the newest widget was offered, so it does not add it back by itself)
    const body = { dashboard_widgets: list, dashboard_widgets_seen: ['task-figures'] };
    if (await run(() => api.patch('/settings/preferences', body), 'The page is saved.')) onSaved();
  };
  const off = WIDGETS.filter((w) => !list.includes(w.id));
  const row = (w, children) => (
    <li key={w.id}>
      <span>
        <strong>{w.label}</strong> <span className="muted hm-small">{w.hint}</span>
        {ALREADY.has(w.id) && <span className="muted hm-small hm-already">Already shown above on the Overview.</span>}
      </span>
      <span className="row">{children}</span>
    </li>
  );
  return (
    <Modal title="Customize dashboard" hint={`Up to ${MOST} widgets, in your order.`} onClose={onClose} onSubmit={save} busy={busy}>
      <h3 className="hm-sub">On the page</h3>
      <ul className="hm-pick">
        {list.map((id, n) => {
          const w = WIDGETS.find((x) => x.id === id);
          return row(
            w,
            <>
              <button type="button" className="icon-btn" aria-label={`Move ${w.label} up`} disabled={n === 0} onClick={() => move(n, -1)}>
                <Icon name="arrow-up" size={13} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Move ${w.label} down`}
                disabled={n === list.length - 1}
                onClick={() => move(n, 1)}
              >
                <Icon name="arrow-down" size={13} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${w.label}`}
                onClick={() => setList(list.filter((x) => x !== id))}
              >
                <Icon name="x" size={13} />
              </button>
            </>,
          );
        })}
      </ul>
      {off.length > 0 && <h3 className="hm-sub">Not on the page</h3>}
      <ul className="hm-pick">
        {off.map((w) =>
          row(
            w,
            <button
              type="button"
              className="btn btn-sm"
              aria-label={`Add ${w.label}`}
              disabled={list.length >= MOST}
              onClick={() => setList([...list, w.id])}
            >
              <Icon name="plus" size={12} /> Add
            </button>,
          ),
        )}
      </ul>
      <button type="button" className="hm-link" onClick={() => setList(USUAL)}>
        Back to the usual page
      </button>
    </Modal>
  );
}
