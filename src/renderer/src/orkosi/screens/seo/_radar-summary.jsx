/**
 * _radar-summary.jsx — the top of the Brand radar, as the website draws it: what is watched and when it is read
 * next, what the last scan found and which places did not answer, the honest price of a scan, then the four
 * figures (new, harmful and new, the last 30 days, the tone), each saying "After the first scan" while nothing was
 * ever read. Also the card of the customer's own website, and the banner of a radar not set up yet.
 */
import { useCallback, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Icon, Panel, Skeleton, fmt, useAct, useLoad } from '../../kit.jsx';
import { SiteReading, useAskAgain } from './_radar-site.jsx';
import { firstScanDue, scanCostWords, scanGaps, scanSentence, siteBeingRead, toneShares } from './_radar-model.js';
import { promisedPlaces } from './_radar-words.js';

/** When the radar reads next, in one sentence. */
export function nextScanWords(monitor) {
  if (!monitor?.is_active || monitor.schedule === 'manual') return 'Scans only when you start one.';
  const next = monitor.next_scan_at ? fmt.time(monitor.next_scan_at) : null;
  const every = monitor.schedule === 'daily' ? 'Scans every day' : 'Scans every week';
  return next ? `${every}, next ${next}.` : `${every}.`;
}

/** What is watched, and when it is read next. */
export function RadarHead({ monitor }) {
  return (
    <div className="rd-head">
      <h2>Watching {monitor.brand_name}</h2>
      <p className="muted">
        <span translate="no">{monitor.domain}</span> · {nextScanWords(monitor)}
      </p>
    </div>
  );
}

/** What the last scan found, how long ago, what a scan costs (with the places billed on top), and the places not read. */
export function ScanLine({ radar, full }) {
  const { running, price } = radar;
  const last = (radar.scans || []).find((s) => s.status !== 'running') || null;
  const gaps = running ? [] : scanGaps(last);
  return (
    <>
      <p className="rd-line" role="status" aria-live="polite">
        {running && <Icon name="loader-circle" className="spin" size={13} />} {scanSentence(running || last)}
        {!running && last?.finished_at ? ` ${fmt.ago(last.finished_at)}.` : ''}
        {!running && price ? ` ${scanCostWords(price, full)}` : ''}
      </p>
      {gaps.length > 0 && (
        <ul className="rd-gaps" aria-label="Places not read">
          {gaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/** A refusal of the server when a scan was asked for: its own words and the next step. */
export function scanRefusal(err) {
  if (!err) return null;
  if (err.status === 402) return 'Your workspace cannot pay for a scan right now. Add credits, then press Scan now again.';
  if (err.status === 409) return 'A scan is already running. What it finds appears here when it ends.';
  return err.message || 'The scan could not be started. Try again in a moment.';
}

/** The share of each tone as one bar, with the numbers written beside it (never colour alone). */
function ToneBar({ sentiment }) {
  const share = toneShares(sentiment);
  if (!share.total) return <p className="muted">No tone read so far.</p>;
  const parts = [
    ['positive', 'Positive'],
    ['neutral', 'Neutral'],
    ['negative', 'Negative'],
  ];
  return (
    <div className="rd-tone">
      <div className="rd-tone-bar" aria-hidden="true">
        {parts.map(([key]) =>
          share[key] > 0 ? (
            // (the width is the measured share of this tone, as the kit's Meter writes its own)
            <span key={key} className={`is-${key}`} style={{ width: `${share[key]}%` }} />
          ) : null,
        )}
      </div>
      <p>{parts.map(([key, label]) => `${label} ${share[key]}%`).join(' · ')}</p>
    </div>
  );
}

/** One of the four figures; while no scan ever finished it says so in place of a number nobody measured. */
function Tile({ label, icon, due, figure, hint, tone, children }) {
  return (
    <div className="rd-tile">
      <dt>
        {icon && <Icon name={icon} size={14} />}
        {label}
      </dt>
      {due ? (
        <dd className="rd-await">
          <Icon name={due.busy ? 'loader-circle' : 'clock'} className={due.busy ? 'spin' : ''} size={14} />
          {due.busy ? 'Reading now' : 'After the first scan'}
        </dd>
      ) : (
        <>
          {figure !== undefined && <dd className={`rd-figure ${tone ? `is-${tone}` : ''}`}>{figure}</dd>}
          {children}
          {hint && <dd>{hint}</dd>}
        </>
      )}
    </div>
  );
}

/** The four figures of the radar. `onShowHarmful` narrows the list below to the harmful ones. */
export function Tiles({ radar, onShowHarmful }) {
  const f = radar.summary || {};
  const due = firstScanDue(radar);
  const harmful = Number(f.harmful_open) || 0;
  return (
    <dl className="rd-tiles" data-state={due ? 'first-scan-due' : 'figures'}>
      <Tile label="New" due={due} figure={fmt.num(f.unread || 0)} hint="Mentions nobody looked at" />
      <Tile
        label="Harmful, new"
        icon="shield-alert"
        due={due}
        tone={harmful ? 'bad' : undefined}
        figure={
          <>
            {fmt.num(harmful)}
            {harmful > 0 && <Badge tone="bad">Look at these first</Badge>}
          </>
        }
        hint={
          harmful > 0 ? (
            <button type="button" className="rd-link" onClick={onShowHarmful}>
              Show only the harmful ones
            </button>
          ) : (
            `${fmt.num(f.harmful_total || 0)} found so far`
          )
        }
      />
      <Tile label="Last 30 days" due={due} figure={fmt.num(f.last_30_days || 0)} hint={`${fmt.num(f.total || 0)} since the start`} />
      <Tile label="Tone" due={due}>
        <dd>
          <ToneBar sentiment={f.sentiment} />
        </dd>
      </Tile>
    </dl>
  );
}

/**
 * The customer's own website, read the way the radar reads everybody else's. With no reading held (the radar was
 * just set up) it is read now, once, and asked for again while the server still reads it.
 */
export function OwnSite({ monitor, held }) {
  const path = `/marketing/brand-radar/monitors/${monitor.id}/site`;
  const first = useLoad(() => api.get(path), [path, monitor.domain], { skip: Boolean(held) });
  const [fresh, setFresh] = useState(null);
  const { run, busy } = useAct();
  const site = fresh || itemOf(first.data) || held || null;
  const again = useCallback(async () => {
    try {
      setFresh(itemOf(await api.get(path)) || null);
    } catch {
      /* what is held stays; the next ask may answer */
    }
  }, [path]);
  const gaveUp = useAskAgain(siteBeingRead(site), again);
  const readAgain = async () => {
    const out = await run(() => api.get(path, { fresh: true }), 'Its public records are being read again.');
    if (out) setFresh(itemOf(out) || null);
  };
  return (
    <Panel
      title={
        <>
          Your website: <span translate="no">{monitor.domain}</span>
        </>
      }
      label="Your website"
      hint="What anyone can read about it from public records, and what to fix before somebody uses it against you."
      actions={
        <button type="button" className="btn btn-sm" disabled={busy || (!site && first.loading)} onClick={readAgain}>
          <Icon name={busy ? 'loader-circle' : 'refresh-cw'} className={busy ? 'spin' : ''} /> {busy ? 'Reading' : 'Read again'}
        </button>
      }
    >
      {!site && first.loading ? (
        <Skeleton lines={3} />
      ) : !site && first.error ? (
        <div className="se-inline">
          <span className="muted">The public records of your website could not be read right now.</span>
          <button type="button" className="btn btn-sm" onClick={() => first.reload()}>
            <Icon name="rotate-cw" /> Try again
          </button>
        </div>
      ) : (
        <SiteReading site={site} gaveUp={gaveUp} />
      )}
    </Panel>
  );
}

/** What the radar does, said before it is set up: four explainers, one icon each. */
const promises = (sources) => [
  ['globe', 'Reads where people talk', promisedPlaces(sources)],
  [
    'shield-alert',
    'Flags what can hurt you',
    'A complaint, an accusation or somebody passing for you is marked, and you are told about it.',
  ],
  [
    'fingerprint',
    'Finds lookalike websites',
    'Registered websites named like yours, one letter or one word away, with how new each one is.',
  ],
  [
    'server',
    'Shows who is behind each website',
    'How old its name is, where it is hosted, whether its certificate holds and whether a malware and phishing list carries it.',
  ],
];

/** A product with no radar yet: the reason, what the radar does for the website the product already has, one button. */
export function Gate({ radar, website, onSetUp }) {
  return (
    <section className="rd-gate" data-state="setup" aria-labelledby="rd-gate-title">
      <p className="rd-gate-eyebrow">Brand radar</p>
      <h2 id="rd-gate-title">Your brand radar is not set up yet</h2>
      <p>
        Know what is said about you.{' '}
        {website ? (
          <>
            Set it up and the radar keeps reading the places people talk about <strong translate="no">{website}</strong>.
          </>
        ) : (
          'Name your website and the radar keeps reading the places people talk about it.'
        )}
      </p>
      <ul className="rd-explainers">
        {promises(radar.sources).map(([icon, title, text]) => (
          <li key={title}>
            <Icon name={icon} size={16} />
            <strong>{title}</strong>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={onSetUp}>
          <Icon name="radar" /> Set up your brand radar
        </button>
      </div>
    </section>
  );
}
