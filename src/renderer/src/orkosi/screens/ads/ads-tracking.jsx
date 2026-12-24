/**
 * Paid Ads › Pixel & tracking — the figures of the whole workspace, how well the ad networks learn what happens on
 * the website and what to put right first, the pixels (each opened in _pixel.jsx), and the event log across them.
 *
 *   GET /api/marketing/tracking/stats?days              the events of the last days, the conversions, their worth
 *   GET /api/marketing/tracking/health?product          the score of the last days, the tags one by one, what to fix
 *   GET /api/marketing/tracking/pixels?product          GET /api/marketing/tracking/platforms
 *   GET /api/marketing/tracking/events?status&limit     the event log of every pixel (one pixel: …/pixels/:id/events)
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Empty, Icon, Load, Page, Panel, Skeleton, Stats, fmt, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { adsCurrencyOf, count } from './_parts.jsx';
import PixelForm from './_pixel-form.jsx';
import Pixel from './_pixel.jsx';
import TrackingHealth from './_tracking-health.jsx';
import EventLog from './_tracking-events.jsx';
import { PIXEL, deliveryWords, eventsTotal } from './_tracking-words.js';
import './ads.css';
import './ads-b.css';

const DAYS = 14;

/** The four figures of the workspace. Nothing ever received: a dash, never a 0 that reads as a count. */
function Figures({ stats, anyPixel, currency }) {
  const total = eventsTotal(stats);
  const by = stats?.by_status || {};
  const notYet = !anyPixel && !total;
  const figure = (n) => (notYet ? null : count(n));
  return (
    <Stats
      items={[
        {
          label: `Events, ${DAYS} days`,
          value: notYet ? null : count(total || 0),
          hint: notYet ? 'Nothing received yet' : `${count(by.sent || 0)} sent from the server`,
        },
        { label: 'Conversions', value: figure(stats?.conversions || 0), hint: 'Purchases, leads, sign-ups' },
        // (the server gives the worth as a plain number: it is in the currency of the ad accounts, else the account's)
        {
          label: 'Tracked revenue',
          value: notYet ? null : fmt.money(Math.round((Number(stats?.revenue) || 0) * 100), stats?.currency || currency),
          hint: 'From the value of the purchases',
        },
        {
          label: 'Waiting to be sent',
          value: figure(by.queued || 0),
          tone: by.failed ? 'bad' : undefined,
          hint: notYet
            ? undefined
            : by.failed
              ? `${count(by.failed)} refused: check the pixel's key`
              : `${count(by.client_only || 0)} sent by the browser only`,
        },
      ]}
    />
  );
}

export default function AdsTracking() {
  const { product, go } = useOrkosi();
  const [open, setOpen] = useState(null); // { id, events }
  const [adding, setAdding] = useState(null); // { network }
  const [turn, setTurn] = useState(0);
  const platforms = useLoad(() => api.get('/marketing/tracking/platforms'), []);
  const pixels = useLoad(() => api.get('/marketing/tracking/pixels', { product: product.slug }), [product.slug]);
  const stats = useLoad(() => api.get('/marketing/tracking/stats', { days: DAYS }), [turn]);
  const health = useLoad(() => api.get('/marketing/tracking/health', { product: product.slug }), [product.slug, turn]);
  const accounts = useLoad(() => api.get('/marketing/ads/accounts', { product_slug: product.slug }), [product.slug]);
  const known = listOf(platforms.data);
  const rows = listOf(pixels.data);
  const reload = () => {
    pixels.reload(true);
    setTurn((n) => n + 1);
  };
  const step = (action) => {
    if (action.type === 'add_tag') setAdding({ network: known.find((p) => p.id === action.network || p.network === action.network)?.id });
    else setOpen({ id: String(action.tag_id), events: action.type === 'open_events' ? 'failed' : '' });
  };
  const pixel = open && rows.find((p) => String(p.id) === open.id);
  if (pixel) return <Pixel pixel={pixel} platforms={known} startWith={open.events} onBack={() => setOpen(null)} onChanged={reload} />;
  const add = (
    <button type="button" className="btn btn-sm btn-primary" disabled={!known.length} onClick={() => setAdding({})}>
      <Icon name="plus" /> Add a pixel
    </button>
  );
  return (
    <Page
      hint="One tag per website tells the ad networks which of their ads brought a visit, a contact or a sale, sent from the server so ad blockers and iPhones do not lose it."
      actions={
        <>
          <button type="button" className="btn btn-sm" onClick={() => go('ads-guides')}>
            Setup guides
          </button>
          {add}
        </>
      }
    >
      {adding && (
        <PixelForm
          platforms={known}
          network={adding.network}
          onClose={() => setAdding(null)}
          onSaved={(made) => {
            reload();
            if (made?.id) setOpen({ id: String(made.id), events: '' });
          }}
        />
      )}
      <Load state={stats} skeleton={<Skeleton tiles={4} />}>
        {(s) => (
          <>
            <Figures stats={s} anyPixel={rows.length > 0} currency={adsCurrencyOf(listOf(accounts.data))} />
            {eventsTotal(s) > 0 && s.series.length > 1 && (
              <Panel title="Events a day" hint={`The last ${DAYS} days, every pixel together.`}>
                <Chart
                  label="Events a day"
                  kind="bars"
                  series={[{ label: 'Events', points: s.series.map((d) => ({ x: d.day, y: Number(d.events) || 0 })) }]}
                />
              </Panel>
            )}
          </>
        )}
      </Load>
      <Load state={health} skeleton={<Skeleton card />}>
        {(body) => <TrackingHealth health={body} onStep={step} />}
      </Load>
      <Panel
        title="Pixels"
        hint="One per website and network. Open one for its line to paste, a test, and what it counted."
        flush={rows.length > 0}
        actions={add}
      >
        <Load
          state={pixels}
          skeleton={<Skeleton rows={2} cols={3} />}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="target" title="No pixel yet" action={add}>
              A pixel tells an ad network which of its ads brought a visit, a contact or a sale. Websites hosted by Orkosi pick it up on
              their own; any other website pastes one line.
            </Empty>
          }
        >
          {() => (
            <div className="ad-cards adb-cards">
              {rows.map((p) => {
                const [tone, words] = PIXEL[p.enabled === false ? 'disabled' : p.status] || ['muted', fmt.words(p.status)];
                return (
                  <button key={p.id} type="button" className="ad-card" onClick={() => setOpen({ id: String(p.id), events: '' })}>
                    <span className="ad-card-head">
                      <span className="ad-inline">
                        <NetworkMark id={p.platform} size={16} tile label={p.platform_label} />
                        <strong>{p.name || p.pixel_id}</strong>
                      </span>
                      <Badge tone={tone} status={p.status}>
                        {words}
                      </Badge>
                    </span>
                    <span className="muted">
                      {[
                        p.platform_label,
                        deliveryWords(
                          p,
                          known.find((x) => x.id === p.platform),
                        ),
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                    {p.metadata?.payment_conversions && <span className="muted">Payments counted as purchases</span>}
                    <span className="ad-card-foot">
                      <span>{p.last_event_at ? `${count(p.events_7d)} events in 7 days` : 'Nothing received yet'}</span>
                      <span>{p.last_event_at ? `Last ${fmt.ago(p.last_event_at)}` : ''}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Load>
      </Panel>
      {rows.length > 0 && <EventLog pixels={rows} turn={turn} />}
    </Page>
  );
}
