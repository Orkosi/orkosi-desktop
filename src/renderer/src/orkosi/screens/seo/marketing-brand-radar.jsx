/**
 * Organic SEO › Brand radar — what is said about the business across the web, which of it is harmful, and who is
 * behind each website: one radar for the product, its scans, and the mentions they found.
 *
 *   GET  /api/marketing/brand-radar?product_slug          the radar, its places, price, summary, scans, own website
 *   PUT  /api/marketing/brand-radar/monitor               sets it up or changes it (_radar-setup.jsx)
 *   POST /api/marketing/brand-radar/monitors/:id/scans    reads the places now (charged only when it finds something new)
 *   GET  /api/marketing/brand-radar/monitors/:id/site     who is behind the product's own website (`fresh=true`)
 *   (the mentions: _radar-mentions.jsx)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Columns, Icon, Load, Page, Panel, Stats, Table, fmt, toneOf, useAct, useConfirm, useLoad } from '../../kit.jsx';
import Mentions, { SiteReading } from './_radar-mentions.jsx';
import Setup from './_radar-setup.jsx';
import { placeWords, SCHEDULES } from './_radar-words.js';
import './seo.css';

const scheduleWords = (id) => SCHEDULES.find(([key]) => key === id)?.[1] || '';

/** What happened in one scan, in a few words. */
const scanWords = (scan) =>
  scan.status === 'failed'
    ? scan.error || 'It could not be read.'
    : scan.status === 'running'
      ? 'Reading now'
      : `${fmt.num(scan.added)} new${scan.harmful ? `, ${fmt.num(scan.harmful)} harmful` : ''}`;

function Radar({ radar, onChanged }) {
  const { monitor, summary, scans = [], own_site: own } = radar;
  const { run, busy } = useAct();
  const readOwn = async () => {
    const out = await run(
      () => api.get(`/marketing/brand-radar/monitors/${monitor.id}/site`, { fresh: true }),
      'Its public records were read again.',
    );
    if (out) onChanged();
  };
  const s = summary || {};
  return (
    <div className="ok-stack">
      {monitor.paused_reason && (
        <p className="se-banner is-bad">
          <Icon name="circle-alert" /> The radar is paused: {monitor.paused_reason}
        </p>
      )}
      <Stats
        items={[
          { label: 'Mentions', value: fmt.num(s.total ?? 0), hint: `${fmt.num(s.last_30_days ?? 0)} in the last 30 days` },
          { label: 'Not read yet', value: fmt.num(s.unread ?? 0) },
          { label: 'Harmful and open', value: fmt.num(s.harmful_open ?? 0), tone: s.harmful_open ? 'bad' : undefined },
          { label: 'Positive', value: fmt.num(s.sentiment?.positive ?? 0) },
          { label: 'Negative', value: fmt.num(s.sentiment?.negative ?? 0) },
        ]}
      />
      <Mentions monitor={monitor} places={radar.sources || []} onChanged={onChanged} lastScan={scans[0]?.finished_at} />
      <Columns>
        <Panel title="Found by day">
          <Chart
            label="Found by day"
            kind="bars"
            series={[{ label: 'Mentions', points: (s.by_day || []).map((d) => ({ x: d.day, y: d.mentions })) }]}
          />
        </Panel>
        <Panel title="Where it was said" flush>
          <Table
            label="Where it was said"
            rows={s.by_source || []}
            keyOf={(r) => r.source}
            empty="Nothing was found yet."
            cols={[
              { key: 'source', label: 'Place', render: (r) => placeWords(r.source) },
              { key: 'mentions', label: 'Mentions', align: 'right', render: (r) => fmt.num(r.mentions) },
              { key: 'harmful', label: 'Harmful', align: 'right', render: (r) => fmt.num(r.harmful) },
            ]}
          />
        </Panel>
      </Columns>
      <Columns>
        <Panel
          title="Your own website"
          hint="What its public records say to anyone who looks."
          actions={
            <button type="button" className="btn btn-sm" disabled={busy} onClick={readOwn}>
              <Icon name="refresh-cw" /> Read again
            </button>
          }
        >
          {own && !(own.pending && !own.checked_at) ? (
            <SiteReading site={own} />
          ) : (
            <p className="muted">Its public records are being read.</p>
          )}
        </Panel>
        <Panel title="Scans" flush>
          <Table
            label="Scans"
            rows={scans.slice(0, 8)}
            empty="No scan yet."
            cols={[
              { key: 'started_at', label: 'When', render: (r) => fmt.time(r.started_at) },
              { key: 'status', label: 'State', render: (r) => <Badge tone={toneOf(r.status)}>{fmt.words(r.status)}</Badge> },
              { key: 'found', label: 'Found', render: scanWords },
              {
                key: 'charged_cents',
                label: 'Cost',
                align: 'right',
                render: (r) => (r.charged_cents ? fmt.money(r.charged_cents) : 'Free'),
              },
            ]}
          />
        </Panel>
      </Columns>
    </div>
  );
}

export default function BrandRadar() {
  const { product, toast } = useOrkosi();
  const [editing, setEditing] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get('/marketing/brand-radar', { product_slug: product.slug }), [product.slug], { every: 10000 });
  const radar = itemOf(read.data) || {};
  const { monitor, running, price } = radar;

  const scan = async () => {
    const yes = await confirm({
      title: 'Read the web now?',
      body: `Orkosi looks for ${monitor.brand_name} in every place you chose. It costs at most ${fmt.num(price?.credits)} credits, and nothing when it finds nothing new.`,
      yes: 'Start a scan',
    });
    if (!yes) return;
    if (!(await run(() => api.post(`/marketing/brand-radar/monitors/${monitor.id}/scans`, {})))) return;
    toast('The scan has started. What it finds appears here.', 'ok');
    read.reload(true);
  };

  return (
    <Page
      actions={
        monitor && (
          <>
            <span className="muted">
              {monitor.is_active ? scheduleWords(monitor.schedule) : 'Switched off'}
              {monitor.is_active && monitor.next_scan_at ? `, next ${fmt.time(monitor.next_scan_at)}` : ''}
            </span>
            <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
              <Icon name="settings" /> Settings
            </button>
            <button type="button" className="btn btn-sm btn-primary" disabled={busy || Boolean(running)} onClick={scan}>
              <Icon name={running ? 'loader-circle' : 'radar'} className={running ? 'spin' : ''} />{' '}
              {running ? 'Reading the web' : 'Scan now'}
            </button>
          </>
        )
      }
    >
      {asking}
      {editing && <Setup radar={radar} onClose={() => setEditing(false)} onSaved={() => read.reload(true)} />}
      <Load state={read}>
        {() =>
          monitor ? (
            <Radar radar={radar} onChanged={() => read.reload(true)} />
          ) : (
            <div className="se-hero">
              <h2>Know what is said about {radar.suggested?.brand_name || product.name}</h2>
              <p className="muted">
                Orkosi reads the web, Reddit, review sites and more for your name, says which of it is harmful, and shows who is behind each
                website. Setting it up is free; a scan is paid only when it finds something new.
              </p>
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}>
                  <Icon name="radar" /> Set up the radar
                </button>
              </div>
            </div>
          )
        }
      </Load>
    </Page>
  );
}
