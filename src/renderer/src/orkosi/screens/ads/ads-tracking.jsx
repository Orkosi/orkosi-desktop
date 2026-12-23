/**
 * Paid Ads › Pixel & tracking — how well the ad networks learn what happens on the website, what to put right first,
 * and the pixels, each opened in _pixel.jsx.
 *
 *   GET /api/marketing/tracking/health?product      the score of the last days and what to fix
 *   GET /api/marketing/tracking/pixels?product      GET /api/marketing/tracking/platforms
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Meter, Page, Panel, fmt, useLoad } from '../../kit.jsx';
import { count, isSet } from './_parts.jsx';
import PixelForm from './_pixel-form.jsx';
import Pixel from './_pixel.jsx';
import { PIXEL, VERDICT, deliveryWords } from './_tracking-words.js';
import './ads.css';

function Health({ health, onFix }) {
  if (!health.tags?.length && !health.fixes?.length) return null;
  const [tone, words] = VERDICT[health.verdict] || VERDICT.no_data;
  return (
    <>
      <Panel title="How well your ads can learn" hint={`The last ${health.window_days} days.`} actions={<Badge tone={tone}>{words}</Badge>}>
        <p>{health.summary}</p>
        <div className="ad-goals">
          {[
            ['Score', health.score],
            ['Conversions sent from the server', health.delivered_pct],
            ['Conversions matched to a person', health.identified_pct],
          ]
            .filter(([, n]) => isSet(n))
            .map(([label, n]) => (
              <div key={label}>
                <span>{label}</span>
                <Meter value={Number(n)} of={100} tone="ok" />
                <strong>
                  {n}
                  {label === 'Score' ? '' : '%'}
                </strong>
              </div>
            ))}
        </div>
      </Panel>
      {health.fixes?.length > 0 && (
        <Panel title="What to put right" flush>
          {health.fixes.map((f) => (
            <div key={`${f.key}-${f.action?.tag_id || ''}`} className="ad-finding">
              <Badge tone={f.severity === 'high' ? 'bad' : 'warn'}>{f.severity === 'high' ? 'Fix first' : 'Worth fixing'}</Badge>
              <div>
                <strong>{f.title}</strong>
                <p className="muted">{f.fact}</p>
              </div>
              {f.action && (
                <button type="button" className="btn btn-sm" onClick={() => onFix(f.action)}>
                  {f.action.label}
                </button>
              )}
            </div>
          ))}
        </Panel>
      )}
    </>
  );
}

export default function AdsTracking() {
  const { product, go } = useOrkosi();
  const [open, setOpen] = useState(null); // { id, events }
  const [adding, setAdding] = useState(null); // { network }
  const platforms = useLoad(() => api.get('/marketing/tracking/platforms'), []);
  const pixels = useLoad(() => api.get('/marketing/tracking/pixels', { product: product.slug }), [product.slug]);
  const health = useLoad(() => api.get('/marketing/tracking/health', { product: product.slug }), [product.slug]);
  const known = listOf(platforms.data);
  const rows = listOf(pixels.data);
  const reload = () => {
    pixels.reload(true);
    health.reload(true);
  };
  const fix = (action) => {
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
      <Load state={health}>{(body) => <Health health={body} onFix={fix} />}</Load>
      <Load
        state={pixels}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="target" title="No pixel yet" action={add}>
            A pixel tells an ad network which of its ads brought a visit, a contact or a sale.
          </Empty>
        }
      >
        {() => (
          <div className="ad-cards">
            {rows.map((p) => {
              const [tone, words] = PIXEL[p.enabled === false ? 'disabled' : p.status] || ['muted', fmt.words(p.status)];
              return (
                <button key={p.id} type="button" className="ad-card" onClick={() => setOpen({ id: String(p.id), events: '' })}>
                  <span className="ad-card-head">
                    <strong>{p.name || p.pixel_id}</strong>
                    <Badge tone={tone}>{words}</Badge>
                  </span>
                  <span className="muted">{p.platform_label}</span>
                  <span className="muted">
                    {deliveryWords(
                      p,
                      known.find((x) => x.id === p.platform),
                    )}
                  </span>
                  <span className="ad-card-foot">
                    <span>{count(p.events_7d)} events in 7 days</span>
                    <span>{p.last_event_at ? `Last ${fmt.ago(p.last_event_at)}` : 'None yet'}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Load>
    </Page>
  );
}
