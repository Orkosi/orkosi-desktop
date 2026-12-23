/**
 * Paid Ads › Setup guides — how to connect each ad network and each pixel, from nothing to working: what is needed
 * first, the steps with the minutes each takes, and how to know it worked.
 *
 *   GET /api/marketing/integrations/guides?product_slug   `{ items }`, each with its `status` for this product
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Load, Page, Panel, Skeleton, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import './ads.css';
import './ads-b.css';

const minutes = (n) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`);
const KIND = { ads: 'Ads', tracking: 'Pixels and tracking', social: 'Social', email: 'Email', seo: 'Search' };
/** The network a guide is about, for its mark: `meta_pixel` → meta, `google_ads` → google. */
const networkOf = (guide) => guide.network || guide.provider || String(guide.id || '').replace(/_(ads|pixel|tag)$/, '');

/** Where a guide stands for this product, as a badge. */
function State({ guide }) {
  const s = guide.status || {};
  if (!guide.available) return <Badge>Not available yet</Badge>;
  if (s.connected > 0) return <Badge tone="ok">Connected ({s.connected})</Badge>;
  return (
    <Badge tone={s.provider_configured === false ? 'muted' : 'warn'}>
      {s.provider_configured === false ? 'Waiting for Orkosi' : 'Not connected yet'}
    </Badge>
  );
}

function Guide({ guide, onBack }) {
  const { go } = useOrkosi();
  const works = guide.status?.connected > 0;
  return (
    <Page
      title={
        <span className="ad-inline">
          <NetworkMark id={networkOf(guide)} size={18} tile label={guide.label} />
          {guide.label}
        </span>
      }
      hint={guide.summary}
      back={{ label: 'All guides', onClick: onBack }}
      actions={
        <>
          <State guide={guide} />
          {['ads', 'tracking'].includes(guide.kind) && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => (guide.kind === 'ads' ? go('ads', { tab: 'accounts' }) : go('ads-tracking'))}
            >
              {guide.kind === 'ads' ? 'Go to Ad accounts' : 'Go to Pixel & tracking'}
            </button>
          )}
        </>
      }
    >
      {!guide.available && guide.left?.length > 0 && (
        <Panel title="What Orkosi does not do yet">
          <ul className="ad-notes">
            {guide.left.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Panel>
      )}
      {guide.prerequisites?.length > 0 && (
        <Panel title="Before you start">
          <ul className="ad-notes">
            {guide.prerequisites.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="Steps" hint={`${guide.steps.length} steps, about ${minutes(guide.total_minutes)} in all.`}>
        {guide.steps.map((s) => (
          <div key={s.n} className="ad-step">
            <span className="ad-step-n">{s.n}</span>
            <div className="ad-step-head">
              <strong>{s.title}</strong>
              <span className="muted">{minutes(s.minutes)}</span>
            </div>
            <p>{s.detail}</p>
            {s.where && (
              <span className="ad-step-where">
                <Icon name="map-pin" size={12} /> {s.where}
              </span>
            )}
          </div>
        ))}
      </Panel>
      {guide.verify?.length > 0 && (
        <Panel title="How you know it worked">
          <ul className="ad-check">
            {guide.verify.map((v) => (
              <li key={v}>
                <Icon name={works ? 'circle-check' : 'circle'} size={14} /> {v}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {guide.available && guide.left?.length > 0 && (
        <Panel title="What Orkosi does not do yet">
          <ul className="ad-notes">
            {guide.left.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Panel>
      )}
    </Page>
  );
}

export default function AdsGuides() {
  const { product, params } = useOrkosi();
  const [open, setOpen] = useState(params?.guide ?? null);
  const read = useLoad(() => api.get('/marketing/integrations/guides', { product_slug: product.slug }), [product.slug]);
  const rows = listOf(read.data);
  const guide = rows.find((g) => g.id === open);
  if (guide) return <Guide guide={guide} onBack={() => setOpen(null)} />;
  const kinds = [...new Set(rows.map((g) => g.kind))];
  return (
    <Page hint="Each network and pixel, from nothing to working.">
      <Load state={read} skeleton={<Skeleton tiles={6} />}>
        {() =>
          kinds.map((kind) => (
            <section key={kind} className="ad-kind">
              <h2>{KIND[kind] || kind}</h2>
              <div className="ad-cards">
                {rows
                  .filter((g) => g.kind === kind)
                  .map((g) => (
                    <button key={g.id} type="button" className="ad-card" onClick={() => setOpen(g.id)}>
                      <span className="ad-card-head">
                        <span className="ad-inline">
                          <NetworkMark id={networkOf(g)} size={16} tile label={g.label} />
                          <strong>{g.short || g.label}</strong>
                        </span>
                        <State guide={g} />
                      </span>
                      <span className="muted">{g.summary}</span>
                      <span className="ad-card-foot">
                        {g.steps.length} steps, {minutes(g.total_minutes)}
                      </span>
                    </button>
                  ))}
              </div>
            </section>
          ))
        }
      </Load>
    </Page>
  );
}
