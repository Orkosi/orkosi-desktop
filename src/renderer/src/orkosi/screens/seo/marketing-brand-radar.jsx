/**
 * Organic SEO › Brand radar — what is said about the business across the web, which of it is harmful, and who is
 * behind each website: one radar for the product, its scans, and the mentions they found.
 *
 *   GET  /api/marketing/brand-radar?product_slug          the radar, its places, price, summary, scans, own website
 *   PUT  /api/marketing/brand-radar/monitor               sets it up or changes it (_radar-setup.jsx)
 *   POST /api/marketing/brand-radar/monitors/:id/scans    reads the places now (charged only when it finds something new)
 *   GET  /api/marketing/brand-radar/monitors/:id/site     who is behind the product's own website (_radar-summary.jsx)
 *   (the mentions: _radar-mentions.jsx; the top of the page: _radar-summary.jsx)
 *
 * While a scan runs the screen is read again every few seconds, and the list once it ends. A scan is started only
 * from the area's one price gate (_price.jsx), which states what THIS scan can cost, the places billed on top
 * counted in: the flat price is charged only when something new is found, a place billed on top for what is read.
 */
import { useCallback, useEffect, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Columns, Icon, Load, Page, Panel, Skeleton, Table, fmt, toneOf, useLoad } from '../../kit.jsx';
import { hostOf } from './_parts.jsx';
import { PricedButton, usePaidAsk } from './_price.jsx';
import Mentions from './_radar-mentions.jsx';
import { firstScanDue, gatePrice, scanEffects, scanPrice, scanSentence } from './_radar-model.js';
import Setup from './_radar-setup.jsx';
import { Gate, OwnSite, RadarHead, ScanLine, Tiles, scanRefusal } from './_radar-summary.jsx';
import { placeWords } from './_radar-words.js';
import './seo.css';
import './radar.css';

const POLL_MS = 5000;

/** What happened in one scan, in a few words. */
const scanWords = (scan) =>
  scan.status === 'running'
    ? 'Reading now'
    : scanSentence(scan)
        .replace(/^The last scan found /, '')
        .replace(/\.$/, '');

function Radar({ radar, full, onChanged, refusal }) {
  const { monitor, summary, scans = [], own_site: own } = radar;
  const [harmfulOnly, setHarmfulOnly] = useState(false);
  const s = summary || {};
  const last = scans.find((x) => x.status !== 'running') || null;
  return (
    <div className="ok-stack">
      <RadarHead monitor={monitor} />
      {monitor.paused_reason && (
        <p className="se-banner is-warn" role="status">
          <Icon name="circle-alert" /> The radar is paused: {monitor.paused_reason}
        </p>
      )}
      {refusal && (
        <p className="se-banner is-bad" role="alert">
          <Icon name="circle-alert" /> {refusal}
        </p>
      )}
      <ScanLine radar={radar} full={full} />
      <Tiles radar={radar} onShowHarmful={() => setHarmfulOnly(true)} />
      <Mentions
        monitor={monitor}
        places={s.by_source || []}
        due={firstScanDue(radar)}
        harmfulOnly={harmfulOnly}
        onHarmfulOnly={setHarmfulOnly}
        onChanged={onChanged}
        lastScan={last?.finished_at || null}
      />
      <Columns>
        <Panel title="Found by day">
          {(s.by_day || []).some((d) => d.mentions) ? (
            <Chart
              label="Found by day"
              kind="bars"
              series={[{ label: 'Mentions', points: (s.by_day || []).map((d) => ({ x: d.day, y: d.mentions })) }]}
            />
          ) : (
            <p className="ok-none muted">{last ? 'Nothing was found in these days.' : 'The days fill in after the first scan.'}</p>
          )}
        </Panel>
        <Panel title="Where it was said" flush>
          <Table
            label="Where it was said"
            rows={s.by_source || []}
            keyOf={(r) => r.source}
            empty={last ? 'Nothing was found yet.' : 'Known after the first scan.'}
            cols={[
              { key: 'source', label: 'Place', render: (r) => placeWords(r.source) },
              { key: 'mentions', label: 'Mentions', align: 'right', render: (r) => fmt.num(r.mentions) },
              { key: 'harmful', label: 'Harmful', align: 'right', render: (r) => fmt.num(r.harmful) },
            ]}
          />
        </Panel>
      </Columns>
      <Columns>
        <OwnSite monitor={monitor} held={own} />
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
                // (1 credit = 1 cent: a scan is said in credits, as the rest of the area says a price)
                render: (r) => (r.status === 'running' ? '' : r.charged_cents ? `${fmt.num(r.charged_cents)} credits` : 'Free'),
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
  const [refused, setRefused] = useState(null);
  const [starting, setStarting] = useState(false);
  const path = '/marketing/brand-radar';
  const slug = product.slug;
  // while a scan runs the screen is read again every few seconds, quietly, and the list follows when it ends
  const [polling, setPolling] = useState(false);
  const read = useLoad(() => api.get(path, { product_slug: slug }), [slug], { every: polling ? POLL_MS : 0 });
  const radar = itemOf(read.data) || {};
  const { monitor } = radar;
  const stillRunning = Boolean(radar.running);
  useEffect(() => setPolling(stillRunning), [stillRunning]);

  // the area's price gate reads this screen's answer, where the radar's prices live
  const { setData } = read;
  const reload = useCallback(async () => {
    try {
      const body = await api.get(path, { product_slug: slug });
      setData(body);
      return itemOf(body) || null;
    } catch {
      return null;
    }
  }, [slug, setData]);
  const prices = { loading: read.loading && read.data === undefined, failed: Boolean(read.error), rereading: false, balance: null, reload };
  const paid = usePaidAsk(prices);
  const full = scanPrice(radar);

  const scan = async () => {
    const yes = await paid.askAtPress({
      pick: (fresh) => gatePrice(scanPrice(fresh)),
      title: 'Start a scan?',
      yes: 'Scan now',
      effects: scanEffects(full),
    });
    if (!yes) return;
    setStarting(true);
    setRefused(null);
    try {
      await api.post(`/marketing/brand-radar/monitors/${monitor.id}/scans`, {});
      toast('The scan has started. What it finds appears here.', 'ok');
      await read.reload(true);
    } catch (err) {
      setRefused(scanRefusal(err));
    } finally {
      setStarting(false);
    }
  };

  return (
    <Page
      actions={
        monitor && (
          <>
            <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
              <Icon name="settings" /> Settings
            </button>
            <PricedButton
              prices={prices}
              price={gatePrice(full)}
              label={stillRunning ? 'Scanning' : 'Scan now'}
              icon={stillRunning ? 'loader-circle' : 'radar'}
              bare={stillRunning}
              primary
              disabled={starting || stillRunning}
              onPress={scan}
            />
          </>
        )
      }
    >
      {paid.asking}
      {editing && <Setup radar={radar} onClose={() => setEditing(false)} onSaved={() => read.reload(true)} />}
      <Load state={read} skeleton={<Skeleton tiles={4} />}>
        {() =>
          monitor ? (
            <Radar radar={radar} full={full} refusal={refused} onChanged={() => read.reload(true)} />
          ) : (
            <Gate radar={radar} website={hostOf(radar.suggested?.url)} onSetUp={() => setEditing(true)} />
          )
        }
      </Load>
    </Page>
  );
}
